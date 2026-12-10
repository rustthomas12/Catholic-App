-- 140: sign-up sheets on events
--
-- Organizers list what's needed (Main dish ×4, Drinks ×2, Cleanup ×3…);
-- people take a spot, optionally saying what they'll bring. Organizers can
-- remind people who are coming but haven't taken a spot (once a day, 3
-- times per event), naming what's still needed.
--
-- Who's an organizer: the event's creator, or whoever can manage events
-- for its parish / group / organization (can_manage_event_target, as for
-- editing the event and the RSVP reminder in 136).

CREATE TABLE IF NOT EXISTS event_signup_items (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id   uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  label      text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),
  slots      int  NOT NULL DEFAULT 1 CHECK (slots BETWEEN 1 AND 100),
  position   int  NOT NULL DEFAULT 0,
  created_by uuid DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS event_signup_items_event_idx ON event_signup_items(event_id, position);

CREATE TABLE IF NOT EXISTS event_signups (
  item_id    uuid NOT NULL REFERENCES event_signup_items(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  note       text CHECK (note IS NULL OR char_length(note) <= 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (item_id, user_id)
);
CREATE INDEX IF NOT EXISTS event_signups_user_idx ON event_signups(user_id);

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS signup_nudged_at timestamptz,
  ADD COLUMN IF NOT EXISTS signup_nudge_count int NOT NULL DEFAULT 0;

-- Organizer of the event behind a sheet item
CREATE OR REPLACE FUNCTION is_event_organizer(p_event_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM events e
     WHERE e.id = p_event_id
       AND auth.uid() IS NOT NULL
       AND (auth.uid() = e.creator_id OR can_manage_event_target(e.parish_id, e.group_id, e.org_id))
  )
$$;
REVOKE ALL ON FUNCTION is_event_organizer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION is_event_organizer(uuid) TO authenticated;

ALTER TABLE event_signup_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_signups ENABLE ROW LEVEL SECURITY;

-- Items: visible with the event (events' own policies apply inside); organizers edit
DROP POLICY IF EXISTS "Sheet items follow the event" ON event_signup_items;
CREATE POLICY "Sheet items follow the event" ON event_signup_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM events e WHERE e.id = event_id));
DROP POLICY IF EXISTS "Organizers add sheet items" ON event_signup_items;
CREATE POLICY "Organizers add sheet items" ON event_signup_items FOR INSERT TO authenticated
  WITH CHECK (is_event_organizer(event_id) AND NOT am_i_suspended());
DROP POLICY IF EXISTS "Organizers edit sheet items" ON event_signup_items;
CREATE POLICY "Organizers edit sheet items" ON event_signup_items FOR UPDATE TO authenticated
  USING (is_event_organizer(event_id)) WITH CHECK (is_event_organizer(event_id));
DROP POLICY IF EXISTS "Organizers remove sheet items" ON event_signup_items;
CREATE POLICY "Organizers remove sheet items" ON event_signup_items FOR DELETE TO authenticated
  USING (is_event_organizer(event_id));

-- Sign-ups: visible with the item; you take and leave your own spot; organizers can clear any
DROP POLICY IF EXISTS "Sign-ups follow the sheet" ON event_signups;
CREATE POLICY "Sign-ups follow the sheet" ON event_signups FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM event_signup_items i WHERE i.id = item_id));
DROP POLICY IF EXISTS "People take their own spot" ON event_signups;
CREATE POLICY "People take their own spot" ON event_signups FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid() AND NOT am_i_suspended()
    AND EXISTS (SELECT 1 FROM event_signup_items i JOIN events e ON e.id = i.event_id
                 WHERE i.id = item_id AND NOT is_banned_from_parish(e.parish_id))
  );
DROP POLICY IF EXISTS "People edit their own note" ON event_signups;
CREATE POLICY "People edit their own note" ON event_signups FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "People leave, organizers clear" ON event_signups;
CREATE POLICY "People leave, organizers clear" ON event_signups FOR DELETE TO authenticated
  USING (user_id = auth.uid()
         OR EXISTS (SELECT 1 FROM event_signup_items i WHERE i.id = item_id AND is_event_organizer(i.event_id)));

