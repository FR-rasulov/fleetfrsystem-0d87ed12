-- Remove the default owner credential risk: rotate any account still using the
-- seeded default password and force a password change on first login.

ALTER TABLE public.owner_accounts
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;

-- Rotate the seeded default password ('fleetowner') to a strong random value
-- and require an immediate change before the portal can be used.
UPDATE public.owner_accounts
   SET password_hash = crypt('Fo-AJzjjAEWZ8xKxXN0Cx', gen_salt('bf', 10)),
       must_change_password = true,
       updated_at = now()
 WHERE password_hash = crypt('fleetowner', password_hash);

-- Any sessions created with the default credential are no longer trusted.
UPDATE public.owner_sessions SET revoked_at = now()
 WHERE revoked_at IS NULL
   AND owner_id IN (SELECT id FROM public.owner_accounts WHERE must_change_password);

DROP FUNCTION IF EXISTS public.owner_login(text, text);

CREATE FUNCTION public.owner_login(p_username text, p_password text)
RETURNS TABLE (token text, owner_id uuid, expires_at timestamptz, must_change_password boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner public.owner_accounts%ROWTYPE;
  v_token text;
  v_expires timestamptz;
BEGIN
  SELECT * INTO v_owner FROM public.owner_accounts WHERE username = p_username;
  IF v_owner.id IS NULL THEN
    RAISE EXCEPTION 'invalid_credentials';
  END IF;
  IF v_owner.password_hash <> crypt(p_password, v_owner.password_hash) THEN
    RAISE EXCEPTION 'invalid_credentials';
  END IF;

  v_token := encode(gen_random_bytes(32), 'hex');
  -- A session that still owes a password change is short lived.
  v_expires := now() + CASE WHEN v_owner.must_change_password
                            THEN interval '15 minutes'
                            ELSE interval '30 days' END;

  INSERT INTO public.owner_sessions (owner_id, token_hash, expires_at)
  VALUES (v_owner.id, encode(digest(v_token, 'sha256'), 'hex'), v_expires);

  RETURN QUERY SELECT v_token, v_owner.id, v_expires, v_owner.must_change_password;
END;
$$;

REVOKE ALL ON FUNCTION public.owner_login(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_login(text, text) TO service_role;

-- Reports whether the signed-in owner still owes a password change.
CREATE OR REPLACE FUNCTION public.owner_must_change_password(p_token text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE v_owner uuid;
BEGIN
  v_owner := public.owner_verify_session(p_token);
  IF v_owner IS NULL THEN RETURN true; END IF;
  RETURN COALESCE((SELECT must_change_password FROM public.owner_accounts WHERE id = v_owner), false);
END;
$$;

REVOKE ALL ON FUNCTION public.owner_must_change_password(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_must_change_password(text) TO service_role;

CREATE OR REPLACE FUNCTION public.owner_change_password(p_token text, p_new_password text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
  v_hash text;
BEGIN
  v_owner := public.owner_verify_session(p_token);
  IF v_owner IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF length(p_new_password) < 12 THEN RAISE EXCEPTION 'password_too_short'; END IF;

  SELECT password_hash INTO v_hash FROM public.owner_accounts WHERE id = v_owner;
  IF v_hash = crypt(p_new_password, v_hash) THEN
    RAISE EXCEPTION 'password_reuse';
  END IF;

  UPDATE public.owner_accounts
     SET password_hash = crypt(p_new_password, gen_salt('bf', 10)),
         must_change_password = false,
         updated_at = now()
   WHERE id = v_owner;

  -- Invalidate every other session after a credential change.
  UPDATE public.owner_sessions
     SET revoked_at = now()
   WHERE owner_id = v_owner
     AND revoked_at IS NULL
     AND token_hash <> encode(digest(p_token, 'sha256'), 'hex');

  -- Give the current session full length now that the password is rotated.
  UPDATE public.owner_sessions
     SET expires_at = now() + interval '30 days'
   WHERE token_hash = encode(digest(p_token, 'sha256'), 'hex');
END;
$$;

REVOKE ALL ON FUNCTION public.owner_change_password(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_change_password(text, text) TO service_role;