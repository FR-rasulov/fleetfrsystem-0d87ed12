CREATE TABLE public.owner_login_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL,
  success boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.owner_login_attempts TO service_role;
ALTER TABLE public.owner_login_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "No client access to login attempts" ON public.owner_login_attempts FOR ALL TO authenticated, anon USING (false) WITH CHECK (false);
CREATE INDEX owner_login_attempts_user_time ON public.owner_login_attempts (lower(username), created_at DESC);

CREATE POLICY "No client access to company branding" ON public.company_branding FOR ALL TO authenticated, anon USING (false) WITH CHECK (false);

REVOKE EXECUTE ON FUNCTION public.list_staff_directory() FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.owner_login(p_username text, p_password text)
 RETURNS TABLE(token text, owner_id uuid, expires_at timestamp with time zone, must_change_password boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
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
  IF v_failures >= 5 THEN
    RAISE EXCEPTION 'too_many_attempts';
  END IF;

  SELECT * INTO v_owner FROM public.owner_accounts WHERE username = p_username;
  IF v_owner.id IS NULL OR v_owner.password_hash <> crypt(p_password, v_owner.password_hash) THEN
    INSERT INTO public.owner_login_attempts (username, success) VALUES (p_username, false);
    RETURN QUERY SELECT NULL::text, NULL::uuid, NULL::timestamptz, NULL::boolean WHERE false;
    RAISE EXCEPTION 'invalid_credentials';
  END IF;

  INSERT INTO public.owner_login_attempts (username, success) VALUES (p_username, true);
  DELETE FROM public.owner_login_attempts WHERE created_at < now() - interval '30 days';

  v_token := encode(gen_random_bytes(32), 'hex');
  v_expires := now() + CASE WHEN v_owner.must_change_password
                            THEN interval '15 minutes'
                            ELSE interval '30 days' END;

  INSERT INTO public.owner_sessions (owner_id, token_hash, expires_at)
  VALUES (v_owner.id, encode(digest(v_token, 'sha256'), 'hex'), v_expires);

  RETURN QUERY SELECT v_token, v_owner.id, v_expires, v_owner.must_change_password;
END;
$function$;