-- A spot can't be taken once the item is full or the event is over
-- (the item row is locked, so two people can't take the last spot at once)
CREATE OR REPLACE FUNCTION check_event_signup() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE i event_signup_items; e events;
BEGIN
  SELECT * INTO i FROM event_signup_items WHERE id = NEW.item_id FOR UPDATE;
  SELECT * INTO e FROM events WHERE id = i.event_id;
  IF coalesce(e.end_time, e.start_time + interval '3 hours') < now() THEN
    RAISE EXCEPTION 'This event is over' USING ERRCODE = 'P0001';
  END IF;
  IF (SELECT count(*) FROM event_signups WHERE item_id = NEW.item_id) >= i.slots THEN
    RAISE EXCEPTION 'All spots for this are taken' USING ERRCODE = 'P0001';
  END IF;
  NEW.note := nullif(btrim(NEW.note), '');
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION check_event_signup() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_check_event_signup ON event_signups;
CREATE TRIGGER trg_check_event_signup BEFORE INSERT ON event_signups
  FOR EACH ROW EXECUTE FUNCTION check_event_signup();

-- Organizers may change an item's spots, but never below the number taken
CREATE OR REPLACE FUNCTION check_event_signup_item() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  NEW.label := btrim(NEW.label);
  IF TG_OP = 'UPDATE' AND NEW.slots < OLD.slots
     AND NEW.slots < (SELECT count(*) FROM event_signups WHERE item_id = NEW.id) THEN
    RAISE EXCEPTION 'More people have signed up than that' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'UPDATE' THEN NEW.event_id := OLD.event_id; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION check_event_signup_item() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_check_event_signup_item ON event_signup_items;
CREATE TRIGGER trg_check_event_signup_item BEFORE INSERT OR UPDATE ON event_signup_items
  FOR EACH ROW EXECUTE FUNCTION check_event_signup_item();

-- For organizers: who can be reminded and whether a reminder can go now
CREATE OR REPLACE FUNCTION event_signup_nudge_info(p_event_id uuid) RETURNS json
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e events;
BEGIN
  SELECT * INTO e FROM events WHERE id = p_event_id;
  IF NOT FOUND OR NOT is_event_organizer(p_event_id) THEN RETURN NULL; END IF;
  RETURN json_build_object(
    'waiting', (SELECT count(*) FROM event_rsvps r
                 JOIN profiles p ON p.id = r.user_id AND p.deleted_at IS NULL
                WHERE r.event_id = e.id AND r.response IN ('yes', 'maybe')
                  AND r.user_id IS DISTINCT FROM e.creator_id
                  AND NOT EXISTS (SELECT 1 FROM event_signups s JOIN event_signup_items i ON i.id = s.item_id
                                   WHERE i.event_id = e.id AND s.user_id = r.user_id)),
    'open', (SELECT coalesce(sum(greatest(i.slots - (SELECT count(*) FROM event_signups s WHERE s.item_id = i.id), 0)), 0)
               FROM event_signup_items i WHERE i.event_id = e.id),
    'nudged_at', e.signup_nudged_at,
    'nudge_count', e.signup_nudge_count,
    'can_nudge', e.start_time > now() + interval '1 hour' AND e.signup_nudge_count < 3
                 AND (e.signup_nudged_at IS NULL OR e.signup_nudged_at < now() - interval '20 hours')
  );
END $$;
REVOKE ALL ON FUNCTION event_signup_nudge_info(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION event_signup_nudge_info(uuid) TO authenticated;

-- "Ask for help": people coming (or maybe) who haven't taken a spot get an
-- alert naming what's still needed. Returns how many were asked.
CREATE OR REPLACE FUNCTION send_event_signup_nudge(p_event_id uuid) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e events; place text; needed text; n int;
BEGIN
  SELECT * INTO e FROM events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND OR NOT is_event_organizer(p_event_id) THEN
    RAISE EXCEPTION 'Only the event''s organizers can send reminders' USING ERRCODE = '42501';
  END IF;
  IF e.start_time <= now() + interval '1 hour' THEN
    RAISE EXCEPTION 'This event is starting or over' USING ERRCODE = 'P0001';
  END IF;
  IF e.signup_nudge_count >= 3 OR (e.signup_nudged_at IS NOT NULL AND e.signup_nudged_at > now() - interval '20 hours') THEN
    RAISE EXCEPTION 'A reminder was sent recently' USING ERRCODE = 'P0001';
  END IF;
  SELECT string_agg(i.label, ', ' ORDER BY i.position, i.created_at) INTO needed
    FROM event_signup_items i
   WHERE i.event_id = e.id AND (SELECT count(*) FROM event_signups s WHERE s.item_id = i.id) < i.slots;
  IF needed IS NULL THEN
    RAISE EXCEPTION 'Every spot is taken' USING ERRCODE = 'P0001';
  END IF;
  place := CASE
    WHEN e.org_id IS NOT NULL THEN (SELECT name FROM organizations WHERE id = e.org_id)
    WHEN e.group_id IS NOT NULL THEN (SELECT name FROM groups WHERE id = e.group_id)
    ELSE (SELECT name FROM parishes WHERE id = e.parish_id)
  END;
  INSERT INTO notifications (user_id, type, reference_id, message, actor_id, is_read)
  SELECT r.user_id, 'event_nudge', e.id,
         left(coalesce(place || ': ', '') || e.title || ' · Can you help? Still needed: ' || needed, 300),
         auth.uid(), false
    FROM event_rsvps r
    JOIN profiles p ON p.id = r.user_id AND p.deleted_at IS NULL
   WHERE r.event_id = e.id AND r.response IN ('yes', 'maybe')
     AND r.user_id IS DISTINCT FROM e.creator_id AND r.user_id <> auth.uid()
     AND NOT EXISTS (SELECT 1 FROM event_signups s JOIN event_signup_items i ON i.id = s.item_id
                      WHERE i.event_id = e.id AND s.user_id = r.user_id);
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE events SET signup_nudged_at = now(), signup_nudge_count = signup_nudge_count + 1 WHERE id = e.id;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION send_event_signup_nudge(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION send_event_signup_nudge(uuid) TO authenticated;
