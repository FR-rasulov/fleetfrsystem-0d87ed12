import type { CompanyBranding } from "./ownerApi";

/**
 * Central favicon helpers.
 *
 * Every code path that touches the browser favicon — the inline <head> boot
 * script in index.html, the pre-React bootstrap in main.tsx and the Branding
 * provider — goes through this module so the icon is applied through one
 * consistent mechanism and its source is persisted across page loads, direct
 * URLs, new tabs and browser restarts.
 */

/** localStorage key — MUST match the inline boot script in index.html. */
export const FAVICON_STORAGE_KEY = "fleetops_favicon";
/** Default FleetOps icon shown until the Owner uploads a custom logo. */
export const DEFAULT_FAVICON = "/favicon.ico";
const FAVICON_SELECTOR = 'link[rel="icon"], link[rel="shortcut icon"]';

/** Point the browser favicon at the given href (creating the link if needed). */
export function applyFavicon(href: string) {
  let link = document.head.querySelector<HTMLLinkElement>(FAVICON_SELECTOR);
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }
  if (link.href === href) return; // already applied — avoid needless re-fetches
  link.href = href;
  // Only .ico files use the legacy icon MIME type; modern browsers sniff
  // everything else (png/jpg/webp/svg), so drop the type for those.
  if (/\.ico($|\?)/i.test(href)) link.type = "image/x-icon";
  else link.removeAttribute("type");
}

export function getPersistedFavicon(): string | null {
  try {
    return localStorage.getItem(FAVICON_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function persistFavicon(href: string) {
  try {
    localStorage.setItem(FAVICON_STORAGE_KEY, href);
  } catch {
    // Storage unavailable — the favicon still applies for this session.
  }
}

export function clearPersistedFavicon() {
  try {
    localStorage.removeItem(FAVICON_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** Prime the browser cache so switching favicons never flickers. */
function preloadFavicon(href: string) {
  const img = new Image();
  img.src = href;
}

/**
 * Reconcile the favicon with freshly-fetched branding:
 * - custom logo  → apply it now and persist it for the next load;
 * - default      → apply the default icon and drop the persisted custom one.
 */
export function syncFavicon(branding: Pick<CompanyBranding, "logoUrl">) {
  if (branding.logoUrl) {
    applyFavicon(branding.logoUrl);
    persistFavicon(branding.logoUrl);
    preloadFavicon(branding.logoUrl);
  } else {
    applyFavicon(DEFAULT_FAVICON);
    clearPersistedFavicon();
  }
}

let inFlightFetch: Promise<CompanyBranding> | null = null;

/**
 * Boot-time favicon bootstrap. Run at the top of main.tsx BEFORE React
 * renders anything:
 *
 * 1. Apply the persisted favicon immediately (the inline <head> script in
 *    index.html normally already did this — this is the safety net for any
 *    entry point that skips it).
 * 2. Fire the branding fetch right away — without waiting on React
 *    components, auth state, dashboard data or anything else — so the
 *    favicon is corrected and re-persisted (fresh signed URL) as early as
 *    possible, even on a first visit with nothing cached yet.
 */
export function bootstrapFavicon(fetchBranding: () => Promise<CompanyBranding>) {
  const persisted = getPersistedFavicon();
  if (persisted) applyFavicon(persisted);

  if (!inFlightFetch) {
    inFlightFetch = fetchBranding()
      .then((next) => {
        syncFavicon(next);
        return next;
      })
      .catch((err) => {
        // Keep whatever favicon is currently applied — never downgrade to the
        // default just because a fetch failed.
        console.warn("Favicon branding fetch failed — keeping current favicon", err);
        inFlightFetch = null; // allow retries on later loads
        throw err;
      });
  }
}

/**
 * The boot-time branding fetch, consumed (and cleared) by the first
 * BrandingProvider refresh so the initial load only fires one request.
 * Returns null when there is no in-flight boot fetch.
 */
export function consumeInFlightBrandingFetch(): Promise<CompanyBranding> | null {
  const p = inFlightFetch;
  inFlightFetch = null;
  return p;
}
