import { supabase } from "@/integrations/supabase/client";

/**
 * Organization-scoped settings stored in the shared `app_config` table.
 * The key embeds the organization id so one tenant can never read or overwrite
 * another tenant's settings, even though `app_config` itself is not org-scoped.
 */
export type OrgConfigKey =
  | "auto_status_sync"
  | "shop_company_prefs"
  | "case_work_scopes"
  | "shift_handoffs";

export function orgConfigKey(key: OrgConfigKey, organizationId: string | null): string {
  return `org:${organizationId ?? "none"}:${key}`;
}

export async function loadOrgConfig<T>(
  key: OrgConfigKey,
  organizationId: string | null,
  fallback: T,
): Promise<T> {
  try {
    const { data, error } = await (supabase as any)
      .from("app_config")
      .select("value")
      .eq("key", orgConfigKey(key, organizationId))
      .maybeSingle();
    if (error) {
      console.warn(`[orgConfig] load ${key} failed`, error.message);
      return fallback;
    }
    return data?.value != null ? (data.value as T) : fallback;
  } catch (e) {
    console.warn(`[orgConfig] load ${key} threw`, e);
    return fallback;
  }
}

export async function saveOrgConfig<T>(
  key: OrgConfigKey,
  organizationId: string | null,
  value: T,
): Promise<boolean> {
  try {
    const { error } = await (supabase as any)
      .from("app_config")
      .upsert({ key: orgConfigKey(key, organizationId), value });
    if (error) {
      console.warn(`[orgConfig] save ${key} failed`, error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.warn(`[orgConfig] save ${key} threw`, e);
    return false;
  }
}
