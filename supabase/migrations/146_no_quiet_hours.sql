-- 146: No more quiet hours. Pushes go out when they're created, day or
-- night: missing an urgent parish notice (a cancelled Mass, a funeral) is a
-- bigger risk than a late buzz. Phones' own Focus / Do Not Disturb settings
-- still apply. The daily cap and in-app-only types (102) are unchanged.
-- Anything still held is released now.

CREATE OR REPLACE FUNCTION public.push_deliver_after(p_user_id uuid, p_at timestamptz DEFAULT now())
 RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT NULL::timestamptz
$$;
REVOKE EXECUTE ON FUNCTION push_deliver_after(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION push_deliver_after(uuid, timestamptz) TO service_role;

UPDATE notifications SET deliver_after = now()
 WHERE deliver_after > now() AND pushed_at IS NULL AND push_skip IS NULL;
