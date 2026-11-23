import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
  useCallback,
} from "react";
import {
  getBranding,
  updateBranding as apiUpdateBranding,
  resetBranding as apiResetBranding,
  DEFAULT_BRANDING,
  type CompanyBranding,
} from "@/lib/ownerApi";
import { consumeInFlightBrandingFetch, syncFavicon } from "@/lib/favicon";
import { BRANDING_CHANGED_EVENT } from "@/lib/brandingEvents";

/** Minimum interval between automatic re-fetches (tab focus). */
const REFRESH_THROTTLE_MS = 5_000;
const BRANDING_CACHE_KEY = "fleetops_branding";
/** Invite key for a legacy carrier-company link (`/auth?company=<slug>`). */
export const JOIN_COMPANY_STORAGE_KEY = "fleetops_join_company";
/** Invite key for a top-level organization tenant (`/auth?org=<slug>`). */
export const JOIN_ORG_STORAGE_KEY = "fleetops_join_org";
const JOIN_COMPANY_KEY = JOIN_COMPANY_STORAGE_KEY;

function cacheKey(companySlug: string | null): string {
  return companySlug ? `${BRANDING_CACHE_KEY}:${companySlug}` : BRANDING_CACHE_KEY;
}

function readCachedBranding(key = BRANDING_CACHE_KEY): CompanyBranding {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return DEFAULT_BRANDING;
    const parsed = JSON.parse(raw) as Partial<CompanyBranding>;
    if (typeof parsed.name !== "string" || !parsed.name.trim()) return DEFAULT_BRANDING;
    return {
      name: parsed.name,
      logoUrl: typeof parsed.logoUrl === "string" && parsed.logoUrl ? parsed.logoUrl : null,
    };
  } catch {
    return DEFAULT_BRANDING;
  }
}

function cacheBranding(key: string, branding: CompanyBranding) {
  try {
    localStorage.setItem(key, JSON.stringify(branding));
  } catch {
    // Branding still works for this session when storage is unavailable.
  }
}

function initialCompanySlug(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const onAuthPage = window.location.pathname.startsWith("/auth");
    // Organization invites win over the legacy carrier-company links.
    const orgFromUrl = params.get("org");
    const companyFromUrl = params.get("company");
    if (onAuthPage && orgFromUrl?.trim()) return orgFromUrl.trim().toLowerCase();
    if (onAuthPage && companyFromUrl?.trim()) return companyFromUrl.trim().toLowerCase();
    return (
      localStorage.getItem(JOIN_ORG_STORAGE_KEY) || localStorage.getItem(JOIN_COMPANY_KEY)
    );
  } catch {
    return null;
  }
}

interface BrandingContextValue {
  /** Centralized company branding — the single source of truth. */
  branding: CompanyBranding;
  loading: boolean;
  /** Slug currently branding the app (invite link / pending worker). */
  companySlug: string | null;
  /**
   * Resolve branding for a tenant (null returns to the signed-in/default brand).
   * `remember: false` brands the page without writing the carrier invite key,
   * which organization links must not touch.
   */
  setCompany: (slug: string | null, options?: { remember?: boolean }) => void;
  /** Re-fetch branding from the owner-portal edge function. */
  refresh: (force?: boolean) => Promise<void>;
  /** Owner-only: persist name + optional new logo. */
  update: (patch: { name: string; logoDataUrl?: string }) => Promise<void>;
  /** Owner-only: reset to the tenant's default branding. */
  reset: () => Promise<void>;
}

const BrandingContext = createContext<BrandingContextValue | undefined>(undefined);

