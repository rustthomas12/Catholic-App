-- 144: The platform admin can take someone off a parish's team (pastor,
-- admin or staff). Optionally also removes their verified clergy badge,
-- which is only allowed once they no longer run any parish.
-- They keep following the parish as an ordinary parishioner.

CREATE OR REPLACE FUNCTION admin_remove_parish_admin(p_parish_id uuid, p_user_id uuid, p_remove_badge boolean DEFAULT false)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE removed int; still_runs int;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  DELETE FROM parish_admins WHERE parish_id = p_parish_id AND user_id = p_user_id;
  GET DIAGNOSTICS removed = ROW_COUNT;
  -- A half-finished pastor application for this parish goes too
  UPDATE profiles SET pending_pastor_parish_id = NULL
   WHERE id = p_user_id AND pending_pastor_parish_id = p_parish_id;
  SELECT count(*) INTO still_runs FROM parish_admins WHERE user_id = p_user_id AND role <> 'pending';
  IF p_remove_badge AND still_runs = 0 THEN
    UPDATE profiles SET is_verified_clergy = false WHERE id = p_user_id;
  END IF;
  RETURN json_build_object('removed', removed > 0, 'still_runs', still_runs,
                           'badge_removed', p_remove_badge AND still_runs = 0);
END $$;
REVOKE EXECUTE ON FUNCTION admin_remove_parish_admin(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_remove_parish_admin(uuid, uuid, boolean) TO authenticated;
