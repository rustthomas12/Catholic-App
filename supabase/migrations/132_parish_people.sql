-- The dashboard's parishioner list: everyone, not the newest 100, in one
-- query. The app reads it 1,000 at a time and filters it for searches.
CREATE OR REPLACE FUNCTION parish_people(p_parish_id uuid)
RETURNS TABLE (user_id uuid, full_name text, username text, avatar_url text, vocation_state text,
               is_verified_clergy boolean, role text, joined_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT p.id, p.full_name, p.username, p.avatar_url, p.vocation_state::text, coalesce(p.is_verified_clergy, false),
         a.role::text, coalesce(f.created_at, a.created_at)
    FROM (SELECT pf.user_id FROM parish_follows pf WHERE pf.parish_id = p_parish_id
          UNION SELECT pa.user_id FROM parish_admins pa WHERE pa.parish_id = p_parish_id AND pa.role <> 'pending') x
    JOIN profiles p ON p.id = x.user_id AND p.deleted_at IS NULL
    LEFT JOIN parish_follows f ON f.parish_id = p_parish_id AND f.user_id = x.user_id
    LEFT JOIN parish_admins a ON a.parish_id = p_parish_id AND a.user_id = x.user_id AND a.role <> 'pending'
   WHERE is_platform_admin() OR is_verified_parish_admin(p_parish_id)
   ORDER BY (a.role IS NULL), a.role, coalesce(f.created_at, a.created_at) DESC, p.id
$$;
REVOKE EXECUTE ON FUNCTION parish_people(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION parish_people(uuid) TO authenticated;
-- Replaced by parish_people before anything used it
DROP FUNCTION IF EXISTS parish_team(uuid);
