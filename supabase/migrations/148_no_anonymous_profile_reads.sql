-- 148: Logged-out visitors can no longer read member profiles.
--
-- The anon role could list every member's name, username, photo and
-- vocation with the public app key. No logged-out screen needs profiles
-- (sign-in, sign-up, join links and the directory use parishes and RPCs),
-- so the grant goes. Signed-in members are unchanged.
REVOKE SELECT ON public.profiles FROM anon;
