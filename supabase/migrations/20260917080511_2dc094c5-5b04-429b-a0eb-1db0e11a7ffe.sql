ALTER FUNCTION public.owner_login(text, text) SET search_path = public, extensions;
ALTER FUNCTION public.owner_change_password(text, text) SET search_path = public, extensions;
ALTER FUNCTION public.owner_must_change_password(text) SET search_path = public, extensions;