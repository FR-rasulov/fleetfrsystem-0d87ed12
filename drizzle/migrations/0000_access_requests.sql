CREATE TABLE public.access_requests (
  user_id uuid PRIMARY KEY,
  email text NOT NULL DEFAULT '',
  display_name text NOT NULL DEFAULT '',
  auth_provider text NOT NULL DEFAULT 'email',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','denied')),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.access_requests TO authenticated;
GRANT ALL ON public.access_requests TO service_role;
ALTER TABLE public.access_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own access request" ON public.access_requests
  FOR SELECT TO authenticated USING (user_id = auth.uid());

INSERT INTO public.access_requests (user_id, email, display_name, auth_provider, status, decided_at, created_at)
SELECT p.id, p.email, p.display_name, p.auth_provider,
  CASE WHEN EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id) THEN 'approved' ELSE 'pending' END,
  CASE WHEN EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id) THEN now() END,
  p.created_at
FROM public.profiles p
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_provider text; v_name text; v_avatar text;
BEGIN
  v_provider := COALESCE(NEW.raw_app_meta_data->>'provider', 'email');
  v_name := COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1));
  v_avatar := NEW.raw_user_meta_data->>'avatar_url';

  INSERT INTO public.profiles (id, email, auth_provider, display_name, avatar_url, onboarded)
  VALUES (NEW.id, COALESCE(NEW.email, ''), v_provider, v_name, v_avatar, false)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.access_requests (user_id, email, display_name, auth_provider)
  VALUES (NEW.id, COALESCE(NEW.email, ''), COALESCE(v_name, ''), v_provider)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$function$;