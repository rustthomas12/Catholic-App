-- 124: Apple / Google sign-ups get a username from their name, like email
-- sign-ups do (pickUsername in src/lib/oauth.js). Changeable in Settings.
-- Never made from the email address: it would show part of it publicly.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  base text;
  candidate text;
BEGIN
  INSERT INTO public.profiles (id, full_name)
  VALUES (NEW.id, NEW.raw_user_meta_data->>'full_name');

  IF coalesce(NEW.raw_app_meta_data->>'provider', '') IN ('apple', 'google')
     OR coalesce(NEW.raw_user_meta_data->>'iss', '') ~ '(appleid\.apple|accounts\.google)\.com' THEN
    -- José Núñez → josenunez
    base := left(regexp_replace(lower(normalize(coalesce(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', ''), NFD)), '[^a-z0-9]', '', 'g'), 14);
    IF length(base) < 3 THEN base := 'member'; END IF;
    FOR i IN 0..9 LOOP
      -- A name the word filter refuses falls back to "member1234"
      candidate := CASE WHEN i = 0 AND base <> 'member' THEN base
                        WHEN i < 6 THEN base || (100 + floor(random() * 9900))::int
                        ELSE 'member' || (10000 + floor(random() * 990000))::int END;
      BEGIN
        UPDATE public.profiles SET username = candidate WHERE id = NEW.id;
        EXIT;
      EXCEPTION WHEN OTHERS THEN
        -- Taken or refused: try the next. Never block the sign-up over it;
        -- with none at all, Home asks them to choose one.
        NULL;
      END;
    END LOOP;
  END IF;
  RETURN NEW;
END $$;
