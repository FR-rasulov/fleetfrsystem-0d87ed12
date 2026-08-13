import { createContext, useContext, useEffect, useRef, useState, ReactNode, useCallback } from "react";
import {
  getBranding,
  updateBranding as apiUpdateBranding,
  resetBranding as apiResetBranding,
  DEFAULT_BRANDING,
  type CompanyBranding,
} from "@/lib/ownerApi";
import { consumeInFlightBrandingFetch, syncFavicon } from "@/lib/favicon";

/** Minimum interval between automatic re-fetches (tab focus). */
const REFRESH_THROTTLE_MS = 30_000;

interface BrandingContextValue {
  /** Centralized company branding — the single source of truth. */
  branding: CompanyBranding;
  loading: boolean;
  /** Re-fetch branding from the owner-portal edge function. */
  refresh: () => Promise<void>;
  /** Owner-only: persist name + optional new logo. */
  update: (patch: { name: string; logoDataUrl?: string }) => Promise<void>;
  /** Owner-only: reset to the default FleetOps branding. */
  reset: () => Promise<void>;
}

const BrandingContext = createContext<BrandingContextValue | undefined>(undefined);

export function BrandingProvider({ children }: { children: ReactNode }) {
  const [branding, setBranding] = useState<CompanyBranding>(DEFAULT_BRANDING);
  const [loading, setLoading] = useState(true);
  const fetchingRef = useRef(false);
  const lastFetchRef = useRef(0);

  const refresh = useCallback(async () => {
    if (fetchingRef.current) return;
    // Throttle automatic re-fetches so tab-focus events don't hammer
    // the edge function across many open tabs.
    const now = Date.now();
    if (now - lastFetchRef.current < REFRESH_THROTTLE_MS) return;
    fetchingRef.current = true;
    lastFetchRef.current = now;
    try {
      // On the first load, reuse the branding fetch already started by
      // `bootstrapFavicon()` (src/lib/favicon.ts) so the initial page load
      // only fires one request. Later refreshes fetch fresh data.
      const bootFetch = consumeInFlightBrandingFetch();
      const next = bootFetch ? await bootFetch.catch(() => null) : await getBranding();
      if (next) {
        setBranding(next);
        // The favicon is only ever changed based on CONFIRMED branding data,
        // so we never flash the default icon while a fetch is in flight.
        syncFavicon(next);
      }
    } catch (err) {
      // Edge function unreachable (e.g. not deployed yet) — keep the
      // currently applied favicon; never downgrade to the default here.
      console.warn("Branding fetch failed, using defaults", err);
    } finally {
      fetchingRef.current = false;
      setLoading(false);
    }
  }, []);

  // Fetch on mount + whenever the tab regains focus so branding changes
  // made by the Owner propagate automatically to all users.
  useEffect(() => {
    refresh();
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  const update = useCallback(async (patch: { name: string; logoDataUrl?: string }) => {
    const next = await apiUpdateBranding({
      name: patch.name,
      logo_data_url: patch.logoDataUrl,
    });
    setBranding(next);
    // Apply + persist the new logo as the browser favicon right away.
    syncFavicon(next);
  }, []);

  const reset = useCallback(async () => {
    const next = await apiResetBranding();
    setBranding(next);
    // Restore the default favicon and drop the persisted custom one.
    syncFavicon(next);
  }, []);

  return (
    <BrandingContext.Provider value={{ branding, loading, refresh, update, reset }}>
      {children}
    </BrandingContext.Provider>
  );
}

export function useBranding() {
  const ctx = useContext(BrandingContext);
  if (!ctx) throw new Error("useBranding must be used within BrandingProvider");
  return ctx;
}
