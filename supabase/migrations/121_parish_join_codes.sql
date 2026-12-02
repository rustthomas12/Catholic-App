-- 121: Onboarding finds parishes by join code or ZIP, not by name
--   1. Every parish gets a short join code the parish shares with parishioners
--   2. Parishioners can ask for a parish that isn't on inFold yet (stored as a
--      parish_applications row with requested_by). When a platform admin
--      creates the parish from that request, the person who asked follows it
--      and gets a notification.

-- ── 1. Join codes ────────────────────────────────────────────
-- 6 characters, no look-alikes (0/O, 1/I/L)
CREATE OR REPLACE FUNCTION new_parish_join_code() RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path TO 'public' AS $$
DECLARE
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
BEGIN
  LOOP
    code := '';
    FOR i IN 1..6 LOOP
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM parishes WHERE join_code = code);
  END LOOP;
  RETURN code;
END $$;

ALTER TABLE parishes ADD COLUMN IF NOT EXISTS join_code text;
UPDATE parishes SET join_code = new_parish_join_code() WHERE join_code IS NULL;
ALTER TABLE parishes ALTER COLUMN join_code SET DEFAULT new_parish_join_code();
ALTER TABLE parishes ALTER COLUMN join_code SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS parishes_join_code_key ON parishes (join_code);
CREATE INDEX IF NOT EXISTS parishes_zip_idx ON parishes (zip);

-- ── 2. Parishioner requests ──────────────────────────────────
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'parish_added';
ALTER TABLE parish_applications ADD COLUMN IF NOT EXISTS requested_by uuid REFERENCES profiles(id) ON DELETE SET NULL;

-- Nobody can file a request in someone else's name
DROP POLICY IF EXISTS "Anyone can submit parish application" ON parish_applications;
CREATE POLICY "Anyone can submit parish application" ON parish_applications FOR INSERT
  WITH CHECK (requested_by IS NULL OR requested_by = auth.uid());

-- A parishioner sees their own requests (so onboarding can say "requested")
DROP POLICY IF EXISTS "Requesters read their parish requests" ON parish_applications;
CREATE POLICY "Requesters read their parish requests" ON parish_applications FOR SELECT TO authenticated
  USING (requested_by = auth.uid());

-- Parish created from a parishioner's request: they follow it and hear about it
CREATE OR REPLACE FUNCTION parish_request_fulfilled() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE pname text;
BEGIN
  IF NEW.requested_by IS NULL OR NEW.created_parish_id IS NULL
     OR OLD.created_parish_id IS NOT DISTINCT FROM NEW.created_parish_id THEN
    RETURN NEW;
  END IF;
  SELECT name INTO pname FROM parishes WHERE id = NEW.created_parish_id;
  INSERT INTO parish_follows (parish_id, user_id) VALUES (NEW.created_parish_id, NEW.requested_by)
    ON CONFLICT (parish_id, user_id) DO NOTHING;
  UPDATE profiles SET parish_id = NEW.created_parish_id
   WHERE id = NEW.requested_by AND parish_id IS NULL;
  INSERT INTO notifications (user_id, type, reference_id, actor_id, is_read, message)
  VALUES (NEW.requested_by, 'parish_added', NEW.created_parish_id, auth.uid(), false,
          coalesce(pname, 'Your parish') || ' is now on inFold. You''re following it, so you''ll see its announcements and events.');
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS parish_request_fulfilled ON parish_applications;
CREATE TRIGGER parish_request_fulfilled AFTER UPDATE OF created_parish_id ON parish_applications
  FOR EACH ROW EXECUTE FUNCTION parish_request_fulfilled();
