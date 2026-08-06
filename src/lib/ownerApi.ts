import { supabase } from "@/integrations/supabase/client";

const OWNER_TOKEN_KEY = "fleetops_owner_token";

/**
 * Single entry point for the Owner Portal.
 * All owner-privileged data now goes through the `owner-portal` edge function,
 * which validates the owner session server-side. Nothing owner-related is
 * reachable directly from the browser via the Data API.
 */
export async function ownerCall<T = any>(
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
      const ctx = (error as any).context;
      if (ctx && typeof ctx.json === "function") {
        const parsed = await ctx.json();
        if (parsed?.error) message = parsed.error;
      }
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  if ((data as any)?.error) throw new Error((data as any).error);
  return data as T;
}

export { OWNER_TOKEN_KEY };
