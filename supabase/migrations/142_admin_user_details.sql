-- 142: Fuller user details for the platform admin's Users list.
--
-- admin_users(search, filter) replaces the plain profiles query. For each
-- user it adds what only the server can see or join up: sign-in email and
-- methods, last sign-in, home and followed parishes, parish staff roles,
-- groups, organizations, post count and the phones they get pushes on.
-- Search matches name, username or email. Platform admins only.

CREATE OR REPLACE FUNCTION admin_users(p_search text DEFAULT NULL, p_filter text DEFAULT 'all', p_limit int DEFAULT 50)
RETURNS json
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  q text := nullif(btrim(coalesce(p_search, '')), '');
  pat text;
  result json;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  -- Escape LIKE wildcards so a search for "a_b" means that text
  pat := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  SELECT coalesce(json_agg(row_to_json(u)), '[]'::json) INTO result FROM (
    SELECT
      p.id, p.full_name, p.username, p.avatar_url, p.suspended_at, p.created_at,
      p.is_verified_clergy, p.is_admin, p.vocation_state, p.last_active_at,
      p.onboarding_completed, p.language,
      au.email,
      au.email_confirmed_at IS NOT NULL AS email_confirmed,
      au.last_sign_in_at,
      (SELECT coalesce(json_agg(DISTINCT i.provider), '[]'::json) FROM auth.identities i WHERE i.user_id = p.id) AS providers,
      (SELECT json_build_object('id', hp.id, 'name', hp.name, 'city', hp.city, 'state', hp.state)
         FROM parishes hp WHERE hp.id = p.parish_id) AS home_parish,
      (SELECT coalesce(json_agg(json_build_object('id', fp.id, 'name', fp.name, 'city', fp.city, 'state', fp.state, 'since', f.created_at) ORDER BY f.created_at), '[]'::json)
         FROM parish_follows f JOIN parishes fp ON fp.id = f.parish_id WHERE f.user_id = p.id) AS followed_parishes,
      (SELECT coalesce(json_agg(json_build_object('id', ap.id, 'name', ap.name, 'role', a.role)), '[]'::json)
         FROM parish_admins a JOIN parishes ap ON ap.id = a.parish_id WHERE a.user_id = p.id) AS parish_roles,
      (SELECT coalesce(json_agg(json_build_object('id', g.id, 'name', g.name, 'role', gm.role, 'since', gm.joined_at) ORDER BY gm.joined_at), '[]'::json)
         FROM group_members gm JOIN groups g ON g.id = gm.group_id WHERE gm.user_id = p.id) AS groups,
      (SELECT coalesce(json_agg(json_build_object('id', o.id, 'name', o.name, 'type', o.org_type, 'role', om.role, 'since', om.joined_at) ORDER BY om.joined_at), '[]'::json)
         FROM organization_members om JOIN organizations o ON o.id = om.org_id WHERE om.user_id = p.id) AS organizations,
      (SELECT count(*) FROM posts x WHERE x.author_id = p.id AND x.deleted_at IS NULL) AS post_count,
      (SELECT coalesce(json_agg(DISTINCT t.platform), '[]'::json) FROM native_push_tokens t WHERE t.user_id = p.id) AS push_platforms
    FROM profiles p
    LEFT JOIN auth.users au ON au.id = p.id
    WHERE p.deleted_at IS NULL
      AND (q IS NULL OR p.full_name ILIKE pat OR p.username ILIKE pat OR au.email ILIKE pat)
      AND CASE p_filter
            WHEN 'clergy'    THEN p.is_verified_clergy
            WHEN 'suspended' THEN p.suspended_at IS NOT NULL
            WHEN 'admin'     THEN p.is_admin
            ELSE true
          END
    ORDER BY p.suspended_at DESC NULLS LAST, p.created_at DESC
    LIMIT least(greatest(coalesce(p_limit, 50), 1), 200)
  ) u;
  RETURN result;
END $$;

REVOKE EXECUTE ON FUNCTION admin_users(text, text, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_users(text, text, int) TO authenticated;
