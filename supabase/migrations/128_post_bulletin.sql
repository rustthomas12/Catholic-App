-- 128: an announcement about a bulletin carries the bulletin, so the post can
-- show a "Read the bulletin" button (testers couldn't find it on the parish page).
ALTER TABLE posts ADD COLUMN IF NOT EXISTS bulletin_id uuid REFERENCES parish_bulletins(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS posts_bulletin_id_idx ON posts (bulletin_id) WHERE bulletin_id IS NOT NULL;

-- Announcements the app already wrote: match on the parish and the title line
UPDATE posts p SET bulletin_id = b.id
  FROM parish_bulletins b
 WHERE p.bulletin_id IS NULL AND p.is_announcement
   AND p.parish_id = b.parish_id
   AND p.content LIKE '%This week''s bulletin is up.%'
   AND split_part(p.content, E'\n\n', 1) = b.title
   AND p.created_at BETWEEN b.created_at AND b.created_at + interval '5 minutes';

NOTIFY pgrst, 'reload schema';
