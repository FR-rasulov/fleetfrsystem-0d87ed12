import { supabase } from "@/integrations/supabase/client";

/**
 * Dev command center API.
 * The shared secret lives only in the `dev-admin` edge function environment.
 * It is typed by the operator and kept in sessionStorage for this tab; it is
 * never bundled into the app.
 */
const DEV_ADMIN_KEY = "fleetops_dev_admin_key";

export interface DevCompany {
  id: string;
  name: string;
  slug: string;
  dot: string | null;
  mc: string | null;
  state: string | null;
  address: string | null;
  created_at: string;
  trucks: number;
  trailers: number;
  active_workers: number;
  pending_requests: number;
  total_cases: number;
  resolved_cases: number;
  payment_volume: number;
  owner_id: string | null;
  owner_username: string | null;
  owner_health: "Active" | "Locked" | "Pending Setup" | null;
  owner_must_change: boolean | null;
  owner_security_word_set: boolean | null;
}

export interface DevOwnerAccount {
  id: string;
  username: string;
  company_id: string | null;
  company_name: string | null;
  company_slug: string | null;
  must_change_password: boolean;
  security_word_required: boolean;
  security_word_set: boolean;
  created_at: string;
  updated_at: string;
  failed_attempts: number;
  active_sessions: number;
  last_seen_at: string | null;
  health: "Active" | "Locked" | "Pending Setup" | null;
}

export interface DevUpdateCompanyInput {
  company_id: string;
  name: string;
  dot: string;
  mc: string;
  state: string;
  address: string;
}

export interface DevCreateCompanyResult {
  ok: true;
  company: {
    id: string;
    slug: string;
    name: string;
    dot: string | null;
    mc: string | null;
    state: string;
    address: string | null;
  };
  owner: { id: string; username: string };
  temp_password: string;
  security_word_setup: boolean;
  invite_path: string;
}

/** A top-level tenant. Never a carrier company. */
export interface DevOrganization {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended" | string;
  created_at: string;
  owner_id: string | null;
  owner_username: string | null;
  owner_health: "Active" | "Locked" | "Pending Setup" | null;
  staff_count: number;
  companies_count: number;
  trucks_count: number;
  trailers_count: number;
  active_cases_count: number;
  total_cases_count: number;
  pending_requests_count: number;
}

export interface DevCreateOrganizationInput {
  name: string;
  slug: string;
  username: string;
  temp_password?: string;
  security_word: string;
}

export interface DevCreateOrganizationResult {
  ok: true;
  organization: { id: string; slug: string; name: string; status: string };
  owner: { id: string; username: string };
  temp_password: string;
  security_word_set: boolean;
  invite_path: string;
}

export function getDevAdminKey(): string | null {
  try {
    return sessionStorage.getItem(DEV_ADMIN_KEY);
  } catch {
    return null;
  }
}

function setDevAdminKey(key: string | null) {
  try {
    if (key) sessionStorage.setItem(DEV_ADMIN_KEY, key);
    else sessionStorage.removeItem(DEV_ADMIN_KEY);
  } catch {
    // Storage unavailable: the current tab still works with in-memory state.
  }
}

async function invokeDev<T>(
  action: string,
  payload: Record<string, unknown>,
  secret?: string,
): Promise<T> {
  const key = secret ?? getDevAdminKey() ?? "";
  const { data, error } = await supabase.functions.invoke("dev-admin", {
    body: { action, ...payload },
    headers: key ? { "x-dev-admin-key": key } : undefined,
  });

  if (error) {
    let message = "Request failed";
    try {
      const ctx = (error as { context?: { json: () => Promise<{ error?: string }> } }).context;
      if (ctx && typeof ctx.json === "function") {
        const parsed = await ctx.json();
        if (parsed?.error) message = parsed.error;
      }
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  const dataWithError = data as { error?: string } | null;
  if (dataWithError?.error) throw new Error(dataWithError.error);
  return data as T;
}

export async function devLogin(secret: string): Promise<void> {
  await invokeDev("login", { secret }, secret);
  setDevAdminKey(secret);
}

export function devLogout() {
  setDevAdminKey(null);
}

export function devCall<T = unknown>(
  action: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  return invokeDev<T>(action, payload);
}

export async function devListCompanies(): Promise<DevCompany[]> {
  const res = await devCall<{ companies: DevCompany[] }>("companies");
  return res.companies ?? [];
}

export async function devListOwners(): Promise<DevOwnerAccount[]> {
  const res = await devCall<{ owners: DevOwnerAccount[] }>("owner_accounts");
  return res.owners ?? [];
}

export async function devUpdateCompany(input: DevUpdateCompanyInput): Promise<void> {
  await devCall("update_company", { ...input });
}

export async function devCheckUsername(
  username: string,
): Promise<{ username: string; available: boolean }> {
  return devCall("check_username", { username });
}

export async function devCreateCompany(input: {
  name: string;
  dot: string;
  mc: string;
  state: string;
  address: string;
  username: string;
  temp_password?: string;
  security_word_setup: boolean;
}): Promise<DevCreateCompanyResult> {
  return devCall("create_company", input);
}

export async function devListOrganizations(): Promise<DevOrganization[]> {
  const res = await devCall<{ organizations: DevOrganization[] }>("organizations");
  return res.organizations ?? [];
}

export async function devCheckOrgSlug(
  slug: string,
): Promise<{ slug: string; available: boolean }> {
  return devCall("check_org_slug", { slug });
}

export async function devCreateOrganization(
  input: DevCreateOrganizationInput,
): Promise<DevCreateOrganizationResult> {
  return devCall("create_organization", { ...input });
}

export async function devSetOrganizationStatus(
  organizationId: string,
  status: "active" | "suspended",
): Promise<void> {
  await devCall("set_organization_status", { organization_id: organizationId, status });
}

export async function devResetPassword(
  ownerId: string,
): Promise<{ temp_password: string; must_change_password: boolean }> {
  return devCall("reset_password", { owner_id: ownerId });
}

export async function devResetSecurityWord(ownerId: string): Promise<void> {
  await devCall("reset_security_word", { owner_id: ownerId });
}

export async function devUnlockAccount(ownerId: string): Promise<void> {
  await devCall("unlock_account", { owner_id: ownerId });
}
