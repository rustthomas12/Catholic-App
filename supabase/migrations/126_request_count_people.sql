-- 126: "N people have asked for this parish" counts parishioners, once each
--   It counted every application row: a parish's own application, ones already
--   handled, and the same person asking twice.
CREATE OR REPLACE FUNCTION parish_request_count(p_name text, p_city text, p_state text)
RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT count(DISTINCT a.requested_by)::int
    FROM parish_applications a
    JOIN profiles pr ON pr.id = a.requested_by AND pr.deleted_at IS NULL
   WHERE a.created_parish_id IS NULL
     AND coalesce(a.status, 'new') NOT IN ('dismissed', 'created')
     AND upper(coalesce(a.state, '')) = upper(coalesce(p_state, ''))
     AND lower(btrim(coalesce(a.city, ''))) = lower(btrim(coalesce(p_city, '')))
     AND regexp_replace(regexp_replace(lower(a.parish_name), '\m(saint|st\.?|parish|church|the|of)\M', '', 'g'), '[^a-z0-9]', '', 'g')
       = regexp_replace(regexp_replace(lower(coalesce(p_name, '')), '\m(saint|st\.?|parish|church|the|of)\M', '', 'g'), '[^a-z0-9]', '', 'g')
$$;
