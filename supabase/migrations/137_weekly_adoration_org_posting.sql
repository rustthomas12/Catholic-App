-- Tester comments, Dec 5

-- 1. Adoration sign-ups are week by week: each is for one date. A weekly
--    schedule's slots open fresh every week (this week and next can be
--    picked); a one-time schedule's date is its only date.
ALTER TABLE adoration_signups ADD COLUMN IF NOT EXISTS on_date date;

CREATE OR REPLACE FUNCTION adoration_next_date(s adoration_schedules) RETURNS date
LANGUAGE sql STABLE AS $$
  SELECT coalesce(s.on_date,
    (now() AT TIME ZONE 'America/New_York')::date
      + ((s.weekday - extract(dow FROM (now() AT TIME ZONE 'America/New_York')::date)::int + 7) % 7))
$$;

-- Standing weekly sign-ups become sign-ups for the coming week
UPDATE adoration_signups a SET on_date = adoration_next_date(s)
  FROM adoration_schedules s WHERE s.id = a.schedule_id AND a.on_date IS NULL;
ALTER TABLE adoration_signups ALTER COLUMN on_date SET NOT NULL;
ALTER TABLE adoration_signups DROP CONSTRAINT IF EXISTS adoration_signups_pkey;
ALTER TABLE adoration_signups ADD PRIMARY KEY (schedule_id, on_date, slot_index, user_id);

-- A real slot on a real date (this week or the next two), not past, not full.
-- Older app versions send no date: they sign up for the coming one.
CREATE OR REPLACE FUNCTION public.adoration_signup_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s adoration_schedules; v_taken int; v_today date := (now() AT TIME ZONE 'America/New_York')::date;
BEGIN
  SELECT * INTO s FROM adoration_schedules WHERE id = NEW.schedule_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That adoration schedule no longer exists' USING ERRCODE = '23503'; END IF;
  IF NEW.slot_index >= adoration_slot_count(s) THEN
    RAISE EXCEPTION 'That time slot does not exist' USING ERRCODE = '22023';
  END IF;
  NEW.on_date := coalesce(NEW.on_date, adoration_next_date(s));
  IF s.on_date IS NOT NULL AND NEW.on_date <> s.on_date THEN
    RAISE EXCEPTION 'That date is not on this schedule' USING ERRCODE = '22023';
  END IF;
  IF s.weekday IS NOT NULL AND (extract(dow FROM NEW.on_date)::int <> s.weekday OR NEW.on_date > v_today + 21) THEN
    RAISE EXCEPTION 'That date is not on this schedule' USING ERRCODE = '22023';
  END IF;
  -- A day's grace: the parish may be west of New York
  IF NEW.on_date < v_today - 1 THEN
    RAISE EXCEPTION 'That adoration has already taken place' USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO v_taken FROM adoration_signups
   WHERE schedule_id = NEW.schedule_id AND on_date = NEW.on_date AND slot_index = NEW.slot_index;
  IF v_taken >= s.capacity THEN
    RAISE EXCEPTION 'That hour is already full' USING ERRCODE = 'P0001', HINT = 'slot_full';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION adoration_signup_guard() FROM PUBLIC, anon, authenticated;

-- How full each slot is on each coming date (counts only, no names)
DROP FUNCTION IF EXISTS adoration_slot_counts(uuid[]);
CREATE FUNCTION public.adoration_slot_counts(p_schedule_ids uuid[])
 RETURNS TABLE (schedule_id uuid, slot_index smallint, taken int, on_date date)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT a.schedule_id, a.slot_index, count(*)::int, a.on_date
    FROM adoration_signups a
   WHERE a.schedule_id = ANY (p_schedule_ids[1:50]) AND auth.uid() IS NOT NULL
     AND a.on_date >= (now() AT TIME ZONE 'America/New_York')::date - 1
   GROUP BY a.schedule_id, a.on_date, a.slot_index
$$;
REVOKE ALL ON FUNCTION adoration_slot_counts(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION adoration_slot_counts(uuid[]) TO authenticated;

-- 2. An organization's page opens for posts once it's set up: a running plan
--    (trial included), or a chapter of a national organization (always free)
CREATE OR REPLACE FUNCTION org_is_open(p_org_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM organizations WHERE id = p_org_id AND org_type = 'chapter')
      OR EXISTS (SELECT 1 FROM org_subscriptions WHERE org_id = p_org_id AND status IN ('trialing', 'active'))
$$;
GRANT EXECUTE ON FUNCTION org_is_open(uuid) TO authenticated;

DROP POLICY IF EXISTS "Users can create posts" ON posts;
CREATE POLICY "Users can create posts" ON posts FOR INSERT TO public
  WITH CHECK (((auth.uid() = author_id) AND (NOT (EXISTS ( SELECT 1
   FROM profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.suspended_at IS NOT NULL))))) AND ((group_id IS NULL) OR is_group_member(group_id)) AND ((org_id IS NULL) OR (is_org_member(org_id) AND (org_is_open(org_id) OR is_platform_admin()))) AND ((parish_id IS NULL) OR is_parish_member(parish_id)) AND ((NOT COALESCE(is_announcement, false)) OR ((parish_id IS NOT NULL) AND is_verified_parish_admin(parish_id)) OR ((org_id IS NOT NULL) AND is_org_admin(org_id)) OR is_platform_admin())));
