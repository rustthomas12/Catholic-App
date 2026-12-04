-- Fixes from the December 2026 audit. Additive: older app versions keep working.

-- ── 1. Scheduled posts are private to their author and that place's team ──
DROP POLICY IF EXISTS "Authenticated users can read scheduled posts" ON scheduled_posts;
DROP POLICY IF EXISTS "Team can read scheduled posts" ON scheduled_posts;
CREATE POLICY "Team can read scheduled posts" ON scheduled_posts FOR SELECT TO authenticated
  USING (author_id = auth.uid() OR can_admin_post_target(parish_id, group_id, org_id));
-- Refuse blocked words when scheduling, while the author can still fix them
DROP TRIGGER IF EXISTS trg_filter_scheduled_posts ON scheduled_posts;
CREATE TRIGGER trg_filter_scheduled_posts BEFORE INSERT OR UPDATE OF content ON scheduled_posts
  FOR EACH ROW EXECUTE FUNCTION reject_blocked_terms('content');

-- ── 2. Suspended members can't write anywhere ──
CREATE OR REPLACE FUNCTION am_i_suspended() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND (suspended_at IS NOT NULL OR deleted_at IS NOT NULL))
$$;
REVOKE EXECUTE ON FUNCTION am_i_suspended() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION am_i_suspended() TO authenticated;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['direct_messages','group_chat_messages','groups','group_join_requests','prayer_requests',
                           'parish_messages','events','event_rsvps','organizations'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Suspended members cannot add" ON %I', t);
    EXECUTE format('CREATE POLICY "Suspended members cannot add" ON %I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT am_i_suspended())', t);
  END LOOP;
END $$;

-- ── 3. Dates on posts and messages come from the server ──
CREATE OR REPLACE FUNCTION stamp_created_at() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT is_trusted_writer() THEN NEW.created_at := now(); END IF;
  RETURN NEW;
END $$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['posts','comments','direct_messages','group_chat_messages'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_stamp_created_at ON %I', t);
    EXECUTE format('CREATE TRIGGER trg_stamp_created_at BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION stamp_created_at()', t);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION guard_post_update() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF is_trusted_writer() THEN RETURN NEW; END IF;
  IF NEW.author_id       IS DISTINCT FROM OLD.author_id
  OR NEW.parish_id       IS DISTINCT FROM OLD.parish_id
  OR NEW.group_id        IS DISTINCT FROM OLD.group_id
  OR NEW.org_id          IS DISTINCT FROM OLD.org_id
  OR NEW.is_announcement IS DISTINCT FROM OLD.is_announcement
  OR NEW.like_count      IS DISTINCT FROM OLD.like_count
  OR NEW.comment_count   IS DISTINCT FROM OLD.comment_count
  OR NEW.featured_at     IS DISTINCT FROM OLD.featured_at
  OR NEW.featured_by     IS DISTINCT FROM OLD.featured_by
  OR NEW.prompt_kind     IS DISTINCT FROM OLD.prompt_kind
  OR NEW.created_at      IS DISTINCT FROM OLD.created_at
  OR (OLD.is_removed AND NOT NEW.is_removed)
  OR (NEW.content IS DISTINCT FROM OLD.content AND am_i_suspended())
  THEN
    RAISE EXCEPTION 'Not allowed to change this field' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION guard_comment_update() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF is_trusted_writer() THEN RETURN NEW; END IF;
  IF NEW.post_id    IS DISTINCT FROM OLD.post_id
  OR NEW.author_id  IS DISTINCT FROM OLD.author_id
  OR NEW.created_at IS DISTINCT FROM OLD.created_at
  OR (OLD.is_removed AND NOT NEW.is_removed)
  OR (NEW.content IS DISTINCT FROM OLD.content AND am_i_suspended()) THEN
    RAISE EXCEPTION 'Not allowed to change this field' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

-- A sent chat message can only be removed, and stays removed
CREATE OR REPLACE FUNCTION guard_group_chat_update() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF is_trusted_writer() THEN RETURN NEW; END IF;
  IF (to_jsonb(NEW) - 'is_deleted') IS DISTINCT FROM (to_jsonb(OLD) - 'is_deleted')
  OR (OLD.is_deleted AND NOT NEW.is_deleted) THEN
    RAISE EXCEPTION 'Messages can only be removed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_group_chat_update ON group_chat_messages;
CREATE TRIGGER trg_guard_group_chat_update BEFORE UPDATE ON group_chat_messages
  FOR EACH ROW EXECUTE FUNCTION guard_group_chat_update();

-- ── 4. Private messages: only people you share a community with (the same
-- people the app offers), someone you already have a conversation with, the
-- admins of an organization you write to, or someone who wrote to your parish
CREATE OR REPLACE FUNCTION can_message(p_to uuid, p_org_id uuid DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  mine AS (
    SELECT parish_id FROM profiles, me WHERE id = me.uid AND parish_id IS NOT NULL
    UNION SELECT parish_id FROM parish_follows, me WHERE user_id = me.uid
  )
  SELECT is_platform_admin()
    OR EXISTS (SELECT 1 FROM profiles WHERE id = p_to AND parish_id IN (SELECT parish_id FROM mine))
    OR EXISTS (SELECT 1 FROM parish_follows WHERE user_id = p_to AND parish_id IN (SELECT parish_id FROM mine))
    OR EXISTS (SELECT 1 FROM group_members x JOIN group_members y USING (group_id), me WHERE x.user_id = me.uid AND y.user_id = p_to)
    OR EXISTS (SELECT 1 FROM organization_members x JOIN organization_members y USING (org_id), me WHERE x.user_id = me.uid AND y.user_id = p_to)
    OR EXISTS (SELECT 1 FROM direct_messages d, me WHERE (d.sender_id = p_to AND d.recipient_id = me.uid) OR (d.sender_id = me.uid AND d.recipient_id = p_to))
    OR (p_org_id IS NOT NULL AND EXISTS (SELECT 1 FROM organization_members WHERE org_id = p_org_id AND user_id = p_to AND role = 'admin'))
    OR EXISTS (SELECT 1 FROM parish_messages m WHERE m.sender_id = p_to AND is_verified_parish_admin(m.parish_id))
$$;
REVOKE EXECUTE ON FUNCTION can_message(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION can_message(uuid, uuid) TO authenticated;
DROP POLICY IF EXISTS "Only message people you share a community with" ON direct_messages;
CREATE POLICY "Only message people you share a community with" ON direct_messages AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (can_message(recipient_id, org_id));

CREATE OR REPLACE FUNCTION limit_direct_messages() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF is_trusted_writer() THEN RETURN NEW; END IF;
  -- One at a time per sender, so a burst of requests can't slip past the count
  PERFORM pg_advisory_xact_lock(hashtextextended('dm:' || NEW.sender_id::text, 0));
  IF (SELECT count(*) FROM direct_messages WHERE sender_id = NEW.sender_id AND created_at > now() - interval '1 minute') >= 30
  OR (SELECT count(*) FROM direct_messages WHERE sender_id = NEW.sender_id AND created_at > now() - interval '1 day') >= 500 THEN
    RAISE EXCEPTION 'You''re sending messages very quickly. Please wait a little and try again.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_limit_direct_messages ON direct_messages;
CREATE TRIGGER trg_limit_direct_messages BEFORE INSERT ON direct_messages
  FOR EACH ROW EXECUTE FUNCTION limit_direct_messages();
CREATE INDEX IF NOT EXISTS direct_messages_sender_created_idx ON direct_messages (sender_id, created_at DESC);

-- ── 5. Parish profile: no blank names; the website is what verification
-- checks against, so it can't be changed by someone not yet verified ──
CREATE OR REPLACE FUNCTION guard_parish_update() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.name IS DISTINCT FROM OLD.name AND coalesce(NEW.name, '') !~ '\S' THEN
    RAISE EXCEPTION 'The parish needs a name.' USING ERRCODE = 'P0001';
  END IF;
  IF is_trusted_writer() THEN RETURN NEW; END IF;
  IF NEW.is_official                    IS DISTINCT FROM OLD.is_official
  OR NEW.is_b2b_subscriber              IS DISTINCT FROM OLD.is_b2b_subscriber
  OR NEW.subscription_status            IS DISTINCT FROM OLD.subscription_status
  OR NEW.trial_ends_at                  IS DISTINCT FROM OLD.trial_ends_at
  OR NEW.premium_sponsored              IS DISTINCT FROM OLD.premium_sponsored
  OR NEW.sponsorship_code               IS DISTINCT FROM OLD.sponsorship_code
  OR NEW.sponsorship_code_generated_at  IS DISTINCT FROM OLD.sponsorship_code_generated_at
  OR NEW.data_source                    IS DISTINCT FROM OLD.data_source
  OR NEW.irs_ein                        IS DISTINCT FROM OLD.irs_ein
  OR NEW.data_quality                   IS DISTINCT FROM OLD.data_quality
  OR NEW.parent_parish_id               IS DISTINCT FROM OLD.parent_parish_id
  THEN
    RAISE EXCEPTION 'Not allowed to change billing or verification fields' USING ERRCODE = '42501';
  END IF;
  -- Kept as it was rather than refused, so the rest of their changes save
  IF NOT is_verified_parish_admin(NEW.id) THEN NEW.website := OLD.website; END IF;
  RETURN NEW;
END $$;

-- ── 6. Group admins can run their group ──
DROP POLICY IF EXISTS "Group creators can update groups" ON groups;
DROP POLICY IF EXISTS "Group admins can update groups" ON groups;
CREATE POLICY "Group admins can update groups" ON groups FOR UPDATE TO authenticated
  USING (auth.uid() = creator_id OR is_group_admin(id));

ALTER TABLE moderation_log ALTER COLUMN parish_id DROP NOT NULL;
ALTER TABLE moderation_log ADD COLUMN IF NOT EXISTS group_id uuid REFERENCES groups(id) ON DELETE CASCADE;
ALTER TABLE moderation_log DROP CONSTRAINT IF EXISTS moderation_log_action_check;
ALTER TABLE moderation_log ADD CONSTRAINT moderation_log_action_check CHECK (action IN (
  'hide_post','restore_post','hide_comment','restore_comment','dismiss_flags','add_moderator','remove_moderator',
  'remove_chat','add_staff','remove_staff'));

-- Admins act on anyone; group moderators on anyone but the group's admins
CREATE OR REPLACE FUNCTION can_moderate_in_group(p_group_id uuid, p_author uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT p_group_id IS NOT NULL AND (is_platform_admin() OR is_group_admin(p_group_id) OR (
    EXISTS (SELECT 1 FROM group_members WHERE group_id = p_group_id AND user_id = auth.uid() AND role = 'moderator')
    AND NOT EXISTS (SELECT 1 FROM group_members WHERE group_id = p_group_id AND user_id = p_author AND role = 'admin')))
$$;
REVOKE EXECUTE ON FUNCTION can_moderate_in_group(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION can_moderate_in_group(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION moderate_post(p_post_id uuid, p_action text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p posts%ROWTYPE;
BEGIN
  IF p_action NOT IN ('hide', 'restore') THEN RAISE EXCEPTION 'Unknown action' USING ERRCODE = '22023'; END IF;
  SELECT * INTO p FROM posts WHERE id = p_post_id AND deleted_at IS NULL;
  IF NOT FOUND OR p.org_id IS NOT NULL OR (p.parish_id IS NULL AND p.group_id IS NULL) THEN
    RAISE EXCEPTION 'Post not found' USING ERRCODE = 'P0002';
  END IF;
  IF p.group_id IS NOT NULL THEN
    IF NOT can_moderate_in_group(p.group_id, p.author_id) THEN
      RAISE EXCEPTION 'Not allowed to moderate this post' USING ERRCODE = '42501';
    END IF;
  ELSIF NOT can_moderate_parish(p.parish_id) OR NOT moderator_may_act_on(p) THEN
    RAISE EXCEPTION 'Not allowed to moderate this post' USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('infold.trusted_write', 'on', true);
  UPDATE posts SET is_removed = (p_action = 'hide') WHERE id = p_post_id;
  PERFORM set_config('infold.trusted_write', 'off', true);

  IF p_action = 'hide' THEN
    UPDATE post_flags SET is_resolved = true, resolved_by = auth.uid(), resolved_at = now()
     WHERE post_id = p_post_id AND is_resolved IS NOT TRUE;
  END IF;
  INSERT INTO moderation_log (parish_id, group_id, actor_id, action, post_id, target_user)
  VALUES (CASE WHEN p.group_id IS NULL THEN p.parish_id END, p.group_id, auth.uid(), p_action || '_post', p_post_id, p.author_id);
END $$;

CREATE OR REPLACE FUNCTION moderate_comment(p_comment_id uuid, p_action text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c comments%ROWTYPE; p posts%ROWTYPE;
BEGIN
  IF p_action NOT IN ('hide', 'restore') THEN RAISE EXCEPTION 'Unknown action' USING ERRCODE = '22023'; END IF;
  SELECT * INTO c FROM comments WHERE id = p_comment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comment not found' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO p FROM posts WHERE id = c.post_id;
  IF p.org_id IS NOT NULL OR (p.parish_id IS NULL AND p.group_id IS NULL) THEN
    RAISE EXCEPTION 'Comment not found' USING ERRCODE = 'P0002';
  END IF;
  IF p.group_id IS NOT NULL THEN
    IF NOT can_moderate_in_group(p.group_id, c.author_id) THEN
      RAISE EXCEPTION 'Not allowed to moderate this comment' USING ERRCODE = '42501';
    END IF;
  -- Moderators can't remove comments by the parish's admins
  ELSIF NOT can_moderate_parish(p.parish_id)
     OR (NOT is_platform_admin() AND NOT is_verified_parish_admin(p.parish_id)
         AND EXISTS (SELECT 1 FROM parish_admins pa WHERE pa.parish_id = p.parish_id
                      AND pa.user_id = c.author_id AND pa.role <> 'pending')) THEN
    RAISE EXCEPTION 'Not allowed to moderate this comment' USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('infold.trusted_write', 'on', true);
  UPDATE comments SET is_removed = (p_action = 'hide') WHERE id = p_comment_id;
  PERFORM set_config('infold.trusted_write', 'off', true);

  INSERT INTO moderation_log (parish_id, group_id, actor_id, action, post_id, comment_id, target_user)
  VALUES (CASE WHEN p.group_id IS NULL THEN p.parish_id END, p.group_id, auth.uid(), p_action || '_comment', p.id, p_comment_id, c.author_id);
END $$;

CREATE OR REPLACE FUNCTION remove_group_message(p_message_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE m group_chat_messages%ROWTYPE;
BEGIN
  SELECT * INTO m FROM group_chat_messages WHERE id = p_message_id;
  IF NOT FOUND OR NOT (m.user_id = auth.uid() OR can_moderate_in_group(m.group_id, m.user_id)) THEN
    RAISE EXCEPTION 'Not allowed to remove this message' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('infold.trusted_write', 'on', true);
  UPDATE group_chat_messages SET is_deleted = true WHERE id = p_message_id;
  PERFORM set_config('infold.trusted_write', 'off', true);
  IF m.user_id <> auth.uid() THEN
    INSERT INTO moderation_log (group_id, actor_id, action, target_user) VALUES (m.group_id, auth.uid(), 'remove_chat', m.user_id);
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION remove_group_message(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION remove_group_message(uuid) TO authenticated;

-- ── 7. Parish admins manage their own staff ──
CREATE OR REPLACE FUNCTION parish_team(p_parish_id uuid)
RETURNS TABLE (user_id uuid, full_name text, avatar_url text, role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT a.user_id, p.full_name, p.avatar_url, a.role::text
    FROM parish_admins a JOIN profiles p ON p.id = a.user_id AND p.deleted_at IS NULL
   WHERE a.parish_id = p_parish_id AND a.role <> 'pending'
     AND (is_platform_admin() OR is_verified_parish_admin(p_parish_id))
   ORDER BY a.role, p.full_name
$$;
CREATE OR REPLACE FUNCTION set_parish_staff(p_parish_id uuid, p_user_id uuid, p_on boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n int; parish_name text;
BEGIN
  IF NOT (is_platform_admin() OR EXISTS (SELECT 1 FROM parish_admins
            WHERE parish_id = p_parish_id AND user_id = auth.uid() AND role = 'admin')) THEN
    RAISE EXCEPTION 'Only the parish admin can change the staff' USING ERRCODE = '42501';
  END IF;
  IF p_on THEN
    IF NOT EXISTS (SELECT 1 FROM profiles p WHERE p.id = p_user_id AND p.deleted_at IS NULL AND p.suspended_at IS NULL
         AND (p.parish_id = p_parish_id OR EXISTS (SELECT 1 FROM parish_follows WHERE parish_id = p_parish_id AND user_id = p_user_id)))
       OR is_banned_from_parish(p_parish_id, p_user_id) THEN
      RAISE EXCEPTION 'Staff must be members of the parish' USING ERRCODE = 'P0001';
    END IF;
    -- Only someone with no role yet: a pending application is the inFold team's to decide
    INSERT INTO parish_admins (parish_id, user_id, role) VALUES (p_parish_id, p_user_id, 'staff')
    ON CONFLICT (parish_id, user_id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n = 0 THEN RAISE EXCEPTION 'This person already has a role in the parish' USING ERRCODE = 'P0001'; END IF;
    SELECT name INTO parish_name FROM parishes WHERE id = p_parish_id;
    INSERT INTO notifications (user_id, type, reference_id, message, actor_id, is_read)
    VALUES (p_user_id, 'pastor_verified', p_parish_id,
            left('You can now help manage ' || coalesce(parish_name, 'your parish') || ' on inFold.', 300), auth.uid(), false);
  ELSE
    DELETE FROM parish_admins WHERE parish_id = p_parish_id AND user_id = p_user_id AND role = 'staff';
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n = 0 THEN RAISE EXCEPTION 'This person isn''t on the staff' USING ERRCODE = 'P0001'; END IF;
  END IF;
  INSERT INTO moderation_log (parish_id, actor_id, action, target_user)
  VALUES (p_parish_id, auth.uid(), CASE WHEN p_on THEN 'add_staff' ELSE 'remove_staff' END, p_user_id);
END $$;
REVOKE EXECUTE ON FUNCTION parish_team(uuid), set_parish_staff(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION parish_team(uuid), set_parish_staff(uuid, uuid, boolean) TO authenticated;

-- ── 8. Alerts people were missing ──
CREATE OR REPLACE FUNCTION push_counts_toward_cap(p_type text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT p_type IN ('parish_post', 'org_announcement', 'group_post', 'group_leader_post', 'community_highlight')
$$;

CREATE OR REPLACE FUNCTION apply_notification_preferences() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE col text; prefs jsonb;
BEGIN
  col := CASE NEW.type::text
    WHEN 'like'                      THEN 'likes'
    WHEN 'comment'                   THEN 'comments'
    WHEN 'comment_reply'             THEN 'comments'
    WHEN 'group_invite'              THEN 'group_invites'
    WHEN 'group_request'             THEN 'group_requests'
    WHEN 'group_request_response'    THEN 'group_requests'
    WHEN 'parish_post'               THEN 'parish_posts'
    WHEN 'org_announcement'          THEN 'parish_posts'
    WHEN 'prayer_response'           THEN 'prayer_responses'
    WHEN 'confession_reminder'       THEN 'confession_reminder'
    WHEN 'direct_message'            THEN 'direct_messages'
    WHEN 'event_reminder'            THEN 'event_reminders'
    WHEN 'event_update'              THEN 'event_reminders'
    WHEN 'new_event'                 THEN 'event_reminders'
    WHEN 'post_flagged'              THEN 'post_flagged'
    WHEN 'parish_post_flagged'       THEN 'post_flagged'
    WHEN 'new_parish_member'         THEN 'new_parish_member'
    WHEN 'parish_message'            THEN 'parish_message'
    WHEN 'group_post'                THEN 'group_posts'
    WHEN 'group_leader_post'         THEN 'group_posts'
    WHEN 'group_message'             THEN 'group_posts'
    WHEN 'new_group_member'          THEN 'new_group_member'
    WHEN 'chapter_request'           THEN 'chapter_requests'
    WHEN 'chapter_request_resolved'  THEN 'chapter_requests'
    WHEN 'new_org_member'            THEN 'new_org_member'
    WHEN 'morning_offering_reminder' THEN 'morning_offering_reminder'
    WHEN 'daily_readings_reminder'   THEN 'daily_readings_reminder'
    WHEN 'community_highlight'       THEN 'community_posts'
    ELSE NULL
  END;
  IF col IS NULL THEN RETURN NEW; END IF;
  SELECT to_jsonb(np) INTO prefs FROM notification_preferences np WHERE np.user_id = NEW.user_id;
  IF prefs IS NOT NULL AND (prefs ->> col) = 'false' THEN RETURN NULL; END IF;
  RETURN NEW;
END $$;

-- Group chat: one alert per group until it's read, so a busy chat buzzes once
CREATE OR REPLACE FUNCTION notify_group_message() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE who text; place text;
BEGIN
  SELECT full_name INTO who FROM profiles WHERE id = NEW.user_id;
  SELECT name INTO place FROM groups WHERE id = NEW.group_id;
  INSERT INTO notifications (user_id, type, reference_id, message, actor_id, is_read)
  SELECT m.user_id, 'group_message', NEW.group_id,
         left(coalesce(who, 'Someone') || ' in ' || coalesce(place, 'your group') || ': ' || NEW.content, 300), NEW.user_id, false
  FROM group_members m
  WHERE m.group_id = NEW.group_id AND m.user_id <> NEW.user_id
    AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = m.user_id AND n.type = 'group_message'
                      AND n.reference_id = NEW.group_id AND NOT n.is_read);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_notify_group_message ON group_chat_messages;
CREATE TRIGGER trg_notify_group_message AFTER INSERT ON group_chat_messages
  FOR EACH ROW EXECUTE FUNCTION notify_group_message();

-- A group admin's post reaches the members (the app already tells the admins)
CREATE OR REPLACE FUNCTION notify_group_leader_post() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE who text; place text;
BEGIN
  IF NEW.deleted_at IS NOT NULL OR NOT EXISTS (
       SELECT 1 FROM group_members WHERE group_id = NEW.group_id AND user_id = NEW.author_id AND role = 'admin') THEN
    RETURN NULL;
  END IF;
  SELECT full_name INTO who FROM profiles WHERE id = NEW.author_id;
  SELECT name INTO place FROM groups WHERE id = NEW.group_id;
  INSERT INTO notifications (user_id, type, reference_id, message, actor_id, is_read)
  SELECT m.user_id, 'group_leader_post', NEW.id,
         left(coalesce(who, 'An admin') || ' posted in ' || coalesce(place, 'your group') || ': '
              || coalesce(nullif(btrim(split_part(NEW.content, E'\n', 1)), ''), 'a photo'), 300), NEW.author_id, false
  FROM group_members m
  WHERE m.group_id = NEW.group_id AND m.user_id <> NEW.author_id AND m.role <> 'admin';
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_notify_group_leader_post ON posts;
CREATE TRIGGER trg_notify_group_leader_post AFTER INSERT ON posts
  FOR EACH ROW WHEN (NEW.group_id IS NOT NULL) EXECUTE FUNCTION notify_group_leader_post();

-- A new comment reaches the people already in the conversation: one unread
-- alert per post. The app tells the post's author itself.
CREATE OR REPLACE FUNCTION notify_comment_reply() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p posts%ROWTYPE; who text;
BEGIN
  SELECT * INTO p FROM posts WHERE id = NEW.post_id;
  IF NOT FOUND OR p.deleted_at IS NOT NULL OR coalesce(p.is_removed, false) THEN RETURN NULL; END IF;
  SELECT full_name INTO who FROM profiles WHERE id = NEW.author_id;
  INSERT INTO notifications (user_id, type, reference_id, message, actor_id, is_read)
  SELECT DISTINCT c.author_id, 'comment_reply'::notification_type, NEW.post_id,
         left(coalesce(who, 'Someone') || ' also commented: ' || NEW.content, 300), NEW.author_id, false
  FROM comments c
  WHERE c.post_id = NEW.post_id AND NOT c.is_removed
    AND c.author_id <> NEW.author_id AND c.author_id <> p.author_id
    -- Still able to see the post
    AND (p.group_id IS NULL OR EXISTS (SELECT 1 FROM group_members g WHERE g.group_id = p.group_id AND g.user_id = c.author_id))
    AND (p.org_id IS NULL OR EXISTS (SELECT 1 FROM organization_members o WHERE o.org_id = p.org_id AND o.user_id = c.author_id))
    AND NOT is_banned_from_parish(p.parish_id, c.author_id)
    AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = c.author_id AND n.type = 'comment_reply'
                      AND n.reference_id = NEW.post_id AND NOT n.is_read);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_notify_comment_reply ON comments;
CREATE TRIGGER trg_notify_comment_reply AFTER INSERT ON comments
  FOR EACH ROW EXECUTE FUNCTION notify_comment_reply();

-- Events: tell everyone who said Going or Maybe about a change or cancellation
CREATE OR REPLACE FUNCTION notify_event_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e events%ROWTYPE; cancelled boolean := TG_OP = 'DELETE';
BEGIN
  IF cancelled THEN e := OLD; ELSE e := NEW; END IF;
  IF coalesce(OLD.end_time, OLD.start_time) < now() THEN RETURN OLD; END IF; -- it's over
  IF NOT cancelled THEN
    IF NEW.start_time IS NOT DISTINCT FROM OLD.start_time AND NEW.end_time IS NOT DISTINCT FROM OLD.end_time
       AND btrim(coalesce(NEW.location, '')) = btrim(coalesce(OLD.location, '')) THEN
      RETURN NEW;
    END IF;
    -- Only the latest change matters, and a new date needs a new reminder
    DELETE FROM notifications WHERE reference_id = NEW.id AND type = 'event_update';
    IF NEW.start_time IS DISTINCT FROM OLD.start_time THEN
      DELETE FROM notifications WHERE reference_id = NEW.id AND type = 'event_reminder';
    END IF;
  END IF;
  INSERT INTO notifications (user_id, type, reference_id, message, actor_id, is_read)
  SELECT r.user_id, 'event_update', CASE WHEN cancelled THEN NULL ELSE e.id END,
         left(CASE WHEN cancelled THEN 'Cancelled: ' ELSE 'Changed: ' END || e.title || ' · ' ||
              to_char(e.start_time AT TIME ZONE safe_timezone(coalesce(np.timezone, 'America/New_York')), 'Dy, Mon FMDD at FMHH12:MI AM')
              || CASE WHEN cancelled THEN '' ELSE coalesce(' · ' || nullif(btrim(e.location), ''), '') END, 300),
         auth.uid(), false
  FROM event_rsvps r
  JOIN profiles p ON p.id = r.user_id AND p.deleted_at IS NULL
  LEFT JOIN notification_preferences np ON np.user_id = r.user_id
  WHERE r.event_id = e.id AND r.response IN ('yes', 'maybe') AND r.user_id IS DISTINCT FROM auth.uid();
  IF cancelled THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_notify_event_update ON events;
CREATE TRIGGER trg_notify_event_update AFTER UPDATE OF start_time, end_time, location ON events
  FOR EACH ROW EXECUTE FUNCTION notify_event_change();
-- Before the delete, while the RSVPs are still there
DROP TRIGGER IF EXISTS trg_notify_event_cancel ON events;
CREATE TRIGGER trg_notify_event_cancel BEFORE DELETE ON events
  FOR EACH ROW EXECUTE FUNCTION notify_event_change();

-- Alerts about something that's gone are cleared with it
CREATE OR REPLACE FUNCTION drop_event_notifications() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  DELETE FROM notifications WHERE reference_id = OLD.id AND type IN ('new_event', 'event_reminder', 'event_update');
  RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION drop_group_notifications() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  DELETE FROM notifications WHERE reference_id = OLD.id
    AND type IN ('group_invite', 'group_request', 'group_request_response', 'new_group_member', 'group_message');
  RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION drop_post_notifications() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'DELETE' OR (NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL) THEN
    DELETE FROM notifications WHERE reference_id = OLD.id
      AND type IN ('like', 'comment', 'comment_reply', 'parish_post', 'group_post', 'group_leader_post');
  END IF;
  RETURN NULL;
END $$;

-- ── 9. Deleted accounts leave RSVP lists, and don't take a shared group with them ──
CREATE OR REPLACE FUNCTION release_parish_ties_of_deleted() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
    DELETE FROM parish_follows WHERE user_id = NEW.id;
    DELETE FROM parish_admins WHERE user_id = NEW.id;
    DELETE FROM event_rsvps WHERE user_id = NEW.id;
    UPDATE groups g SET creator_id = a.user_id
      FROM (SELECT DISTINCT ON (m.group_id) m.group_id, m.user_id
              FROM group_members m JOIN profiles p ON p.id = m.user_id AND p.deleted_at IS NULL
             WHERE m.role = 'admin' AND m.user_id <> NEW.id ORDER BY m.group_id, m.joined_at) a
     WHERE g.id = a.group_id AND g.creator_id = NEW.id;
  END IF;
  RETURN NULL;
END $$;

-- ── 10. Server-only helpers: nobody outside needs a member's time zone ──
REVOKE EXECUTE ON FUNCTION user_push_timezone(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION push_deliver_after(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION user_push_timezone(uuid), push_deliver_after(uuid, timestamptz) TO service_role;