export function BrandingProvider({ children }: { children: ReactNode }) {
  // Start from the last confirmed identity so the default name/logo never
  // flashes while a fresh signed logo URL is requested in the background.
  const [companySlug, setCompanySlug] = useState<string | null>(initialCompanySlug);
  const [branding, setBranding] = useState<CompanyBranding>(() =>
    readCachedBranding(cacheKey(initialCompanySlug())),
  );
  const [loading, setLoading] = useState(true);
  const fetchingRef = useRef(false);
  const pendingForceRef = useRef(false);
  const lastFetchRef = useRef(0);
  const companyRef = useRef(companySlug);
  const firstCompanyRun = useRef(true);

  companyRef.current = companySlug;

  const refresh = useCallback(async (force = false) => {
    if (fetchingRef.current) {
      // A sign-in/tenant switch that arrives mid-fetch must not be lost.
      if (force) pendingForceRef.current = true;
      return;
    }
    // Throttle automatic re-fetches so tab-focus events don't hammer
    // the edge function across many open tabs.
    const now = Date.now();
    if (!force && now - lastFetchRef.current < REFRESH_THROTTLE_MS) return;
    fetchingRef.current = true;
    lastFetchRef.current = now;
    const slug = companyRef.current;
    try {
      // On the first load, reuse the branding fetch already started by
      // `bootstrapFavicon()` (src/lib/favicon.ts) so the initial page load
      // only fires one request. Later refreshes fetch fresh data.
      // The in-flight boot fetch is the global identity, so it is only reused
      // when no tenant has been resolved.
      const bootFetch = slug ? null : consumeInFlightBrandingFetch();
      const next = bootFetch
        ? await bootFetch.catch(() => null)
        : await getBranding({ company: slug });
      if (next) {
        setBranding(next);
        cacheBranding(cacheKey(slug), next);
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
      if (pendingForceRef.current) {
        pendingForceRef.current = false;
        void refresh(true);
      }
    }
  }, []);

  const setCompany = useCallback(
    (slug: string | null, options?: { remember?: boolean }) => {
      const normalized = slug?.trim().toLowerCase() || null;
      const remember = options?.remember !== false;
      try {
        // Organization branding never becomes a carrier invite.
        if (remember) {
          if (normalized) localStorage.setItem(JOIN_COMPANY_KEY, normalized);
          else localStorage.removeItem(JOIN_COMPANY_KEY);
        }
      } catch {
        // ignore storage failures
      }
      setBranding(readCachedBranding(cacheKey(normalized)));
      setCompanySlug(normalized);
    },
    [],
  );

  // Fetch on mount + whenever the tab regains focus so branding changes
  // made by the Owner propagate automatically to all users.
  useEffect(() => {
    refresh();
    const onFocus = () => refresh();
    const onStorage = (event: StorageEvent) => {
      if (!event.key || !event.key.startsWith(BRANDING_CACHE_KEY) || !event.newValue) return;
      if (event.key !== cacheKey(companyRef.current)) return;
      const next = readCachedBranding(event.key);
      setBranding(next);
      syncFavicon(next);
    };
    const onBrandingChanged = () => refresh(true);
    window.addEventListener("focus", onFocus);
    window.addEventListener("storage", onStorage);
    window.addEventListener(BRANDING_CHANGED_EVENT, onBrandingChanged);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(BRANDING_CHANGED_EVENT, onBrandingChanged);
    };
  }, [refresh]);

  // Resolving a new tenant (invite link, owner sign-in) refetches immediately.
  useEffect(() => {
    if (firstCompanyRun.current) {
      firstCompanyRun.current = false;
      return;
    }
    refresh(true);
  }, [companySlug, refresh]);

  const update = useCallback(async (patch: { name: string; logoDataUrl?: string }) => {
    const next = await apiUpdateBranding({
      name: patch.name,
      logo_data_url: patch.logoDataUrl,
    });
    setBranding(next);
    cacheBranding(cacheKey(companyRef.current), next);
    // Apply + persist the new logo as the browser favicon right away.
    syncFavicon(next);
  }, []);

  const reset = useCallback(async () => {
    const next = await apiResetBranding();
    setBranding(next);
    cacheBranding(cacheKey(companyRef.current), next);
    // Restore the default favicon and drop the persisted custom one.
    syncFavicon(next);
  }, []);

  return (
    <BrandingContext.Provider
      value={{
        branding,
        loading,
        companySlug,
        setCompany,
        refresh,
        update,
        reset,
      }}
    >
      {children}
    </BrandingContext.Provider>
  );
}

export function useBranding() {
  const ctx = useContext(BrandingContext);
  if (!ctx) throw new Error("useBranding must be used within BrandingProvider");
  return ctx;
}
