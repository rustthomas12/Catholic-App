-- 147: Mute someone in a parish: a lighter step than blocking (113).
--
-- A muted person stays a parishioner: they keep following the parish and
-- see its posts, events and Mass times, and can still RSVP and sign up.
-- They can't post in the parish or comment on its posts; trying shows
-- "You can't post in this parish right now." Their existing posts stay.
-- Verified parish admins and staff (and platform admins) mute and unmute,
-- from a post's menu or Parish Admin -> Parishioners. The parish team
-- can't be muted; a muted moderator stops being one.

CREATE TABLE IF NOT EXISTS parish_mutes (
  parish_id  uuid NOT NULL REFERENCES parishes(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  muted_by   uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (parish_id, user_id)
);
CREATE INDEX IF NOT EXISTS parish_mutes_user ON parish_mutes (user_id);
ALTER TABLE parish_mutes ENABLE ROW LEVEL SECURITY;

-- The parish team sees the list; changes go through the functions below
DROP POLICY IF EXISTS parish_mutes_team_read ON parish_mutes;
CREATE POLICY parish_mutes_team_read ON parish_mutes FOR SELECT TO authenticated
  USING (is_verified_parish_admin(parish_id) OR is_platform_admin());

CREATE OR REPLACE FUNCTION public.is_muted_in_parish(p_parish_id uuid, p_user_id uuid DEFAULT auth.uid())
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT p_parish_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM parish_mutes WHERE parish_id = p_parish_id AND user_id = p_user_id)
$$;

CREATE OR REPLACE FUNCTION public.mute_in_parish(p_parish_id uuid, p_user_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT (is_verified_parish_admin(p_parish_id) OR is_platform_admin()) THEN
    RAISE EXCEPTION 'Only the parish team can mute people' USING ERRCODE = '42501';
  END IF;
  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'You can''t mute yourself' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM parish_admins WHERE parish_id = p_parish_id AND user_id = p_user_id AND role <> 'pending') THEN
    RAISE EXCEPTION 'The parish team can''t be muted' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO parish_mutes (parish_id, user_id, muted_by) VALUES (p_parish_id, p_user_id, auth.uid())
  ON CONFLICT DO NOTHING;
  DELETE FROM parish_moderators WHERE parish_id = p_parish_id AND user_id = p_user_id;
END $$;

CREATE OR REPLACE FUNCTION public.unmute_in_parish(p_parish_id uuid, p_user_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT (is_verified_parish_admin(p_parish_id) OR is_platform_admin()) THEN
    RAISE EXCEPTION 'Only the parish team can unmute people' USING ERRCODE = '42501';
  END IF;
  DELETE FROM parish_mutes WHERE parish_id = p_parish_id AND user_id = p_user_id;
END $$;

REVOKE ALL ON FUNCTION is_muted_in_parish(uuid, uuid), mute_in_parish(uuid, uuid), unmute_in_parish(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION is_muted_in_parish(uuid, uuid), mute_in_parish(uuid, uuid), unmute_in_parish(uuid, uuid) TO authenticated;

-- No new posts in the parish, and no comments on its posts
CREATE OR REPLACE FUNCTION public.refuse_muted_post() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF is_muted_in_parish(NEW.parish_id, NEW.author_id) THEN
    RAISE EXCEPTION 'You can''t post in this parish right now.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.refuse_muted_comment() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM posts p WHERE p.id = NEW.post_id AND is_muted_in_parish(p.parish_id, NEW.author_id)) THEN
    RAISE EXCEPTION 'You can''t comment in this parish right now.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION refuse_muted_post(), refuse_muted_comment() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS posts_refuse_muted ON posts;
CREATE TRIGGER posts_refuse_muted BEFORE INSERT ON posts
  FOR EACH ROW WHEN (NEW.parish_id IS NOT NULL) EXECUTE FUNCTION refuse_muted_post();
DROP TRIGGER IF EXISTS comments_refuse_muted ON comments;
CREATE TRIGGER comments_refuse_muted BEFORE INSERT ON comments
  FOR EACH ROW EXECUTE FUNCTION refuse_muted_comment();

-- Blocking supersedes a mute
CREATE OR REPLACE FUNCTION public.drop_mute_on_ban() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  DELETE FROM parish_mutes WHERE parish_id = NEW.parish_id AND user_id = NEW.user_id;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION drop_mute_on_ban() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS parish_bans_drop_mute ON parish_bans;
CREATE TRIGGER parish_bans_drop_mute AFTER INSERT ON parish_bans
  FOR EACH ROW EXECUTE FUNCTION drop_mute_on_ban();
