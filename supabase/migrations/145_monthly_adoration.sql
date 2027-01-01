-- 145: Monthly adoration schedules, two ways:
--   - the Nth weekday of the month: weekday + week_of_month (1-4, or -1 for
--     the last one), e.g. First Friday, Last Sunday;
--   - a date of the month: day_of_month (1-31); months without that day use
--     their last day.
-- Weekly (weekday alone) and one-time (on_date) schedules are unchanged.
-- Sign-ups stay date by date: a monthly schedule's next two dates (this
-- month's and next month's) can be picked.

ALTER TABLE adoration_schedules
  ADD COLUMN IF NOT EXISTS week_of_month smallint CHECK (week_of_month IN (1, 2, 3, 4, -1)),
  ADD COLUMN IF NOT EXISTS day_of_month  smallint CHECK (day_of_month BETWEEN 1 AND 31);
ALTER TABLE adoration_schedules DROP CONSTRAINT IF EXISTS adoration_schedules_check;
ALTER TABLE adoration_schedules DROP CONSTRAINT IF EXISTS adoration_schedules_repeat;
ALTER TABLE adoration_schedules ADD CONSTRAINT adoration_schedules_repeat
  CHECK (num_nonnulls(weekday, on_date, day_of_month) = 1 AND (week_of_month IS NULL OR weekday IS NOT NULL));

-- Whether a schedule takes place on a date
CREATE OR REPLACE FUNCTION adoration_occurs_on(s adoration_schedules, d date) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN s.on_date IS NOT NULL THEN d = s.on_date
    WHEN s.day_of_month IS NOT NULL THEN
      extract(day FROM d)::int = least(s.day_of_month,
        extract(day FROM date_trunc('month', d) + interval '1 month - 1 day')::int)
    WHEN s.week_of_month = -1 THEN
      extract(dow FROM d)::int = s.weekday AND extract(month FROM d + 7) <> extract(month FROM d)
    WHEN s.week_of_month IS NOT NULL THEN
      extract(dow FROM d)::int = s.weekday AND ceil(extract(day FROM d) / 7.0)::int = s.week_of_month
    ELSE extract(dow FROM d)::int = s.weekday
  END
$$;

CREATE OR REPLACE FUNCTION adoration_next_date(s adoration_schedules) RETURNS date
LANGUAGE sql STABLE AS $$
  SELECT coalesce(s.on_date, (
    SELECT min(d::date) FROM generate_series((now() AT TIME ZONE 'America/New_York')::date,
                                             (now() AT TIME ZONE 'America/New_York')::date + 62, interval '1 day') d
     WHERE adoration_occurs_on(s, d::date)))
$$;

-- A real slot on a real date (weekly: the next three weeks; monthly: the
-- next ten weeks), not past, not full. Older app versions send no date:
-- they sign up for the coming one.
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
  IF NEW.on_date IS NULL OR NOT adoration_occurs_on(s, NEW.on_date)
     OR (s.on_date IS NULL AND NEW.on_date > v_today
           + CASE WHEN s.week_of_month IS NULL AND s.day_of_month IS NULL THEN 21 ELSE 70 END) THEN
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

-- Any change of timing or repeat pattern resets the schedule's sign-ups
CREATE OR REPLACE FUNCTION public.adoration_trim_signups()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF (NEW.start_time, NEW.end_time, NEW.slot_minutes, NEW.weekday, NEW.on_date, NEW.week_of_month, NEW.day_of_month)
     IS DISTINCT FROM (OLD.start_time, OLD.end_time, OLD.slot_minutes, OLD.weekday, OLD.on_date, OLD.week_of_month, OLD.day_of_month) THEN
    DELETE FROM adoration_signups WHERE schedule_id = NEW.id;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION adoration_trim_signups() FROM PUBLIC, anon, authenticated;
