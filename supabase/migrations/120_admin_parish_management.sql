-- 120: Platform admins create parishes and run any parish's dashboard
--   1. Create parishes (Admin → Parishes), edit any parish's details
--   2. Read/act on everything a parish dashboard shows, without being on
--      the parish team (messages, followers, integrations, billing view)
--   3. Parish applications remember the parish created from them

-- ── 1. Parishes ──────────────────────────────────────────────
DROP POLICY IF EXISTS "Platform admins can create parishes" ON parishes;
CREATE POLICY "Platform admins can create parishes" ON parishes FOR INSERT TO authenticated
  WITH CHECK (is_platform_admin());
DROP POLICY IF EXISTS "Platform admins can update parishes" ON parishes;
CREATE POLICY "Platform admins can update parishes" ON parishes FOR UPDATE TO authenticated
  USING (is_platform_admin()) WITH CHECK (is_platform_admin());

-- ── 2. Dashboard data ────────────────────────────────────────
DROP POLICY IF EXISTS "Platform admins read parish messages" ON parish_messages;
CREATE POLICY "Platform admins read parish messages" ON parish_messages FOR SELECT TO authenticated
  USING (is_platform_admin());
DROP POLICY IF EXISTS "Platform admins update parish messages" ON parish_messages;
CREATE POLICY "Platform admins update parish messages" ON parish_messages FOR UPDATE TO authenticated
  USING (is_platform_admin()) WITH CHECK (is_platform_admin());

DROP POLICY IF EXISTS "Platform admins read parish followers" ON parish_follows;
CREATE POLICY "Platform admins read parish followers" ON parish_follows FOR SELECT TO authenticated
  USING (is_platform_admin());

DROP POLICY IF EXISTS "Platform admins manage integrations" ON parish_integrations;
CREATE POLICY "Platform admins manage integrations" ON parish_integrations FOR ALL TO authenticated
  USING (is_platform_admin()) WITH CHECK (is_platform_admin());
DROP POLICY IF EXISTS "Platform admins read integration logs" ON integration_logs;
CREATE POLICY "Platform admins read integration logs" ON integration_logs FOR SELECT TO authenticated
  USING (is_platform_admin());

DROP POLICY IF EXISTS "Platform admins read parish subscriptions" ON parish_subscriptions;
CREATE POLICY "Platform admins read parish subscriptions" ON parish_subscriptions FOR SELECT TO authenticated
  USING (is_platform_admin());

DROP POLICY IF EXISTS "Platform admins manage sponsorship codes" ON parish_sponsorship_codes;
CREATE POLICY "Platform admins manage sponsorship codes" ON parish_sponsorship_codes FOR ALL TO authenticated
  USING (is_platform_admin()) WITH CHECK (is_platform_admin());
DROP POLICY IF EXISTS "Platform admins read parish activations" ON sponsored_activations;
CREATE POLICY "Platform admins read parish activations" ON sponsored_activations FOR SELECT TO authenticated
  USING (is_platform_admin());

-- ── 3. Applications → parishes ───────────────────────────────
ALTER TABLE parish_applications ADD COLUMN IF NOT EXISTS created_parish_id uuid REFERENCES parishes(id) ON DELETE SET NULL;

-- Hand a new parish to its contact: find their inFold account by email
CREATE OR REPLACE FUNCTION admin_find_user_by_email(p_email text)
RETURNS TABLE (id uuid, full_name text, email text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Platform admins only' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT p.id, p.full_name, u.email::text
    FROM auth.users u JOIN profiles p ON p.id = u.id
   WHERE lower(u.email) = lower(trim(p_email)) AND p.deleted_at IS NULL
   LIMIT 1;
END $$;
REVOKE ALL ON FUNCTION admin_find_user_by_email(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_find_user_by_email(text) TO authenticated;
