-- 127: People who apply for their parish in the app can see what happened to it
ALTER TABLE parish_applications ADD COLUMN IF NOT EXISTS applied_by uuid REFERENCES profiles(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS parish_applications_applied_by_idx ON parish_applications (applied_by) WHERE applied_by IS NOT NULL;

-- Nobody can apply or ask in someone else's name
DROP POLICY IF EXISTS "Anyone can submit parish application" ON parish_applications;
CREATE POLICY "Anyone can submit parish application" ON parish_applications FOR INSERT
  WITH CHECK ((requested_by IS NULL OR requested_by = auth.uid()) AND (applied_by IS NULL OR applied_by = auth.uid()));

DROP POLICY IF EXISTS "Applicants read their parish applications" ON parish_applications;
CREATE POLICY "Applicants read their parish applications" ON parish_applications FOR SELECT TO authenticated
  USING (applied_by = auth.uid());
