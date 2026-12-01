-- 116: fixes from the 2026-11-30 full test pass.
--   1. Blocking someone from a parish also frees their adoration slots and
--      their RSVPs to the parish's upcoming events
--   2. A verified parish admin / staff member follows the parish, and it
--      becomes their home parish if they have none
--   3. posts.edited_at, set whenever a post's text changes ("edited" label)
--   4. Being made a parish moderator sends a notification
--   5. Overnight adoration (e.g. 10 PM – 2 AM): end may be before start
--   6. Org trials start without a card, like parish trials: org
--      has_payment_method + day-75 / day-85 reminder emails
--   7. Signup funnel: when each parish reached its furthest step

-- ── 1. Parish block frees slots and RSVPs ────────────────────
CREATE OR REPLACE FUNCTION public.block_from_parish(p_parish_id uuid, p_user_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT (is_verified_parish_admin(p_parish_id) OR is_platform_admin()) THEN
    RAISE EXCEPTION 'Only parish admins can block people' USING ERRCODE = '42501';
  END IF;
  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'You can''t block yourself' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM parish_admins WHERE parish_id = p_parish_id AND user_id = p_user_id AND role <> 'pending') THEN
    RAISE EXCEPTION 'Parish admins can''t be blocked' USING ERRCODE = '22023';
  END IF;

  INSERT INTO parish_bans (parish_id, user_id, banned_by) VALUES (p_parish_id, p_user_id, auth.uid())
  ON CONFLICT DO NOTHING;
  DELETE FROM parish_follows WHERE parish_id = p_parish_id AND user_id = p_user_id;
  DELETE FROM parish_moderators WHERE parish_id = p_parish_id AND user_id = p_user_id;
  DELETE FROM parish_admins WHERE parish_id = p_parish_id AND user_id = p_user_id AND role = 'pending';
  UPDATE profiles SET parish_id = NULL WHERE id = p_user_id AND parish_id = p_parish_id;
  -- Their holy hours go back to the parish
  DELETE FROM adoration_signups su
   USING adoration_schedules s
   WHERE su.schedule_id = s.id AND s.parish_id = p_parish_id AND su.user_id = p_user_id;
  -- And so do their places at upcoming events (past attendance stays)
  DELETE FROM event_rsvps r
   USING events e
   WHERE r.event_id = e.id AND e.parish_id = p_parish_id AND r.user_id = p_user_id
     AND coalesce(e.end_time, e.start_time) > now();
END $$;

-- ── 2. Parish team follows its parish ────────────────────────
CREATE OR REPLACE FUNCTION public.parish_team_follows_parish()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE prev text := coalesce(current_setting('infold.trusted_write', true), '');
BEGIN
  IF NEW.role IN ('admin', 'staff') THEN
    INSERT INTO parish_follows (parish_id, user_id) VALUES (NEW.parish_id, NEW.user_id)
    ON CONFLICT DO NOTHING;
    -- The profile guard only lets people change their own row
    PERFORM set_config('infold.trusted_write', 'on', true);
    UPDATE profiles SET parish_id = NEW.parish_id
     WHERE id = NEW.user_id AND parish_id IS NULL AND deleted_at IS NULL;
    PERFORM set_config('infold.trusted_write', prev, true);
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_parish_team_follows_parish ON parish_admins;
CREATE TRIGGER trg_parish_team_follows_parish
  AFTER INSERT OR UPDATE OF role ON parish_admins
  FOR EACH ROW EXECUTE FUNCTION parish_team_follows_parish();

-- ── 3. "Edited" label ─────────────────────────────────────────
ALTER TABLE posts ADD COLUMN IF NOT EXISTS edited_at timestamptz;

CREATE OR REPLACE FUNCTION public.stamp_post_edit()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  -- Only the server sets it: now() when the text changes, else unchanged
  NEW.edited_at := CASE WHEN NEW.content IS DISTINCT FROM OLD.content THEN now() ELSE OLD.edited_at END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_stamp_post_edit ON posts;
CREATE TRIGGER trg_stamp_post_edit BEFORE UPDATE ON posts
  FOR EACH ROW EXECUTE FUNCTION stamp_post_edit();

