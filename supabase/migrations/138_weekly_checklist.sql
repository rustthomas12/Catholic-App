-- The parish team's weekly checklist (dashboard "This week"):
--  - ticks are shared by the whole verified team
--  - Monday 8am (each person's own time zone) an alert says what's coming
--    up and opens the dashboard. Follows a new "Weekly checklist" switch.
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'parish_weekly';

ALTER TABLE notification_preferences ADD COLUMN IF NOT EXISTS parish_weekly boolean DEFAULT true;

-- ── Shared ticks ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS parish_week_ticks (
  parish_id uuid NOT NULL REFERENCES parishes(id) ON DELETE CASCADE,
  task_key  text NOT NULL CHECK (char_length(task_key) BETWEEN 1 AND 120),
  done_by   uuid DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE SET NULL,
  done_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (parish_id, task_key)
);
ALTER TABLE parish_week_ticks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "parish team reads ticks" ON parish_week_ticks;
CREATE POLICY "parish team reads ticks" ON parish_week_ticks
  FOR SELECT TO authenticated USING (is_verified_parish_admin(parish_id));
DROP POLICY IF EXISTS "parish team ticks" ON parish_week_ticks;
CREATE POLICY "parish team ticks" ON parish_week_ticks
  FOR INSERT TO authenticated WITH CHECK (is_verified_parish_admin(parish_id) AND done_by = auth.uid());
DROP POLICY IF EXISTS "parish team unticks" ON parish_week_ticks;
CREATE POLICY "parish team unticks" ON parish_week_ticks
  FOR DELETE TO authenticated USING (is_verified_parish_admin(parish_id));

-- ── Calendar (mirrors src/utils/holyDays.js) ─────────────────
CREATE OR REPLACE FUNCTION public.easter_sunday(y int) RETURNS date
LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $$
DECLARE a int; b int; c int; d int; e int; f int; g int; h int; i int; k int; l int; m int;
BEGIN
  a := y % 19; b := y / 100; c := y % 100; d := b / 4; e := b % 4;
  f := (b + 8) / 25; g := (b - f + 1) / 3; h := (19 * a + b - d - g + 15) % 30;
  i := c / 4; k := c % 4; l := (32 + 2 * e + 2 * i - h - k) % 7;
  m := (a + 11 * h + 22 * l) / 451;
  RETURN make_date(y, (h + l - 7 * m + 114) / 31, ((h + l - 7 * m + 114) % 31) + 1);
END $$;

-- What's worth telling the parish in the 8 days from p_from (US rules)
CREATE OR REPLACE FUNCTION public.parish_week_highlights(p_state text, p_from date) RETURNS text[]
LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $$
DECLARE
  out text[] := '{}';
  y int; e date; dt date; dow int; rec record;
  st text := upper(coalesce(p_state, ''));
  inweek boolean;
BEGIN
  FOR y IN extract(year FROM p_from)::int .. extract(year FROM p_from)::int + 1 LOOP
    e := easter_sunday(y);
    FOR rec IN SELECT * FROM (VALUES
      ('Mary, Mother of God', 1, 1, true),
      ('The Assumption', 8, 15, true),
      ('All Saints Day', 11, 1, true),
      ('The Immaculate Conception', 12, 8, false)) v(name, mo, dy, liftable)
    LOOP
      dt := make_date(y, rec.mo, rec.dy);
      dow := extract(dow FROM dt);
      IF dow = 0 THEN
        -- On a Sunday: the usual obligation; Dec 8 moves to Monday without it
        IF NOT rec.liftable THEN
          dt := dt + 1;
          IF dt BETWEEN p_from AND p_from + 7 THEN
            out := out || (rec.name || ' (' || to_char(dt, 'Dy') || ', not an obligation this year)');
          END IF;
        END IF;
        CONTINUE;
      END IF;
      CONTINUE WHEN dt NOT BETWEEN p_from AND p_from + 7;
      IF rec.liftable AND dow IN (1, 6) THEN
        out := out || (rec.name || ' (' || to_char(dt, 'Dy') || ', not an obligation this year)');
      ELSE
        out := out || (rec.name || ' (' || to_char(dt, 'Dy') || ', holy day of obligation)');
      END IF;
    END LOOP;

    IF st IN ('MA', 'ME', 'NH', 'VT', 'CT', 'RI', 'NY', 'NJ', 'PA', 'NE') AND e + 39 BETWEEN p_from AND p_from + 7 THEN
      out := out || 'Ascension Thursday (holy day of obligation)'::text;
    END IF;
    IF e - 46 BETWEEN p_from AND p_from + 7 THEN out := out || 'Ash Wednesday'::text; END IF;
    IF e - 3 BETWEEN p_from AND p_from + 7 THEN out := out || 'Holy Thursday and Good Friday'::text; END IF;

    -- Schedules families plan around
    inweek := p_from BETWEEN make_date(y, 12, 24) - 24 AND make_date(y, 12, 24);
    IF inweek THEN out := out || 'time to post your Christmas schedule'::text; END IF;
    IF p_from BETWEEN e - 28 AND e - 7 THEN out := out || 'time to post your Holy Week schedule'::text; END IF;
  END LOOP;
  RETURN out;
END $$;

-- ── Monday alert ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.send_parish_weekly() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; bits text[]; ev int; msgs int; n int := 0;
BEGIN
  FOR r IN
    SELECT pa.user_id, pa.parish_id, p.name, p.state,
           now() AT TIME ZONE user_push_timezone(pa.user_id) AS local_now
      FROM parish_admins pa
      JOIN parishes p ON p.id = pa.parish_id
      JOIN profiles pr ON pr.id = pa.user_id AND pr.deleted_at IS NULL
     WHERE pa.role <> 'pending'
       AND (EXISTS (SELECT 1 FROM parish_subscriptions s
                     WHERE s.parish_id = pa.parish_id AND s.status IN ('trialing', 'active'))
            OR EXISTS (SELECT 1 FROM diocese_parishes dp
                         JOIN diocese_subscriptions ds ON ds.diocese_id = dp.diocese_id
                        WHERE dp.parish_id = pa.parish_id AND ds.status IN ('active', 'trialing', 'past_due')))
  LOOP
    CONTINUE WHEN extract(isodow FROM r.local_now) <> 1 OR extract(hour FROM r.local_now) <> 8;
    CONTINUE WHEN EXISTS (SELECT 1 FROM notifications x
                           WHERE x.user_id = r.user_id AND x.type = 'parish_weekly'
                             AND x.reference_id = r.parish_id AND x.created_at > now() - interval '6 days');
    bits := parish_week_highlights(r.state, r.local_now::date);
    SELECT count(*) INTO ev FROM events
     WHERE parish_id = r.parish_id AND start_time BETWEEN now() AND now() + interval '8 days';
    IF ev > 0 THEN
      bits := bits || (ev || CASE WHEN ev = 1 THEN ' event' ELSE ' events' END || ' coming up');
    END IF;
    SELECT count(*) INTO msgs FROM parish_messages WHERE parish_id = r.parish_id AND is_read = false;
    IF msgs > 0 THEN
      bits := bits || (msgs || CASE WHEN msgs = 1 THEN ' message' ELSE ' messages' END || ' waiting');
    END IF;
    INSERT INTO notifications (user_id, type, reference_id, message, actor_id, is_read)
    VALUES (r.user_id, 'parish_weekly', r.parish_id,
            left(r.name || ': ' || CASE WHEN cardinality(bits) > 0
                   THEN array_to_string(bits, ' · ') || '. See what to share this week.'
                   ELSE 'your checklist for the week is ready: what to announce, the bulletin and Mass times.' END, 300),
            NULL, false);
    n := n + 1;
  END LOOP;
  DELETE FROM parish_week_ticks WHERE done_at < now() - interval '90 days';
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION send_parish_weekly() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION parish_week_highlights(text, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION easter_sunday(int) FROM PUBLIC, anon;

SELECT cron.unschedule('parish-weekly') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'parish-weekly');
SELECT cron.schedule('parish-weekly', '10 * * * *', 'SELECT send_parish_weekly()');

-- The alert follows its own switch in Notification settings
CREATE OR REPLACE FUNCTION public.apply_notification_preferences()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE col text; prefs jsonb;
BEGIN
  col := CASE NEW.type::text
    WHEN 'like'                      THEN 'likes'
    WHEN 'comment'                   THEN 'comments'
    WHEN 'comment_reply'             THEN 'comments'
    WHEN 'group_invite'              THEN 'group_invites'
    WHEN 'group_request'             THEN 'group_requests'
    WHEN 'group_request_response'    THEN 'group_requests'
    WHEN 'parish_post'               THEN 'parish_posts'
    WHEN 'org_announcement'          THEN 'parish_posts'
    WHEN 'prayer_response'           THEN 'prayer_responses'
    WHEN 'confession_reminder'       THEN 'confession_reminder'
    WHEN 'direct_message'            THEN 'direct_messages'
    WHEN 'event_reminder'            THEN 'event_reminders'
    WHEN 'event_update'              THEN 'event_reminders'
    WHEN 'new_event'                 THEN 'event_reminders'
    WHEN 'event_rsvps'               THEN 'event_reminders'
    WHEN 'event_nudge'               THEN 'event_reminders'
    WHEN 'post_flagged'              THEN 'post_flagged'
    WHEN 'parish_post_flagged'       THEN 'post_flagged'
    WHEN 'new_parish_member'         THEN 'new_parish_member'
    WHEN 'parish_message'            THEN 'parish_message'
    WHEN 'parish_weekly'             THEN 'parish_weekly'
    WHEN 'group_post'                THEN 'group_posts'
    WHEN 'group_leader_post'         THEN 'group_posts'
    WHEN 'group_message'             THEN 'group_posts'
    WHEN 'new_group_member'          THEN 'new_group_member'
    WHEN 'chapter_request'           THEN 'chapter_requests'
    WHEN 'chapter_request_resolved'  THEN 'chapter_requests'
    WHEN 'new_org_member'            THEN 'new_org_member'
    WHEN 'morning_offering_reminder' THEN 'morning_offering_reminder'
    WHEN 'daily_readings_reminder'   THEN 'daily_readings_reminder'
    WHEN 'community_highlight'       THEN 'community_posts'
    ELSE NULL
  END;
  IF col IS NULL THEN RETURN NEW; END IF;
  SELECT to_jsonb(np) INTO prefs FROM notification_preferences np WHERE np.user_id = NEW.user_id;
  IF prefs IS NOT NULL AND (prefs ->> col) = 'false' THEN RETURN NULL; END IF;
  RETURN NEW;
END $function$;
