REVOKE EXECUTE ON FUNCTION public.organization_for_company(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.organization_for_company(uuid) TO service_role;