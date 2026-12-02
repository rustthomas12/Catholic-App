-- 122: Confession times use the same day → times rows as Mass times
--   (was free text from migration 118). Existing text is kept as one row.
ALTER TABLE parishes DROP CONSTRAINT IF EXISTS parishes_confession_times_check;
ALTER TABLE parishes ALTER COLUMN confession_times TYPE jsonb
  USING CASE WHEN confession_times IS NULL OR btrim(confession_times) = '' THEN NULL
             ELSE jsonb_build_object('Times', confession_times) END;
ALTER TABLE parishes ADD CONSTRAINT parishes_confession_times_check
  CHECK (confession_times IS NULL OR (jsonb_typeof(confession_times) = 'object' AND length(confession_times::text) <= 2000));
