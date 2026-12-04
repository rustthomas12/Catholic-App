-- Every account was created as 'en', so someone using the app in Spanish was
-- switched to English at their first sign-in. Unset means "what the phone uses".
ALTER TABLE profiles ALTER COLUMN language DROP DEFAULT;
UPDATE profiles SET language = NULL WHERE language = 'en';
