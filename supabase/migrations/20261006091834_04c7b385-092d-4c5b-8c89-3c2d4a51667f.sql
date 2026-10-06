ALTER TABLE public.owner_accounts
  ADD COLUMN totp_secret text,
  ADD COLUMN totp_pending_secret text,
  ADD COLUMN totp_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.owner_sessions
  ADD COLUMN mfa_pending boolean NOT NULL DEFAULT false,
  ADD COLUMN mfa_failures int NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.owner_verify_session(p_token text)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_hash text;
  v_owner uuid;
BEGIN
  IF p_token IS NULL OR length(p_token) < 16 THEN RETURN NULL; END IF;
  v_hash := encode(digest(p_token, 'sha256'), 'hex');
  SELECT owner_id INTO v_owner
    FROM public.owner_sessions
   WHERE token_hash = v_hash
     AND revoked_at IS NULL
     AND mfa_pending = false
     AND expires_at > now()
   LIMIT 1;
  RETURN v_owner;
END;
$function$;