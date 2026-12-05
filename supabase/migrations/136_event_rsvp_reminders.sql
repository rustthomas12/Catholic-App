-- Event RSVP reminders (tester request, Dec 5):
--  - the organizer gets a count of who's coming about 3 days before
--  - the event's page lets them remind people who haven't answered
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'event_rsvps';
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'event_nudge';

ALTER TABLE events ADD COLUMN IF NOT EXISTS rsvp_summary_sent_at timestamptz,
                   ADD COLUMN IF NOT EXISTS nudged_at timestamptz,
                   ADD COLUMN IF NOT EXISTS nudge_count int NOT NULL DEFAULT 0;

-- Both new alerts follow the "Events" switch in Notification settings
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

-- Who an event is for: the org's or group's members, or the parish's followers
CREATE OR REPLACE FUNCTION event_audience(e events) RETURNS TABLE (user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT r.user_id FROM (
    SELECT m.user_id FROM organization_members m WHERE e.org_id IS NOT NULL AND m.org_id = e.org_id
    UNION
    SELECT m.user_id FROM group_members m WHERE e.group_id IS NOT NULL AND m.group_id = e.group_id
    UNION
    SELECT f.user_id FROM parish_follows f
    WHERE e.parish_id IS NOT NULL AND e.org_id IS NULL AND e.group_id IS NULL AND f.parish_id = e.parish_id
  ) r JOIN profiles p ON p.id = r.user_id AND p.deleted_at IS NULL
$$;
REVOKE ALL ON FUNCTION event_audience(events) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION event_when(e events, p_user uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT to_char(e.start_time AT TIME ZONE safe_timezone(coalesce(
           (SELECT timezone FROM notification_preferences WHERE user_id = p_user), 'America/New_York')),
         'Dy, Mon FMDD at FMHH12:MI AM')
$$;
REVOKE ALL ON FUNCTION event_when(events, uuid) FROM PUBLIC, anon, authenticated;

-- For the event page: the organizer's view (null for everyone else)
CREATE OR REPLACE FUNCTION event_organizer_info(p_event_id uuid) RETURNS json
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e events;
BEGIN
  SELECT * INTO e FROM events WHERE id = p_event_id;
  IF NOT FOUND OR auth.uid() IS NULL
     OR NOT (auth.uid() = e.creator_id OR can_manage_event_target(e.parish_id, e.group_id, e.org_id)) THEN
    RETURN NULL;
  END IF;
  RETURN json_build_object(
    'going',   (SELECT count(*) FROM event_rsvps WHERE event_id = e.id AND response = 'yes'),
    'maybe',   (SELECT count(*) FROM event_rsvps WHERE event_id = e.id AND response = 'maybe'),
    'cant',    (SELECT count(*) FROM event_rsvps WHERE event_id = e.id AND response = 'no'),
    'waiting', (SELECT count(*) FROM event_audience(e) a
                 WHERE a.user_id IS DISTINCT FROM e.creator_id
                   AND NOT EXISTS (SELECT 1 FROM event_rsvps r WHERE r.event_id = e.id AND r.user_id = a.user_id)),
    'people',  (SELECT coalesce(json_agg(json_build_object('name', coalesce(p.full_name, 'Someone'), 'response', r.response)
                                         ORDER BY r.response, p.full_name), '[]'::json)
                  FROM event_rsvps r JOIN profiles p ON p.id = r.user_id AND p.deleted_at IS NULL
                 WHERE r.event_id = e.id AND r.response IN ('yes', 'maybe')),
    'nudged_at', e.nudged_at,
    'nudge_count', e.nudge_count,
    'can_nudge', e.start_time > now() + interval '1 hour' AND e.nudge_count < 3
                 AND (e.nudged_at IS NULL OR e.nudged_at < now() - interval '20 hours')
  );
END $$;
REVOKE ALL ON FUNCTION event_organizer_info(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION event_organizer_info(uuid) TO authenticated;

-- "Remind people": once a day at most, 3 times per event, only to people who
-- haven't answered. Returns how many were reminded.
CREATE OR REPLACE FUNCTION send_event_nudge(p_event_id uuid) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e events; place text; n int;
BEGIN
  SELECT * INTO e FROM events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL
     OR NOT (auth.uid() = e.creator_id OR can_manage_event_target(e.parish_id, e.group_id, e.org_id)) THEN
    RAISE EXCEPTION 'Only the event''s organizers can send reminders' USING ERRCODE = '42501';
  END IF;
  IF e.start_time <= now() + interval '1 hour' THEN
    RAISE EXCEPTION 'This event is starting or over' USING ERRCODE = 'P0001';
  END IF;
  IF e.nudge_count >= 3 OR (e.nudged_at IS NOT NULL AND e.nudged_at > now() - interval '20 hours') THEN
    RAISE EXCEPTION 'A reminder was sent recently' USING ERRCODE = 'P0001';
  END IF;
  place := CASE
    WHEN e.org_id IS NOT NULL THEN (SELECT name FROM organizations WHERE id = e.org_id)
    WHEN e.group_id IS NOT NULL THEN (SELECT name FROM groups WHERE id = e.group_id)
    ELSE (SELECT name FROM parishes WHERE id = e.parish_id)
  END;
  INSERT INTO notifications (user_id, type, reference_id, message, actor_id, is_read)
  SELECT a.user_id, 'event_nudge', e.id,
         left(coalesce(place || ': ', '') || e.title || ' · ' || event_when(e, a.user_id) || '. Will you come?', 300),
         auth.uid(), false
  FROM event_audience(e) a
  WHERE a.user_id IS DISTINCT FROM e.creator_id AND a.user_id <> auth.uid()
    AND NOT EXISTS (SELECT 1 FROM event_rsvps r WHERE r.event_id = e.id AND r.user_id = a.user_id);
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE events SET nudged_at = now(), nudge_count = nudge_count + 1 WHERE id = e.id;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION send_event_nudge(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION send_event_nudge(uuid) TO authenticated;

-- Hourly job: also tell organizers who's coming, about 3 days ahead
CREATE OR REPLACE FUNCTION public.send_event_reminders()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE n integer; ev events;
BEGIN
  INSERT INTO notifications (user_id, type, reference_id, message, actor_id, is_read)
  SELECT r.user_id, 'event_reminder', e.id,
         left('Tomorrow: ' || e.title || coalesce(' · ' || nullif(e.location, ''), ''), 300),
         NULL, false
  FROM events e
  JOIN event_rsvps r ON r.event_id = e.id AND r.response IN ('yes', 'maybe')
  WHERE e.start_time >  now() + interval '23 hours'
    AND e.start_time <= now() + interval '24 hours'
    AND NOT EXISTS (SELECT 1 FROM notifications n
                    WHERE n.user_id = r.user_id AND n.type = 'event_reminder' AND n.reference_id = e.id);
  GET DIAGNOSTICS n = ROW_COUNT;

  FOR ev IN
    SELECT * FROM events
     WHERE rsvp_summary_sent_at IS NULL AND creator_id IS NOT NULL
       AND start_time > now() + interval '26 hours' AND start_time <= now() + interval '72 hours'
     FOR UPDATE SKIP LOCKED
  LOOP
    INSERT INTO notifications (user_id, type, reference_id, message, actor_id, is_read)
    SELECT ev.creator_id, 'event_rsvps', ev.id,
           left(ev.title || ', ' || event_when(ev, ev.creator_id) || ': '
                || (SELECT count(*) FROM event_rsvps WHERE event_id = ev.id AND response = 'yes') || ' going, '
                || (SELECT count(*) FROM event_rsvps WHERE event_id = ev.id AND response = 'maybe') || ' maybe. '
                || 'Tap to see who, or remind people to RSVP.', 300),
           NULL, false
    WHERE EXISTS (SELECT 1 FROM profiles WHERE id = ev.creator_id AND deleted_at IS NULL);
    UPDATE events SET rsvp_summary_sent_at = now() WHERE id = ev.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $function$;

-- A deleted event takes its alerts with it
CREATE OR REPLACE FUNCTION public.drop_event_notifications()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  DELETE FROM notifications WHERE reference_id = OLD.id
     AND type IN ('new_event', 'event_reminder', 'event_update', 'event_rsvps', 'event_nudge');
  RETURN NULL;
END $function$;
