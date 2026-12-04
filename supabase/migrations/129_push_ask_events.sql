-- 129: how the requests to turn on notifications do: who saw each one, who
-- tapped "Turn on", and whether notifications really came on.
-- Admin → Health shows the totals. Rows are deleted with the account.
CREATE TABLE IF NOT EXISTS push_ask_events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id    uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  source     text NOT NULL CHECK (source IN ('onboarding','banner','event','post','prayer','group','message','alerts','home')),
  action     text NOT NULL CHECK (action IN ('shown','yes','no','on','refused','failed')),
  platform   text CHECK (char_length(platform) <= 20)
);
CREATE INDEX IF NOT EXISTS push_ask_events_created_idx ON push_ask_events (created_at DESC);
CREATE INDEX IF NOT EXISTS push_ask_events_user_idx ON push_ask_events (user_id);
ALTER TABLE push_ask_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own answers only" ON push_ask_events;
CREATE POLICY "Own answers only" ON push_ask_events FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Platform admins read" ON push_ask_events;
CREATE POLICY "Platform admins read" ON push_ask_events FOR SELECT TO authenticated USING (is_platform_admin());
REVOKE ALL ON push_ask_events FROM anon, authenticated;
GRANT INSERT, SELECT ON push_ask_events TO authenticated;

-- People (not taps) per request over the last 30 days, and how many have
-- notifications on at all
CREATE OR REPLACE FUNCTION admin_push_asks()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Platform admins only' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'people', (SELECT count(*) FROM profiles WHERE deleted_at IS NULL),
    'people_on', (SELECT count(*) FROM profiles p WHERE p.deleted_at IS NULL
                   AND (EXISTS (SELECT 1 FROM native_push_tokens t WHERE t.user_id = p.id)
                     OR EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.user_id = p.id))),
    'asks', coalesce((SELECT jsonb_agg(a ORDER BY a.shown DESC) FROM (
      SELECT source,
             count(DISTINCT user_id) FILTER (WHERE action = 'shown')   AS shown,
             count(DISTINCT user_id) FILTER (WHERE action = 'yes')     AS yes,
             count(DISTINCT user_id) FILTER (WHERE action = 'on')      AS turned_on,
             count(DISTINCT user_id) FILTER (WHERE action = 'refused') AS refused,
             count(DISTINCT user_id) FILTER (WHERE action = 'failed')  AS failed
        FROM push_ask_events WHERE created_at > now() - interval '30 days' GROUP BY source) a), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION admin_push_asks() FROM public, anon;
GRANT EXECUTE ON FUNCTION admin_push_asks() TO authenticated;
NOTIFY pgrst, 'reload schema';
