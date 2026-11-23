import { supabase } from "@/integrations/supabase/client";

const OWNER_TOKEN_KEY = "fleetops_owner_token";

/** Default company branding (used until a tenant customizes it). */
export const DEFAULT_BRAND_NAME = "FleetOps";

export interface CompanyBranding {
  name: string;
  logoUrl: string | null;
}

export interface CompanyIdentity {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
}

export interface CompanyLookup {
  found: boolean;
  company: CompanyIdentity | null;
  branding: { name: string; logo_url: string | null } | null;
}

/** Top-level tenant. Distinct from an operational carrier company. */
export interface OrganizationIdentity {
  id: string;
  name: string;
  slug: string;
  status: string;
}

export interface OrganizationLookup {
  found: boolean;
  organization: OrganizationIdentity | null;
  branding: { name: string; logo_url: string | null } | null;
}

export const DEFAULT_BRANDING: CompanyBranding = {
  name: DEFAULT_BRAND_NAME,
  logoUrl: null,
};

/**
 * Read company branding.
 * Public action — works for anonymous visitors (login pages, invite links),
 * signed-in workers (their own company) and the owner (their company).
 */
export async function getBranding(options?: {
  company?: string | null;
}): Promise<CompanyBranding> {
  const res = await ownerCall<{ name?: string; logo_url?: string | null }>(
    "get_branding",
    options?.company ? { company: options.company } : {},
  );
  return {
    name: res.name || DEFAULT_BRAND_NAME,
    logoUrl: res.logo_url ?? null,
  };
}

/** Resolve the company behind `/auth?company=<slug>` (public). */
export async function lookupCompany(slug: string): Promise<CompanyLookup> {
  try {
    const res = await ownerCall<CompanyLookup>("company_lookup", { company: slug });
    return {
      found: !!res.found,
      company: res.company ?? null,
      branding: res.branding ?? null,
    };
  } catch {
    return { found: false, company: null, branding: null };
  }
}

/** Resolve the organization behind `/auth?org=<slug>` (public). */
export async function lookupOrganization(slug: string): Promise<OrganizationLookup> {
  try {
    const res = await ownerCall<OrganizationLookup>("organization_lookup", { org: slug });
    return {
      found: !!res.found,
      organization: res.organization ?? null,
      branding: res.branding ?? null,
    };
  } catch {
    return { found: false, organization: null, branding: null };
  }
}

/**
 * Attach the signed-in worker to the tenant behind `/auth?org=<slug>`.
 * Idempotent: an existing organization attachment is never overwritten.
 */
export async function claimOrganizationAccess(
  orgSlug?: string | null,
): Promise<{
  organization_id: string;
  organization_name: string;
  organization_slug: string;
  status: string;
} | null> {
  // New RPC — the generated database types predate the organizations migration.
  const rpc = supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: unknown }>;
  const { data, error } = await rpc("claim_organization_access", {
    p_org_slug: orgSlug?.trim().toLowerCase() || null,
  });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as {
    organization_id: string;
    organization_name: string;
    organization_slug: string;
    status: string;
  } | null;
  return row ?? null;
}

/**
 * Attach the signed-in worker to the company behind their invite link.
 * Idempotent and safe to call on every sign-in / OAuth return.
 */
export async function claimCompanyAccess(
  companySlug?: string | null,
): Promise<{ company_id: string; company_name: string; company_slug: string; status: string } | null> {
  const { data, error } = await supabase.rpc("claim_company_access", {
    p_company_slug: companySlug?.trim() || null,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row ?? null;
}

/** Owner-only: persist branding changes (name + optional new logo). */
export async function updateBranding(payload: {
  name: string;
  logo_data_url?: string;
}): Promise<CompanyBranding> {
  const res = await ownerCall<{ branding?: CompanyBranding }>(
    "update_branding",
    payload,
  );
  return res.branding ?? { name: payload.name, logoUrl: null };
}

/** Owner-only: reset branding back to the tenant's default identity. */
export async function resetBranding(): Promise<CompanyBranding> {
  const res = await ownerCall<{ branding?: CompanyBranding }>("reset_branding");
  return res.branding ?? DEFAULT_BRANDING;
}

/**
 * Single entry point for the Owner Portal.
 * All owner-privileged data goes through the `owner-portal` edge function,
 * which validates the owner session server-side and scopes every query to the
 * owner's company. Nothing owner-related is reachable directly from the
 * browser via the Data API.
 */
export async function ownerCall<T = unknown>(
  action: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  const token = localStorage.getItem(OWNER_TOKEN_KEY);
  const { data, error } = await supabase.functions.invoke("owner-portal", {
    body: { action, token, ...payload },
  });
  if (error) {
    // Surface the server's safe error code when available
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

export { OWNER_TOKEN_KEY };
