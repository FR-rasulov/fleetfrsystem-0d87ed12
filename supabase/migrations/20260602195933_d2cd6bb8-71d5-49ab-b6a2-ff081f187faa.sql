
-- Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =========================================================
-- OWNER ACCOUNTS
-- =========================================================
CREATE TABLE public.owner_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.owner_accounts TO authenticated;
GRANT ALL ON public.owner_accounts TO service_role;

ALTER TABLE public.owner_accounts ENABLE ROW LEVEL SECURITY;
-- No direct policies: only SECURITY DEFINER functions touch this table.

-- =========================================================
-- OWNER SESSIONS (token-based, separate from Supabase auth)
-- =========================================================
CREATE TABLE public.owner_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.owner_accounts(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  revoked_at timestamptz
);
CREATE INDEX idx_owner_sessions_owner ON public.owner_sessions(owner_id);
CREATE INDEX idx_owner_sessions_expires ON public.owner_sessions(expires_at);

GRANT SELECT ON public.owner_sessions TO authenticated;
GRANT ALL ON public.owner_sessions TO service_role;

ALTER TABLE public.owner_sessions ENABLE ROW LEVEL SECURITY;
-- No policies: only SECURITY DEFINER functions touch this.

-- =========================================================
-- USER LAST SEEN
-- =========================================================
CREATE TABLE public.user_last_seen (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  online_status text NOT NULL DEFAULT 'offline',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_user_last_seen_user ON public.user_last_seen(user_id);

GRANT SELECT, INSERT, UPDATE ON public.user_last_seen TO authenticated;
GRANT ALL ON public.user_last_seen TO service_role;

ALTER TABLE public.user_last_seen ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth read all last seen" ON public.user_last_seen
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "user upsert own last seen" ON public.user_last_seen
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user update own last seen" ON public.user_last_seen
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- =========================================================
-- USER ACTIVITY LOGS (global stream)
-- =========================================================
CREATE TABLE public.user_activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  user_name text,
  activity_type text NOT NULL,
  entity_type text,
  entity_id text,
  message text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_ual_created ON public.user_activity_logs(created_at DESC);
CREATE INDEX idx_ual_user ON public.user_activity_logs(user_id);
CREATE INDEX idx_ual_entity ON public.user_activity_logs(entity_type, entity_id);
CREATE INDEX idx_ual_type ON public.user_activity_logs(activity_type);

GRANT SELECT, INSERT ON public.user_activity_logs TO authenticated;
GRANT ALL ON public.user_activity_logs TO service_role;

ALTER TABLE public.user_activity_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read activity stream" ON public.user_activity_logs
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth insert own activity" ON public.user_activity_logs
  FOR INSERT TO authenticated WITH CHECK (user_id IS NULL OR auth.uid() = user_id);

-- =========================================================
-- OWNER ANNOUNCEMENTS
-- =========================================================
CREATE TABLE public.owner_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid REFERENCES public.owner_accounts(id) ON DELETE SET NULL,
  title text NOT NULL,
  message text NOT NULL,
  send_to_all boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_owner_announcements_created ON public.owner_announcements(created_at DESC);

GRANT SELECT ON public.owner_announcements TO authenticated;
GRANT ALL ON public.owner_announcements TO service_role;

ALTER TABLE public.owner_announcements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read announcements" ON public.owner_announcements
  FOR SELECT TO authenticated USING (true);
-- Writes only through SECURITY DEFINER owner functions.

-- =========================================================
-- OWNER ANNOUNCEMENT RECIPIENTS
-- =========================================================
CREATE TABLE public.owner_announcement_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES public.owner_announcements(id) ON DELETE CASCADE,
  recipient_user_id uuid NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  excluded boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (announcement_id, recipient_user_id)
);
CREATE INDEX idx_oar_recipient ON public.owner_announcement_recipients(recipient_user_id);
CREATE INDEX idx_oar_announcement ON public.owner_announcement_recipients(announcement_id);

GRANT SELECT, UPDATE ON public.owner_announcement_recipients TO authenticated;
GRANT ALL ON public.owner_announcement_recipients TO service_role;

ALTER TABLE public.owner_announcement_recipients ENABLE ROW LEVEL SECURITY;
CREATE POLICY "recipient reads own" ON public.owner_announcement_recipients
  FOR SELECT TO authenticated USING (auth.uid() = recipient_user_id);
CREATE POLICY "recipient marks own read" ON public.owner_announcement_recipients
  FOR UPDATE TO authenticated USING (auth.uid() = recipient_user_id) WITH CHECK (auth.uid() = recipient_user_id);

-- =========================================================
-- IN-APP NOTIFICATIONS
-- =========================================================
CREATE TABLE public.in_app_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  title text NOT NULL,
  message text NOT NULL DEFAULT '',
  type text NOT NULL DEFAULT 'info',
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_ian_user_unread ON public.in_app_notifications(user_id, is_read, created_at DESC);

