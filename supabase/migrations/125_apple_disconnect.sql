-- 125: Deleting an account also disconnects Apple / Google sign-in
--   1. apple_tokens: what Apple needs to disconnect someone (its rule for apps
--      with Sign in with Apple). Server only: no policies, no grants.
--   2. release_oauth_identities(): a deleted account kept its Apple / Google
--      link, so signing in again matched the blocked account and the person
--      could not come back.
CREATE TABLE IF NOT EXISTS apple_tokens (
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_id     text NOT NULL CHECK (client_id IN ('app.getinfold', 'app.getinfold.web')),
  refresh_token text NOT NULL CHECK (char_length(refresh_token) <= 2000),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, client_id)
);
ALTER TABLE apple_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON apple_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON apple_tokens TO service_role;

-- Only for accounts already marked deleted, and only from the server
CREATE OR REPLACE FUNCTION release_oauth_identities(p_user uuid) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE n int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user AND deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Account is not deleted' USING ERRCODE = '42501';
  END IF;
  DELETE FROM auth.identities WHERE user_id = p_user AND provider IN ('apple', 'google');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION release_oauth_identities(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION release_oauth_identities(uuid) TO service_role;
