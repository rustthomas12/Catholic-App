-- 118: from the myParish comparison (docs/COMPETITOR_MYPARISH.md)
--   1. Online giving link on the parish page (no payments through inFold)
--   2. Confession times next to Mass times
--   3. Weekly bulletin PDFs uploaded by the parish team

-- ── 1 + 2. Parish fields ─────────────────────────────────────
ALTER TABLE parishes ADD COLUMN IF NOT EXISTS giving_url text
  CHECK (giving_url IS NULL OR (giving_url ~* '^https://' AND char_length(giving_url) <= 500));
ALTER TABLE parishes ADD COLUMN IF NOT EXISTS confession_times text
  CHECK (confession_times IS NULL OR char_length(confession_times) <= 500);

-- ── 3. Bulletins ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS parish_bulletins (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parish_id   uuid NOT NULL REFERENCES parishes(id) ON DELETE CASCADE,
  title       text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  file_path   text NOT NULL,              -- path inside the 'bulletins' bucket
  published_on date NOT NULL DEFAULT current_date,
  created_by  uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS parish_bulletins_parish ON parish_bulletins (parish_id, published_on DESC);
ALTER TABLE parish_bulletins ENABLE ROW LEVEL SECURITY;

-- Anyone signed in can read a parish's bulletins; the verified parish team
-- (or a platform admin) adds and removes them
DROP POLICY IF EXISTS parish_bulletins_read ON parish_bulletins;
CREATE POLICY parish_bulletins_read ON parish_bulletins FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS parish_bulletins_insert ON parish_bulletins;
CREATE POLICY parish_bulletins_insert ON parish_bulletins FOR INSERT TO authenticated
  WITH CHECK ((is_verified_parish_admin(parish_id) OR is_platform_admin()) AND created_by = auth.uid()
              AND file_path LIKE parish_id::text || '/%');
DROP POLICY IF EXISTS parish_bulletins_delete ON parish_bulletins;
CREATE POLICY parish_bulletins_delete ON parish_bulletins FOR DELETE TO authenticated
  USING (is_verified_parish_admin(parish_id) OR is_platform_admin());

-- Storage: public PDFs, 15 MB, at bulletins/<parish_id>/<file>.pdf
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('bulletins', 'bulletins', true, 15728640, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = 15728640, allowed_mime_types = ARRAY['application/pdf'];

CREATE OR REPLACE FUNCTION public.can_manage_bulletin_path(p_name text)
 RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE folder text := (storage.foldername(p_name))[1];
BEGIN
  IF folder IS NULL OR folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;
  RETURN is_verified_parish_admin(folder::uuid) OR is_platform_admin();
END $$;
REVOKE ALL ON FUNCTION can_manage_bulletin_path(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION can_manage_bulletin_path(text) TO authenticated;

DROP POLICY IF EXISTS "bulletins: parish team insert" ON storage.objects;
CREATE POLICY "bulletins: parish team insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'bulletins' AND can_manage_bulletin_path(name));
DROP POLICY IF EXISTS "bulletins: parish team delete" ON storage.objects;
CREATE POLICY "bulletins: parish team delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'bulletins' AND can_manage_bulletin_path(name));
