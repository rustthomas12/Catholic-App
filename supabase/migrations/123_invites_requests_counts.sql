-- 123: Parish admin invites you can track, and request counts parishioners see
--   1. parish_invites: every "Invite and make parish admin" (admin-parish-invite)
--      so Admin → Parishes can show Invited / Joined and resend
--   2. parish_request_count(): "3 people have asked for St. Mary" after a
--      parishioner asks for a parish that isn't on inFold

-- ── 1. Invites ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS parish_invites (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parish_id   uuid NOT NULL REFERENCES parishes(id) ON DELETE CASCADE,
  user_id     uuid REFERENCES profiles(id) ON DELETE CASCADE,
  email       text NOT NULL,
  full_name   text,
  invited_by  uuid REFERENCES profiles(id) ON DELETE SET NULL,
  invited_at  timestamptz NOT NULL DEFAULT now(),
  send_count  int NOT NULL DEFAULT 1,
  UNIQUE (parish_id, email)
);
ALTER TABLE parish_invites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Platform admins manage parish invites" ON parish_invites;
CREATE POLICY "Platform admins manage parish invites" ON parish_invites FOR ALL TO authenticated
  USING (is_platform_admin()) WITH CHECK (is_platform_admin());

-- Status comes from the account itself: joined = has signed in since the invite
CREATE OR REPLACE FUNCTION admin_parish_invites(p_parish_ids uuid[] DEFAULT NULL)
RETURNS TABLE (id uuid, parish_id uuid, parish_name text, email text, full_name text,
               invited_at timestamptz, send_count int, joined_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Platform admins only' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT i.id, i.parish_id, p.name, i.email, i.full_name, i.invited_at, i.send_count,
           CASE WHEN u.last_sign_in_at >= i.invited_at - interval '1 minute' THEN u.last_sign_in_at END
      FROM parish_invites i
      JOIN parishes p ON p.id = i.parish_id
      LEFT JOIN auth.users u ON u.id = i.user_id
     WHERE p_parish_ids IS NULL OR i.parish_id = ANY (p_parish_ids)
     ORDER BY i.invited_at DESC
     LIMIT 200;
END $$;
REVOKE ALL ON FUNCTION admin_parish_invites(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_parish_invites(uuid[]) TO authenticated;

-- ── 2. How many people asked for this parish ──────────────────
-- Counts only; never says who. Name match ignores case, "St."/"Saint" and
-- the word "Parish"/"Church".
CREATE OR REPLACE FUNCTION parish_request_count(p_name text, p_city text, p_state text)
RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH norm AS (
    SELECT regexp_replace(regexp_replace(lower(coalesce(x, '')), '\m(saint|st\.?|parish|church|the|of)\M', '', 'g'), '[^a-z0-9]', '', 'g') AS n, x
      FROM unnest(ARRAY[p_name]) AS x
  )
  SELECT count(*)::int
    FROM parish_applications a, norm
   WHERE a.created_parish_id IS NULL
     AND coalesce(a.status, 'new') <> 'dismissed'
     AND upper(coalesce(a.state, '')) = upper(coalesce(p_state, ''))
     AND lower(btrim(coalesce(a.city, ''))) = lower(btrim(coalesce(p_city, '')))
     AND regexp_replace(regexp_replace(lower(a.parish_name), '\m(saint|st\.?|parish|church|the|of)\M', '', 'g'), '[^a-z0-9]', '', 'g') = norm.n
$$;
REVOKE ALL ON FUNCTION parish_request_count(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION parish_request_count(text, text, text) TO authenticated;
