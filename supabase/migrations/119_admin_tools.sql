-- 119: Platform admin tools (Admin → QA checklist, Customers, Health)
--   1. QA runs: a verification round of the feature checklist (items live
--      in src/lib/qaChecklist.js; results are keyed by the item's id)
--   2. CRM: accounts (customers and leads), activity log, follow-ups
--   3. Admin-only overview RPCs (customers, demand, contacts, health)
-- Everything here is platform-admin only.

-- ── 1. QA checklist ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS admin_qa_runs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  platform    text NOT NULL DEFAULT 'web' CHECK (platform IN ('web','ios','android')),
  app_version text CHECK (app_version IS NULL OR char_length(app_version) <= 40),
  started_by  uuid REFERENCES profiles(id) ON DELETE SET NULL,
  started_at  timestamptz NOT NULL DEFAULT now(),
  closed_at   timestamptz
);

CREATE TABLE IF NOT EXISTS admin_qa_results (
  run_id     uuid NOT NULL REFERENCES admin_qa_runs(id) ON DELETE CASCADE,
  item_id    text NOT NULL CHECK (char_length(item_id) <= 80),
  status     text NOT NULL CHECK (status IN ('pass','fail','skip')),
  note       text CHECK (note IS NULL OR char_length(note) <= 2000),
  checked_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (run_id, item_id)
);

-- ── 2. CRM ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS crm_accounts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind           text NOT NULL CHECK (kind IN ('parish','org','diocese','lead')),
  parish_id      uuid UNIQUE REFERENCES parishes(id) ON DELETE CASCADE,
  org_id         uuid UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  diocese_id     uuid UNIQUE REFERENCES dioceses(id) ON DELETE CASCADE,
  name           text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  stage          text NOT NULL DEFAULT 'lead'
                 CHECK (stage IN ('lead','contacted','demo','trial','customer','at_risk','churned','not_a_fit')),
  contact_name   text CHECK (contact_name IS NULL OR char_length(contact_name) <= 200),
  contact_email  text CHECK (contact_email IS NULL OR char_length(contact_email) <= 320),
  contact_phone  text CHECK (contact_phone IS NULL OR char_length(contact_phone) <= 40),
  next_follow_up date,
  tags           text[] NOT NULL DEFAULT '{}',
  created_by     uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (kind = 'parish'  AND parish_id  IS NOT NULL) OR
    (kind = 'org'     AND org_id     IS NOT NULL) OR
    (kind = 'diocese' AND diocese_id IS NOT NULL) OR
    (kind = 'lead')
  )
);
CREATE INDEX IF NOT EXISTS crm_accounts_follow_up ON crm_accounts (next_follow_up) WHERE next_follow_up IS NOT NULL;