-- ── 4. Moderator appointment notification ────────────────────
CREATE OR REPLACE FUNCTION set_parish_moderator(p_parish_id uuid, p_user_id uuid, p_on boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE added int; parish_name text;
BEGIN
  IF NOT (is_platform_admin() OR EXISTS (SELECT 1 FROM parish_admins
            WHERE parish_id = p_parish_id AND user_id = auth.uid() AND role = 'admin')) THEN
    RAISE EXCEPTION 'Only the parish admin can appoint moderators' USING ERRCODE = '42501';
  END IF;
  IF p_on THEN
    IF NOT (EXISTS (SELECT 1 FROM profiles WHERE id = p_user_id AND parish_id = p_parish_id AND deleted_at IS NULL)
         OR EXISTS (SELECT 1 FROM parish_follows WHERE parish_id = p_parish_id AND user_id = p_user_id)) THEN
      RAISE EXCEPTION 'Moderators must be members of the parish' USING ERRCODE = 'P0001';
    END IF;
    INSERT INTO parish_moderators (parish_id, user_id, appointed_by)
    VALUES (p_parish_id, p_user_id, auth.uid()) ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS added = ROW_COUNT;
    IF added > 0 THEN
      SELECT name INTO parish_name FROM parishes WHERE id = p_parish_id;
      INSERT INTO notifications (user_id, type, reference_id, message, actor_id, is_read)
      VALUES (p_user_id, 'parish_moderator', p_parish_id,
              left('You''re now a moderator of ' || coalesce(parish_name, 'your parish')
                   || '. You can hide posts and comments that break the community guidelines.', 300),
              auth.uid(), false);
    END IF;
  ELSE
    DELETE FROM parish_moderators WHERE parish_id = p_parish_id AND user_id = p_user_id;
  END IF;
  INSERT INTO moderation_log (parish_id, actor_id, action, target_user)
  VALUES (p_parish_id, auth.uid(), CASE WHEN p_on THEN 'add_moderator' ELSE 'remove_moderator' END, p_user_id);
END $$;
REVOKE EXECUTE ON FUNCTION set_parish_moderator(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION set_parish_moderator(uuid, uuid, boolean) TO authenticated;

-- ── 5. Overnight adoration ────────────────────────────────────
-- end_time <= start_time now means "ends the next morning"
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'adoration_schedules'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) ~ 'end_time > start_time'
  LOOP
    EXECUTE format('ALTER TABLE adoration_schedules DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE adoration_schedules DROP CONSTRAINT IF EXISTS adoration_schedules_window;
ALTER TABLE adoration_schedules ADD CONSTRAINT adoration_schedules_window
  CHECK (end_time <> start_time);

CREATE OR REPLACE FUNCTION public.adoration_slot_count(s adoration_schedules)
 RETURNS int LANGUAGE sql IMMUTABLE AS $$
  SELECT ceil(extract(epoch FROM (
           CASE WHEN s.end_time > s.start_time THEN s.end_time - s.start_time
                ELSE (s.end_time - s.start_time) + interval '24 hours' END
         )) / 60.0 / s.slot_minutes)::int
$$;

-- ── 6. Org trials without a card ──────────────────────────────
ALTER TABLE org_subscriptions ADD COLUMN IF NOT EXISTS has_payment_method boolean;

CREATE TABLE IF NOT EXISTS org_trial_reminders_sent (
  org_id    uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  kind      text NOT NULL CHECK (kind IN ('day75', 'day85')),
  trial_ends_at timestamptz NOT NULL,
  recipients int NOT NULL DEFAULT 0,
  sent_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, kind, trial_ends_at)
);
ALTER TABLE org_trial_reminders_sent ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_trial_reminders_admin_select ON org_trial_reminders_sent;
CREATE POLICY org_trial_reminders_admin_select ON org_trial_reminders_sent FOR SELECT TO authenticated
  USING (is_platform_admin());

-- No-card org trials due an email today; the org's admins get it
CREATE OR REPLACE FUNCTION public.org_trials_due_for_reminder()
 RETURNS TABLE (org_id uuid, org_name text, trial_ends_at timestamptz, kind text, days_left int, admin_ids uuid[])
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT s.org_id, o.name, s.trial_ends_at, k.kind,
         greatest(0, ceil(extract(epoch FROM (s.trial_ends_at - now())) / 86400))::int,
         (SELECT array_agg(m.user_id) FROM organization_members m
           JOIN profiles pr ON pr.id = m.user_id AND pr.deleted_at IS NULL
          WHERE m.org_id = s.org_id AND m.role = 'admin')
    FROM org_subscriptions s
    JOIN organizations o ON o.id = s.org_id
    CROSS JOIN LATERAL (
      SELECT CASE
        WHEN s.trial_ends_at - now() <= interval '5 days'  THEN 'day85'
        WHEN s.trial_ends_at - now() <= interval '15 days' THEN 'day75'
      END AS kind
    ) k
   WHERE s.status = 'trialing'
     AND NOT coalesce(s.has_payment_method, false)
     AND s.stripe_subscription_id IS NOT NULL
     AND s.trial_ends_at > now()
     AND k.kind IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM org_trial_reminders_sent t
                      WHERE t.org_id = s.org_id AND t.kind = k.kind AND t.trial_ends_at = s.trial_ends_at);
$function$;
REVOKE ALL ON FUNCTION org_trials_due_for_reminder() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION org_trials_due_for_reminder() TO service_role;

-- ── 7. Funnel: when the furthest step was reached ─────────────
CREATE OR REPLACE FUNCTION admin_signup_funnel(p_days int DEFAULT 90)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  steps text[] := ARRAY['started', 'parish_chosen', 'plan_chosen', 'trial_started',
    'profile_updated', 'verified', 'first_announcement', 'members_25', 'paid'];
  since timestamptz := now() - make_interval(days => greatest(coalesce(p_days, 90), 1));
BEGIN
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND is_admin) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'steps', (
      SELECT jsonb_agg(jsonb_build_object('step', s.step, 'count', coalesce(c.n, 0)) ORDER BY s.ord)
      FROM unnest(steps) WITH ORDINALITY AS s(step, ord)
      LEFT JOIN (SELECT e.step, count(*) n FROM signup_funnel_events e
                  WHERE e.created_at >= since GROUP BY e.step) c ON c.step = s.step
    ),
    'parishes', coalesce((
      SELECT jsonb_agg(row_to_json(x) ORDER BY x.last_at DESC)
      FROM (
        SELECT e.parish_id, p.name, p.city, p.state,
               (array_agg(e.step ORDER BY array_position(steps, e.step) DESC, e.created_at))[1] AS furthest,
               (array_agg(e.created_at ORDER BY array_position(steps, e.step) DESC, e.created_at))[1] AS furthest_at,
               max(e.created_at) AS last_at
          FROM signup_funnel_events e JOIN parishes p ON p.id = e.parish_id
         WHERE e.created_at >= since
         GROUP BY e.parish_id, p.name, p.city, p.state
         ORDER BY max(e.created_at) DESC
         LIMIT 50
      ) x
    ), '[]'::jsonb)
  );
END $$;
REVOKE EXECUTE ON FUNCTION admin_signup_funnel(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_signup_funnel(int) TO authenticated;
