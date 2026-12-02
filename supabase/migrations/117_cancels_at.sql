-- 117: when a parish / org plan is cancelled in Stripe's billing page it
-- stays active until the end of the period (cancel at period end). Store
-- that date so Billing can say "Cancelled · ends <date>" instead of looking
-- unchanged (which read as "cancelling doesn't work").
ALTER TABLE parish_subscriptions ADD COLUMN IF NOT EXISTS cancels_at timestamptz;
ALTER TABLE org_subscriptions    ADD COLUMN IF NOT EXISTS cancels_at timestamptz;

-- 117b: a parish welcome message, set by the parish team, shown to
-- newcomers as a dismissable card at the top of their feed
ALTER TABLE parishes ADD COLUMN IF NOT EXISTS welcome_message text
  CHECK (welcome_message IS NULL OR char_length(welcome_message) <= 1000);
