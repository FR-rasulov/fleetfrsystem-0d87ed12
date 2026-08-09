import { createContext, useContext, useEffect, useRef, useState, ReactNode, useCallback } from "react";
import {
  getBranding,
  updateBranding as apiUpdateBranding,
  resetBranding as apiResetBranding,
  DEFAULT_BRANDING,
  type CompanyBranding,
} from "@/lib/ownerApi";

const DEFAULT_FAVICON = "/favicon.ico";
const FAVICON_SELECTOR = 'link[rel="icon"], link[rel="shortcut icon"]';
/** Minimum interval between automatic re-fetches (tab focus). */
const REFRESH_THROTTLE_MS = 30_000;

/** Point the browser favicon at the branded logo (or back to the default). */
function applyFavicon(href: string) {
  let link = document.head.querySelector<HTMLLinkElement>(FAVICON_SELECTOR);
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }
  link.href = href;
}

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
      const next = await getBranding();
      setBranding(next);
    } catch (err) {
      // Edge function unreachable (e.g. not deployed yet) — keep defaults.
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

  // Sync the browser favicon with the uploaded logo.
  useEffect(() => {
    applyFavicon(branding.logoUrl || DEFAULT_FAVICON);
  }, [branding.logoUrl]);

  const update = useCallback(async (patch: { name: string; logoDataUrl?: string }) => {
    const next = await apiUpdateBranding({
      name: patch.name,
      logo_data_url: patch.logoDataUrl,
    });
    setBranding(next);
  }, []);

  const reset = useCallback(async () => {
    const next = await apiResetBranding();
    setBranding(next);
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