GRANT SELECT, UPDATE ON public.in_app_notifications TO authenticated;
GRANT ALL ON public.in_app_notifications TO service_role;

ALTER TABLE public.in_app_notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "user reads own notifications" ON public.in_app_notifications
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "user updates own notifications" ON public.in_app_notifications
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- =========================================================
-- SEED DEFAULT OWNER (username: owner / password: fleetowner)
-- =========================================================
INSERT INTO public.owner_accounts (username, password_hash)
VALUES ('owner', crypt('fleetowner', gen_salt('bf', 10)))
ON CONFLICT (username) DO NOTHING;

-- =========================================================
-- OWNER AUTH FUNCTIONS (SECURITY DEFINER, no client exposure of secrets)
-- =========================================================

-- Login: returns plaintext token (only this once); we store SHA-256 hash.
CREATE OR REPLACE FUNCTION public.owner_login(p_username text, p_password text)
RETURNS TABLE (token text, owner_id uuid, expires_at timestamptz)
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
  v_expires := now() + interval '30 days';

  INSERT INTO public.owner_sessions (owner_id, token_hash, expires_at)
  VALUES (v_owner.id, encode(digest(v_token, 'sha256'), 'hex'), v_expires);

  RETURN QUERY SELECT v_token, v_owner.id, v_expires;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.owner_login(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_login(text, text) TO anon, authenticated;

-- Verify session: returns owner_id if valid, NULL otherwise.
CREATE OR REPLACE FUNCTION public.owner_verify_session(p_token text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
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
     AND expires_at > now()
   LIMIT 1;
  RETURN v_owner;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.owner_verify_session(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_verify_session(text) TO anon, authenticated;

-- Logout
CREATE OR REPLACE FUNCTION public.owner_logout(p_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.owner_sessions
     SET revoked_at = now()
   WHERE token_hash = encode(digest(p_token, 'sha256'), 'hex');
END;
$$;

REVOKE EXECUTE ON FUNCTION public.owner_logout(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_logout(text) TO anon, authenticated;

-- Change password (owner-authenticated)
CREATE OR REPLACE FUNCTION public.owner_change_password(p_token text, p_new_password text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_owner uuid;
BEGIN
  v_owner := public.owner_verify_session(p_token);
  IF v_owner IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF length(p_new_password) < 8 THEN RAISE EXCEPTION 'password_too_short'; END IF;
  UPDATE public.owner_accounts
     SET password_hash = crypt(p_new_password, gen_salt('bf', 10)),
         updated_at = now()
   WHERE id = v_owner;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.owner_change_password(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_change_password(text, text) TO anon, authenticated;

-- =========================================================
-- OWNER BROADCAST FUNCTION
-- =========================================================
CREATE OR REPLACE FUNCTION public.owner_create_announcement(
  p_token text,
  p_title text,
  p_message text,
  p_send_to_all boolean,
  p_recipient_ids uuid[],
  p_excluded_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
  v_announcement_id uuid;
  v_user_id uuid;
BEGIN
  v_owner := public.owner_verify_session(p_token);
  IF v_owner IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;

  INSERT INTO public.owner_announcements (owner_id, title, message, send_to_all)
  VALUES (v_owner, p_title, p_message, p_send_to_all)
  RETURNING id INTO v_announcement_id;

  IF p_send_to_all THEN
    FOR v_user_id IN SELECT id FROM public.profiles LOOP
      INSERT INTO public.owner_announcement_recipients (announcement_id, recipient_user_id, excluded)
      VALUES (
        v_announcement_id,
        v_user_id,
        COALESCE(v_user_id = ANY(p_excluded_ids), false)
      );
    END LOOP;
  ELSE
    FOREACH v_user_id IN ARRAY COALESCE(p_recipient_ids, ARRAY[]::uuid[]) LOOP
      INSERT INTO public.owner_announcement_recipients (announcement_id, recipient_user_id)
      VALUES (v_announcement_id, v_user_id)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END IF;

  -- Fan out to in_app_notifications for non-excluded recipients
  INSERT INTO public.in_app_notifications (user_id, title, message, type)
  SELECT recipient_user_id, p_title, p_message, 'announcement'
    FROM public.owner_announcement_recipients
   WHERE announcement_id = v_announcement_id AND excluded = false;

  RETURN v_announcement_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.owner_create_announcement(text, text, text, boolean, uuid[], uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.owner_create_announcement(text, text, text, boolean, uuid[], uuid[]) TO anon, authenticated;

-- =========================================================
-- updated_at triggers
-- =========================================================
CREATE TRIGGER trg_owner_accounts_updated
  BEFORE UPDATE ON public.owner_accounts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_user_last_seen_updated
  BEFORE UPDATE ON public.user_last_seen
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
