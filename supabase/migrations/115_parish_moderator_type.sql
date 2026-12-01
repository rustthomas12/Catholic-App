-- 115: notification type sent when someone is made a parish moderator.
-- Its own migration: a new enum value can't be used in the transaction that adds it.
ALTER TYPE notification_type ADD VALUE IF NOT EXISTS 'parish_moderator';
