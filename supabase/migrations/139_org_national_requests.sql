-- 139: longer organization descriptions; national organizations need
-- platform-admin approval
--
-- * Descriptions could be at most 2,000 characters; now 10,000.
-- * Anyone creating an organization could insert it with
--   org_type = 'national' (the guard only checked updates). Now a new
--   organization is always standalone. Asking to be national records
--   national_requested_at; platform admins get an alert and approve or
--   decline in Platform Admin (admin_resolve_national_request), the same
--   way parish admins are verified. The organization's admins are told
--   the outcome.

ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'national_request';
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'national_request_resolved';

ALTER TABLE organizations DROP CONSTRAINT IF EXISTS orgs_desc_len;
ALTER TABLE organizations ADD CONSTRAINT orgs_desc_len CHECK (char_length(coalesce(description, '')) <= 10000);

ALTER TABLE organizations ADD COLUMN IF NOT EXISTS national_requested_at timestamptz;

CREATE INDEX IF NOT EXISTS organizations_national_requested_idx
  ON organizations(national_requested_at) WHERE national_requested_at IS NOT NULL;

-- Verification fields: as in 042, plus org_type and parent on insert
CREATE OR REPLACE FUNCTION guard_org_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF is_trusted_writer() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.is_official := false;  -- the badge is granted by platform admins only
    -- National: by inFold's approval. Chapter: created by an admin of the
    -- national org (New Chapter in its dashboard), or linked later when the
    -- national org approves a chapter request.
    IF NEW.org_type = 'chapter' AND NEW.parent_org_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM organizations p WHERE p.id = NEW.parent_org_id AND p.org_type = 'national')
       AND EXISTS (SELECT 1 FROM organization_members m
                    WHERE m.org_id = NEW.parent_org_id AND m.user_id = auth.uid() AND m.role = 'admin') THEN
      NULL;
    ELSE
      NEW.org_type := 'standalone';
      NEW.parent_org_id := NULL;
    END IF;
    IF NEW.national_requested_at IS NOT NULL THEN NEW.national_requested_at := now(); END IF;
    RETURN NEW;
  END IF;
  IF coalesce(current_setting('infold.chapter_approval', true), '') = 'on' THEN RETURN NEW; END IF;
  IF NEW.is_official IS DISTINCT FROM OLD.is_official
  OR NEW.org_type    IS DISTINCT FROM OLD.org_type
  OR NEW.created_by  IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'Not allowed to change verification fields' USING ERRCODE = '42501';
  END IF;
  -- An org admin may ask (or withdraw the request); only a standalone org can ask
  IF NEW.national_requested_at IS DISTINCT FROM OLD.national_requested_at THEN
    IF NEW.national_requested_at IS NOT NULL THEN
      IF OLD.org_type <> 'standalone' OR OLD.national_requested_at IS NOT NULL THEN
        NEW.national_requested_at := OLD.national_requested_at;
      ELSE
        NEW.national_requested_at := now();
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION guard_org_update() FROM PUBLIC, anon, authenticated;

-- Alert platform admins when an organization asks
CREATE OR REPLACE FUNCTION notify_national_request()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.national_requested_at IS NULL
  OR (TG_OP = 'UPDATE' AND OLD.national_requested_at IS NOT NULL) THEN
    RETURN NEW;
  END IF;
  INSERT INTO notifications (user_id, type, reference_id, actor_id, is_read, message)
  SELECT p.id, 'national_request', NEW.id, NEW.created_by, false,
         NEW.name || ' asked to be a national organization. Review it in Platform Admin.'
    FROM profiles p
   WHERE p.is_admin AND p.deleted_at IS NULL;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION notify_national_request() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_notify_national_request ON organizations;
CREATE TRIGGER trg_notify_national_request
  AFTER INSERT OR UPDATE OF national_requested_at ON organizations
  FOR EACH ROW EXECUTE FUNCTION notify_national_request();

-- Platform Admin: the waiting requests
CREATE OR REPLACE FUNCTION admin_national_requests()
RETURNS TABLE (id uuid, name text, city text, state text, category text, description text,
               website text, email text, requested_at timestamptz, created_by uuid,
               requester_name text, member_count bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT o.id, o.name, o.city, o.state, o.category, o.description, o.website, o.email,
           o.national_requested_at, o.created_by, pr.full_name,
           (SELECT count(*) FROM organization_members m WHERE m.org_id = o.id)
      FROM organizations o
      LEFT JOIN profiles pr ON pr.id = o.created_by
     WHERE o.national_requested_at IS NOT NULL
     ORDER BY o.national_requested_at;
END $$;
REVOKE EXECUTE ON FUNCTION admin_national_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_national_requests() TO authenticated;

-- Platform Admin: approve (becomes national) or decline (stays standalone)
CREATE OR REPLACE FUNCTION admin_resolve_national_request(p_org_id uuid, p_approve boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o organizations%ROWTYPE;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  SELECT * INTO o FROM organizations WHERE id = p_org_id FOR UPDATE;
  IF NOT FOUND OR o.national_requested_at IS NULL THEN
    RAISE EXCEPTION 'No national request for this organization' USING ERRCODE = 'P0002';
  END IF;
  UPDATE organizations
     SET national_requested_at = NULL,
         org_type = CASE WHEN p_approve AND org_type = 'standalone' THEN 'national' ELSE org_type END
   WHERE id = p_org_id;
  INSERT INTO notifications (user_id, type, reference_id, actor_id, is_read, message)
  SELECT m.user_id, 'national_request_resolved', p_org_id, auth.uid(), false,
         CASE WHEN p_approve
           THEN o.name || ' is now a national organization. Local chapters can ask to join it.'
           ELSE o.name || ' wasn''t approved as a national organization. Write to info@getinfold.app with any questions.'
         END
    FROM organization_members m
   WHERE m.org_id = p_org_id AND m.role = 'admin';
END $$;
REVOKE EXECUTE ON FUNCTION admin_resolve_national_request(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_resolve_national_request(uuid, boolean) TO authenticated;