CREATE TABLE IF NOT EXISTS crm_activities (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  uuid NOT NULL REFERENCES crm_accounts(id) ON DELETE CASCADE,
  kind        text NOT NULL DEFAULT 'note' CHECK (kind IN ('note','call','email','meeting','task','stage')),
  body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  due_on      date,          -- tasks only
  done_at     timestamptz,   -- tasks only
  created_by  uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_activities_account ON crm_activities (account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS crm_activities_open_tasks ON crm_activities (due_on) WHERE kind = 'task' AND done_at IS NULL;

CREATE OR REPLACE FUNCTION crm_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS crm_accounts_touch ON crm_accounts;
CREATE TRIGGER crm_accounts_touch BEFORE UPDATE ON crm_accounts
  FOR EACH ROW EXECUTE FUNCTION crm_touch_updated_at();

-- RLS: platform admins only, on every table above
ALTER TABLE admin_qa_runs    ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_qa_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_accounts     ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_activities   ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_qa_runs_all ON admin_qa_runs;
CREATE POLICY admin_qa_runs_all ON admin_qa_runs FOR ALL TO authenticated
  USING (is_platform_admin()) WITH CHECK (is_platform_admin());
DROP POLICY IF EXISTS admin_qa_results_all ON admin_qa_results;
CREATE POLICY admin_qa_results_all ON admin_qa_results FOR ALL TO authenticated
  USING (is_platform_admin()) WITH CHECK (is_platform_admin());
DROP POLICY IF EXISTS crm_accounts_all ON crm_accounts;
CREATE POLICY crm_accounts_all ON crm_accounts FOR ALL TO authenticated
  USING (is_platform_admin()) WITH CHECK (is_platform_admin());
DROP POLICY IF EXISTS crm_activities_all ON crm_activities;
CREATE POLICY crm_activities_all ON crm_activities FOR ALL TO authenticated
  USING (is_platform_admin()) WITH CHECK (is_platform_admin());

-- ── 3. Admin RPCs ────────────────────────────────────────────

-- Every paying/trialing/cancelled customer, plus anything already in the CRM.
-- Prices mirror the plan tables in ParishAdminPage / OrgAdminPage / DioceseAdminPage.
CREATE OR REPLACE FUNCTION admin_customers()
RETURNS TABLE (
  kind text, entity_id uuid, name text, city text, state text,
  plan text, status text, trial_ends_at timestamptz, current_period_end timestamptz,
  cancels_at timestamptz, has_payment_method boolean, mrr_cents int,
  team_count int, audience_count int, posts_30d int, last_post_at timestamptz,
  crm_id uuid, stage text, next_follow_up date, tags text[], open_tasks int,
  stripe_customer_id text
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Platform admins only' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  WITH ps AS (
    SELECT p.id, p.name, p.city, p.state, s.tier_key, s.status, s.trial_ends_at, s.current_period_end,
           s.cancels_at, s.has_payment_method, s.stripe_customer_id
      FROM parishes p JOIN parish_subscriptions s ON s.parish_id = p.id
  ), parish_rows AS (
    SELECT 'parish'::text AS kind, p.id AS entity_id, p.name, p.city, p.state,
           ps.tier_key AS plan, ps.status, ps.trial_ends_at, ps.current_period_end, ps.cancels_at,
           ps.has_payment_method,
           CASE WHEN ps.status = 'active' THEN
             CASE ps.tier_key WHEN 'small' THEN 5900 WHEN 'medium' THEN 11900 WHEN 'large' THEN 22900 WHEN 'cathedral' THEN 38900 ELSE 0 END
           ELSE 0 END AS mrr_cents,
           (SELECT count(*) FROM parish_admins a WHERE a.parish_id = p.id)::int AS team_count,
           (SELECT count(*) FROM parish_follows f WHERE f.parish_id = p.id)::int AS audience_count,
           (SELECT count(*) FROM posts x WHERE x.parish_id = p.id AND x.created_at > now() - interval '30 days')::int AS posts_30d,
           (SELECT max(x.created_at) FROM posts x WHERE x.parish_id = p.id) AS last_post_at,
           ps.stripe_customer_id
      FROM parishes p
      LEFT JOIN ps ON ps.id = p.id
     WHERE ps.id IS NOT NULL
        OR EXISTS (SELECT 1 FROM parish_admins a WHERE a.parish_id = p.id)
        OR EXISTS (SELECT 1 FROM crm_accounts c WHERE c.parish_id = p.id)
  ), org_rows AS (
    SELECT 'org'::text, o.id, o.name, o.city, o.state,
           s.tier, s.status, s.trial_ends_at, s.current_period_end, s.cancels_at, s.has_payment_method,
           CASE WHEN s.status = 'active' THEN
             CASE s.tier WHEN 'starter' THEN 5000 WHEN 'growth' THEN 10000 WHEN 'established' THEN 30000 WHEN 'large' THEN 50000
                         WHEN 'national_starter' THEN 29900 WHEN 'national_growth' THEN 59900 WHEN 'national_established' THEN 99900 ELSE 0 END
           ELSE 0 END,
           (SELECT count(*) FROM organization_members m WHERE m.org_id = o.id AND m.role IN ('admin','owner'))::int,
           (SELECT count(*) FROM organization_members m WHERE m.org_id = o.id)::int,
           0, NULL::timestamptz,
           s.stripe_customer_id
      FROM organizations o
      LEFT JOIN org_subscriptions s ON s.org_id = o.id
     WHERE s.id IS NOT NULL OR EXISTS (SELECT 1 FROM crm_accounts c WHERE c.org_id = o.id)
  ), diocese_rows AS (
    SELECT 'diocese'::text, d.id, d.name, NULL::text, NULL::text,
           CASE WHEN s.quantity IS NOT NULL THEN s.quantity || ' parishes' END,
           s.status, NULL::timestamptz, s.current_period_end, NULL::timestamptz, NULL::boolean,
           CASE WHEN s.status = 'active' THEN 4900 * coalesce(s.quantity, 0) ELSE 0 END,
           (SELECT count(*) FROM diocese_admins a WHERE a.diocese_id = d.id)::int,
           (SELECT count(*) FROM diocese_parishes dp WHERE dp.diocese_id = d.id)::int,
           0, NULL::timestamptz,
           s.stripe_customer_id
      FROM dioceses d
      LEFT JOIN diocese_subscriptions s ON s.diocese_id = d.id
  ), all_rows AS (
    SELECT * FROM parish_rows UNION ALL SELECT * FROM org_rows UNION ALL SELECT * FROM diocese_rows
  )
  SELECT r.kind, r.entity_id, r.name, r.city, r.state, r.plan, r.status, r.trial_ends_at, r.current_period_end,
         r.cancels_at, r.has_payment_method, r.mrr_cents, r.team_count, r.audience_count, r.posts_30d, r.last_post_at,
         c.id, c.stage, c.next_follow_up, coalesce(c.tags, '{}'),
         (SELECT count(*) FROM crm_activities t WHERE t.account_id = c.id AND t.kind = 'task' AND t.done_at IS NULL)::int,
         r.stripe_customer_id
    FROM all_rows r
    LEFT JOIN crm_accounts c ON (r.kind = 'parish' AND c.parish_id = r.entity_id)
                             OR (r.kind = 'org' AND c.org_id = r.entity_id)
                             OR (r.kind = 'diocese' AND c.diocese_id = r.entity_id)
  UNION ALL
  -- Leads not tied to anything on inFold yet
  SELECT 'lead', NULL, c.name, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, 0, 0, 0, NULL,
         c.id, c.stage, c.next_follow_up, c.tags,
         (SELECT count(*) FROM crm_activities t WHERE t.account_id = c.id AND t.kind = 'task' AND t.done_at IS NULL)::int,
         NULL
    FROM crm_accounts c WHERE c.kind = 'lead';
END $$;

-- Who to talk to: the team behind a parish / org / diocese, with sign-in emails
CREATE OR REPLACE FUNCTION admin_account_contacts(p_kind text, p_id uuid)
RETURNS TABLE (user_id uuid, full_name text, email text, role text, last_active_at timestamptz, joined_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Platform admins only' USING ERRCODE = '42501'; END IF;
  IF p_kind = 'parish' THEN
    RETURN QUERY SELECT pr.id, pr.full_name, u.email::text, a.role::text, pr.last_active_at, a.created_at
      FROM parish_admins a JOIN profiles pr ON pr.id = a.user_id JOIN auth.users u ON u.id = a.user_id
     WHERE a.parish_id = p_id ORDER BY a.created_at;
  ELSIF p_kind = 'org' THEN
    RETURN QUERY SELECT pr.id, pr.full_name, u.email::text, m.role::text, pr.last_active_at, m.joined_at
      FROM organization_members m JOIN profiles pr ON pr.id = m.user_id JOIN auth.users u ON u.id = m.user_id
     WHERE m.org_id = p_id AND m.role IN ('admin','owner') ORDER BY m.joined_at;
  ELSIF p_kind = 'diocese' THEN
    RETURN QUERY SELECT pr.id, pr.full_name, u.email::text, 'admin'::text, pr.last_active_at, a.created_at
      FROM diocese_admins a JOIN profiles pr ON pr.id = a.user_id JOIN auth.users u ON u.id = a.user_id
     WHERE a.diocese_id = p_id ORDER BY a.created_at;
  END IF;
END $$;

-- Demand: parishes people asked for, parish applications and contact-form
-- messages, so warm leads can be turned into CRM accounts
CREATE OR REPLACE FUNCTION admin_demand()
RETURNS TABLE (source text, ref_id uuid, parish_id uuid, name text, detail text, contact_name text,
               contact_email text, requests int, latest_at timestamptz, crm_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Platform admins only' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT 'inquiry'::text, NULL::uuid, p.id, p.name, concat_ws(', ', p.city, p.state), NULL::text, NULL::text,
         count(*)::int, max(i.created_at), (SELECT c.id FROM crm_accounts c WHERE c.parish_id = p.id)
    FROM parish_inquiries i JOIN parishes p ON p.id = i.parish_id
   GROUP BY p.id, p.name, p.city, p.state
  UNION ALL
  SELECT 'application', a.id, NULL, a.parish_name,
         concat_ws(' · ', concat_ws(', ', a.city, a.state), a.diocese, a.parishioner_count::text || ' parishioners', a.notes),
         a.contact_name, a.contact_email, 1, a.created_at,
         (SELECT c.id FROM crm_accounts c WHERE c.kind = 'lead' AND lower(c.contact_email) = lower(a.contact_email) LIMIT 1)
    FROM parish_applications a
  UNION ALL
  SELECT 'contact', NULL, NULL, coalesce(s.reason, 'Contact form'), s.message, s.name, s.email, 1, s.created_at,
         (SELECT c.id FROM crm_accounts c WHERE lower(c.contact_email) = lower(s.email) LIMIT 1)
    FROM contact_submissions s
  ORDER BY 9 DESC;
END $$;

-- One-call health snapshot for Admin → Health
CREATE OR REPLACE FUNCTION admin_health()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r jsonb;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Platform admins only' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_build_object(
    'users_total',        (SELECT count(*) FROM profiles WHERE deleted_at IS NULL),
    'signups_7d',         (SELECT count(*) FROM profiles WHERE created_at > now() - interval '7 days'),
    'signups_30d',        (SELECT count(*) FROM profiles WHERE created_at > now() - interval '30 days'),
    'active_1d',          (SELECT count(*) FROM profiles WHERE last_active_at > now() - interval '1 day'),
    'active_7d',          (SELECT count(*) FROM profiles WHERE last_active_at > now() - interval '7 days'),
    'active_30d',         (SELECT count(*) FROM profiles WHERE last_active_at > now() - interval '30 days'),
    'posts_7d',           (SELECT count(*) FROM posts WHERE created_at > now() - interval '7 days'),
    'prayers_7d',         (SELECT count(*) FROM prayer_requests WHERE created_at > now() - interval '7 days'),
    'messages_7d',        (SELECT count(*) FROM direct_messages WHERE created_at > now() - interval '7 days'),
    'errors_24h',         (SELECT count(*) FROM client_errors WHERE created_at > now() - interval '1 day'),
    'errors_7d',          (SELECT count(*) FROM client_errors WHERE created_at > now() - interval '7 days'),
    'integration_failures_7d', (SELECT count(*) FROM integration_logs WHERE created_at > now() - interval '7 days' AND status NOT IN ('success','ok','sent')),
    'open_flags',         (SELECT count(*) FROM post_flags WHERE NOT coalesce(is_resolved, false)),
    'open_reports',       (SELECT count(*) FROM content_reports WHERE NOT coalesce(is_resolved, false)),
    'pending_pastors',    (SELECT count(*) FROM profiles WHERE pending_pastor_parish_id IS NOT NULL),
    'push_devices',       (SELECT count(*) FROM native_push_tokens) + (SELECT count(*) FROM push_subscriptions),
    'trials_ending_7d_no_card', (
        (SELECT count(*) FROM parish_subscriptions WHERE status = 'trialing' AND trial_ends_at < now() + interval '7 days' AND NOT coalesce(has_payment_method, false))
      + (SELECT count(*) FROM org_subscriptions    WHERE status = 'trialing' AND trial_ends_at < now() + interval '7 days' AND NOT coalesce(has_payment_method, false))),
    -- Stripe webhook heartbeat: the newest change it wrote to any subscription
    'last_billing_event', greatest((SELECT max(created_at) FROM billing_events),
                                   (SELECT max(updated_at) FROM parish_subscriptions),
                                   (SELECT max(updated_at) FROM org_subscriptions),
                                   (SELECT max(updated_at) FROM diocese_subscriptions)),
    'health_alerts',      (SELECT coalesce(jsonb_agg(jsonb_build_object('key', key, 'last_sent_at', last_sent_at, 'detail', last_detail) ORDER BY last_sent_at DESC), '[]'::jsonb) FROM health_alerts),
    'signups_by_day',     (SELECT coalesce(jsonb_agg(jsonb_build_object('day', d::date, 'n',
                              (SELECT count(*) FROM profiles WHERE created_at::date = d::date)) ORDER BY d), '[]'::jsonb)
                             FROM generate_series(current_date - 29, current_date, interval '1 day') d),
    'active_by_day',      (SELECT coalesce(jsonb_agg(jsonb_build_object('day', d::date, 'n',
                              (SELECT count(DISTINCT x.author_id) FROM posts x WHERE x.created_at::date = d::date)) ORDER BY d), '[]'::jsonb)
                             FROM generate_series(current_date - 29, current_date, interval '1 day') d)
  ) INTO r;
  RETURN r;
END $$;

REVOKE ALL ON FUNCTION admin_customers() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION admin_account_contacts(text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION admin_demand() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION admin_health() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_customers() TO authenticated;
GRANT EXECUTE ON FUNCTION admin_account_contacts(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION admin_demand() TO authenticated;
GRANT EXECUTE ON FUNCTION admin_health() TO authenticated;
