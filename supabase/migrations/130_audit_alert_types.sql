-- New alert types used by 131 (Postgres can't add and use one in the same step)
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'group_message';
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'group_leader_post';
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'event_update';
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'comment_reply';
