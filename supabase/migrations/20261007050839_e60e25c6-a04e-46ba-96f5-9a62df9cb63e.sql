ALTER TABLE public.owner_accounts ADD COLUMN security_word_hash text;

CREATE OR REPLACE FUNCTION public.owner_login(p_username text, p_password text)
 RETURNS TABLE(token text, owner_id uuid, expires_at timestamp with time zone, must_change_password boolean)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_owner public.owner_accounts%ROWTYPE;
  v_token text;
  v_expires timestamptz;
  v_failures int;
BEGIN
  SELECT count(*) INTO v_failures FROM public.owner_login_attempts
   WHERE lower(username) = lower(p_username) AND success = false
     AND created_at > now() - interval '15 minutes';
  IF v_failures >= 5 THEN RAISE EXCEPTION 'too_many_attempts'; END IF;

  SELECT * INTO v_owner FROM public.owner_accounts WHERE username = p_username;
  IF v_owner.id IS NULL OR v_owner.password_hash <> crypt(p_password, v_owner.password_hash) THEN
    INSERT INTO public.owner_login_attempts (username, success) VALUES (p_username, false);
    RETURN;
  END IF;

  INSERT INTO public.owner_login_attempts (username, success) VALUES (p_username, true);
  DELETE FROM public.owner_login_attempts WHERE created_at < now() - interval '30 days';

  v_token := encode(gen_random_bytes(32), 'hex');
  -- Session stays locked until the security word step is passed.
  v_expires := now() + interval '10 minutes';
  INSERT INTO public.owner_sessions (owner_id, token_hash, expires_at, mfa_pending)
  VALUES (v_owner.id, encode(digest(v_token, 'sha256'), 'hex'), v_expires, true);

  RETURN QUERY SELECT v_token, v_owner.id, v_expires, v_owner.must_change_password;
END;
$function$;

-- Returns 'setup' | 'verify' for a pending session, NULL if invalid.
CREATE OR REPLACE FUNCTION public.owner_security_word_status(p_token text)
 RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
DECLARE v_hash text;
BEGIN
  IF p_token IS NULL OR length(p_token) < 16 THEN RETURN NULL; END IF;
  SELECT a.security_word_hash INTO v_hash
    FROM public.owner_sessions s JOIN public.owner_accounts a ON a.id = s.owner_id
   WHERE s.token_hash = encode(digest(p_token, 'sha256'), 'hex')
     AND s.revoked_at IS NULL AND s.mfa_pending AND s.expires_at > now();
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN CASE WHEN v_hash IS NULL THEN 'setup' ELSE 'verify' END;
END;
$function$;

CREATE OR REPLACE FUNCTION public.owner_complete_security_word(p_token text, p_word text)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_sess public.owner_sessions%ROWTYPE;
  v_acc public.owner_accounts%ROWTYPE;
BEGIN
  IF p_token IS NULL OR length(p_token) < 16 OR p_word IS NULL THEN RETURN false; END IF;
  SELECT * INTO v_sess FROM public.owner_sessions
   WHERE token_hash = encode(digest(p_token, 'sha256'), 'hex')
     AND revoked_at IS NULL AND mfa_pending AND expires_at > now();
  IF v_sess.id IS NULL THEN RAISE EXCEPTION 'session_expired'; END IF;
  SELECT * INTO v_acc FROM public.owner_accounts WHERE id = v_sess.owner_id;

  IF v_acc.security_word_hash IS NULL THEN
    IF length(btrim(p_word)) < 4 THEN RAISE EXCEPTION 'word_too_short'; END IF;
    UPDATE public.owner_accounts
       SET security_word_hash = crypt(btrim(p_word), gen_salt('bf', 10)), updated_at = now()
     WHERE id = v_acc.id;
  ELSIF v_acc.security_word_hash <> crypt(btrim(p_word), v_acc.security_word_hash) THEN
    UPDATE public.owner_sessions
       SET mfa_failures = mfa_failures + 1,
           revoked_at = CASE WHEN mfa_failures + 1 >= 5 THEN now() ELSE NULL END
     WHERE id = v_sess.id;
    RETURN false;
  END IF;

  UPDATE public.owner_sessions
     SET mfa_pending = false,
         expires_at = now() + CASE WHEN v_acc.must_change_password
                                   THEN interval '15 minutes' ELSE interval '30 days' END
   WHERE id = v_sess.id;
  RETURN true;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.owner_security_word_status(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.owner_complete_security_word(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owner_security_word_status(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.owner_complete_security_word(text, text) TO service_role;