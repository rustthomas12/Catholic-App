-- 143: Parishes that have inFold free for life (parishes.premium_sponsored).
--
-- Set by the inFold team. Such a parish:
--   - counts as on inFold (already so in parishes_on_infold);
--   - has its dashboard fully unlocked, like a parish its diocese pays for
--     (parish_plan_status reports comp = true, and covered);
--   - gets the Monday checklist alert like any parish with a plan;
--   - is never sent trial or card reminders, and checkout refuses it
--     (api/create-parish-checkout-session).

CREATE OR REPLACE FUNCTION public.parish_plan_status(p_parish_id uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT jsonb_build_object(
    'own_status', (SELECT status FROM parish_subscriptions WHERE parish_id = p_parish_id),
    'diocese_id', d.id,
    'diocese_name', d.name,
    'diocese_status', ds.status,
    'comp', coalesce((SELECT premium_sponsored FROM parishes WHERE id = p_parish_id), false),
    'covered', coalesce(ds.status IN ('active', 'trialing', 'past_due'), false)
               OR coalesce((SELECT premium_sponsored FROM parishes WHERE id = p_parish_id), false)
  )
  FROM (SELECT 1) one
  LEFT JOIN diocese_parishes dp ON dp.parish_id = p_parish_id
  LEFT JOIN dioceses d ON d.id = dp.diocese_id
  LEFT JOIN diocese_subscriptions ds ON ds.diocese_id = dp.diocese_id
  WHERE auth.uid() IS NOT NULL
$function$;

CREATE OR REPLACE FUNCTION public.trials_due_for_reminder()
 RETURNS TABLE(parish_id uuid, parish_name text, trial_ends_at timestamp with time zone, kind text, days_left integer, admin_ids uuid[])
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT s.parish_id, p.name, s.trial_ends_at, k.kind,
         greatest(0, ceil(extract(epoch FROM (s.trial_ends_at - now())) / 86400))::int,
         (SELECT array_agg(a.user_id) FROM parish_admins a
           JOIN profiles pr ON pr.id = a.user_id AND pr.deleted_at IS NULL
          WHERE a.parish_id = s.parish_id AND a.role <> 'pending')
    FROM parish_subscriptions s
    JOIN parishes p ON p.id = s.parish_id
    CROSS JOIN LATERAL (
      SELECT CASE
        WHEN s.trial_ends_at - now() <= interval '5 days'  THEN 'day85'
        WHEN s.trial_ends_at - now() <= interval '15 days' THEN 'day75'
      END AS kind
    ) k
   WHERE s.status = 'trialing'
     AND NOT coalesce(s.has_payment_method, false)
     AND NOT coalesce(p.premium_sponsored, false)
     AND s.trial_ends_at > now()
     AND k.kind IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM trial_reminders_sent t
                      WHERE t.parish_id = s.parish_id AND t.kind = k.kind AND t.trial_ends_at = s.trial_ends_at);
$function$;

CREATE OR REPLACE FUNCTION public.send_parish_weekly()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r record; bits text[]; ev int; msgs int; n int := 0;
BEGIN
  FOR r IN
    SELECT pa.user_id, pa.parish_id, p.name, p.state,
           now() AT TIME ZONE user_push_timezone(pa.user_id) AS local_now
      FROM parish_admins pa
      JOIN parishes p ON p.id = pa.parish_id
      JOIN profiles pr ON pr.id = pa.user_id AND pr.deleted_at IS NULL
     WHERE pa.role <> 'pending'
       AND (coalesce(p.premium_sponsored, false)
            OR EXISTS (SELECT 1 FROM parish_subscriptions s
                     WHERE s.parish_id = pa.parish_id AND s.status IN ('trialing', 'active'))
            OR EXISTS (SELECT 1 FROM diocese_parishes dp
                         JOIN diocese_subscriptions ds ON ds.diocese_id = dp.diocese_id
                        WHERE dp.parish_id = pa.parish_id AND ds.status IN ('active', 'trialing', 'past_due')))
  LOOP
    CONTINUE WHEN extract(isodow FROM r.local_now) <> 1 OR extract(hour FROM r.local_now) <> 8;
    CONTINUE WHEN EXISTS (SELECT 1 FROM notifications x
                           WHERE x.user_id = r.user_id AND x.type = 'parish_weekly'
                             AND x.reference_id = r.parish_id AND x.created_at > now() - interval '6 days');
    bits := parish_week_highlights(r.state, r.local_now::date);
    SELECT count(*) INTO ev FROM events
     WHERE parish_id = r.parish_id AND start_time BETWEEN now() AND now() + interval '8 days';
    IF ev > 0 THEN
      bits := bits || (ev || CASE WHEN ev = 1 THEN ' event' ELSE ' events' END || ' coming up');
    END IF;
    SELECT count(*) INTO msgs FROM parish_messages WHERE parish_id = r.parish_id AND is_read = false;
    IF msgs > 0 THEN
      bits := bits || (msgs || CASE WHEN msgs = 1 THEN ' message' ELSE ' messages' END || ' waiting');
    END IF;
    INSERT INTO notifications (user_id, type, reference_id, message, actor_id, is_read)
    VALUES (r.user_id, 'parish_weekly', r.parish_id,
            left(r.name || ': ' || CASE WHEN cardinality(bits) > 0
                   THEN array_to_string(bits, ' · ') || '. See what to share this week.'
                   ELSE 'your checklist for the week is ready: what to announce, the bulletin and Mass times.' END, 300),
            NULL, false);
    n := n + 1;
  END LOOP;
  DELETE FROM parish_week_ticks WHERE done_at < now() - interval '90 days';
  RETURN n;
END $function$;
