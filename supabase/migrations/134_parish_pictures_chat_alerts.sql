-- A picture for each parish: one of ours (public/pictures) or an uploaded photo
ALTER TABLE parishes ADD COLUMN IF NOT EXISTS avatar_url text
  CHECK (avatar_url ~ '^https://(app\.getinfold\.app/pictures/|pamggwafyfqxogvqfsox\.supabase\.co/storage/v1/object/public/groups/)' AND length(avatar_url) < 500);

-- Group chat: every message alerts (131 sent one per group until it was read).
-- The bell list keeps only the newest unread line per group. An alert still
-- waiting for send-push to claim it stays, or that message would never buzz.
CREATE OR REPLACE FUNCTION notify_group_message() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE who text; place text;
BEGIN
  SELECT full_name INTO who FROM profiles WHERE id = NEW.user_id;
  SELECT name INTO place FROM groups WHERE id = NEW.group_id;
  DELETE FROM notifications
   WHERE type = 'group_message' AND reference_id = NEW.group_id AND NOT is_read AND user_id <> NEW.user_id
     AND (pushed_at IS NOT NULL OR push_skip IS NOT NULL OR deliver_after > now());
  INSERT INTO notifications (user_id, type, reference_id, message, actor_id, is_read)
  SELECT m.user_id, 'group_message', NEW.group_id,
         left(coalesce(who, 'Someone') || ' in ' || coalesce(place, 'your group') || ': ' || NEW.content, 300), NEW.user_id, false
  FROM group_members m
  WHERE m.group_id = NEW.group_id AND m.user_id <> NEW.user_id;
  RETURN NULL;
END $$;
