import { supabase } from "@/integrations/supabase/client";

const OWNER_TOKEN_KEY = "fleetops_owner_token";

/** Default company branding (used until the Owner customizes it). */
export const DEFAULT_BRAND_NAME = "FleetOps";

export interface CompanyBranding {
  name: string;
  logoUrl: string | null;
}

export const DEFAULT_BRANDING: CompanyBranding = {
  name: DEFAULT_BRAND_NAME,
  logoUrl: null,
};

/**
 * Read the owner-configured company branding.
 * Public action — works for anonymous visitors (login pages, favicon)
 * as well as regular users and the owner.
 */
export async function getBranding(): Promise<CompanyBranding> {
  const res = await ownerCall<{ name?: string; logo_url?: string | null }>("get_branding");
  return {
    name: res.name || DEFAULT_BRAND_NAME,
    logoUrl: res.logo_url ?? null,
  };
}

/** Owner-only: persist branding changes (name + optional new logo). */
export async function updateBranding(payload: {
  name: string;
  logo_data_url?: string;
}): Promise<CompanyBranding> {
  const res = await ownerCall<{ branding?: CompanyBranding }>("update_branding", payload);
  return res.branding ?? { name: payload.name, logoUrl: null };
}

/** Owner-only: reset branding back to the default FleetOps branding. */
export async function resetBranding(): Promise<CompanyBranding> {
  const res = await ownerCall<{ branding?: CompanyBranding }>("reset_branding");
  return res.branding ?? DEFAULT_BRANDING;
}

/**
 * Single entry point for the Owner Portal.
 * All owner-privileged data now goes through the `owner-portal` edge function,
 * which validates the owner session server-side. Nothing owner-related is
 * reachable directly from the browser via the Data API.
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
