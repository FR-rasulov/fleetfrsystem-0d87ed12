import type { CompanyBranding } from "./ownerApi";
import { buildFaviconAssets } from "./faviconImage";

/**
 * Central favicon helpers.
 *
 * Every code path that touches the browser favicon — the inline <head> boot
 * script in index.html, the pre-React bootstrap in main.tsx and the Branding
 * provider — goes through this module so the icon is applied through one
 * consistent mechanism and its source is persisted across page loads, direct
 * URLs, new tabs and browser restarts.
 *
 * What is persisted is a *self-contained PNG data URL* rendered from the logo
 * (see ./faviconImage). That removes the two causes of the default-icon flash:
 * no network request is needed at boot, and nothing expires the way the
 * signed storage URL of the logo does.
 */

/** localStorage keys — MUST match the inline boot script in index.html. */
export const FAVICON_STORAGE_KEY = "fleetops_favicon";
export const APPLE_TOUCH_STORAGE_KEY = "fleetops_favicon_apple";
/** Identity of the logo the persisted icons were rendered from. */
const FAVICON_SOURCE_KEY = "fleetops_favicon_source";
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
  if (link.getAttribute("href") === href) return; // already applied
  link.setAttribute("href", href);
  // Only .ico files use the legacy icon MIME type; modern browsers sniff
  // everything else (png/jpg/webp/svg), so drop the type for those.
  if (/\.ico($|\?)/i.test(href)) link.type = "image/x-icon";
  else link.removeAttribute("type");
}

/** Point the apple-touch-icon (home screen / PWA) at the given href. */
export function applyAppleTouchIcon(href: string | null) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
  if (!href) {
    link?.remove();
    return;
  }
  if (!link) {
    link = document.createElement("link");
    link.rel = "apple-touch-icon";
    document.head.appendChild(link);
  }
  if (link.getAttribute("href") !== href) link.setAttribute("href", href);
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage unavailable (private mode / quota) — the favicon still applies
    // for this session, it just won't survive a reload.
  }
}

function remove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function getPersistedFavicon(): string | null {
  return read(FAVICON_STORAGE_KEY);
}

export function persistFavicon(href: string) {
  write(FAVICON_STORAGE_KEY, href);
}

export function clearPersistedFavicon() {
  remove(FAVICON_STORAGE_KEY);
  remove(APPLE_TOUCH_STORAGE_KEY);
  remove(FAVICON_SOURCE_KEY);
}

/**
 * Stable identity for a logo URL: storage signed URLs carry a fresh token on
 * every fetch, so the query string must be ignored or we would re-render the
 * icon on every page load.
 */
function logoIdentity(url: string): string {
  const q = url.indexOf("?");
  const base = q === -1 ? url : url.slice(0, q);
  // Hash it: the source can itself be a long data URL, and this value only
  // needs to detect "the logo changed".
  let h = 0;
  for (let i = 0; i < base.length; i++) h = (Math.imul(31, h) + base.charCodeAt(i)) | 0;
  return `${base.length}:${(h >>> 0).toString(36)}`;
}


/** Prime the browser cache so switching favicons never flickers. */
function preloadFavicon(href: string) {
  const img = new Image();
  img.src = href;
}

/**
 * Render + persist tab-sized icons from the logo. Runs in the background; the
 * live favicon is only swapped once the rasterized version is ready, so there
 * is never an intermediate default-icon state.
 */
async function refreshRenderedIcons(logoUrl: string) {
  const identity = logoIdentity(logoUrl);
  const cachedIcon = read(FAVICON_STORAGE_KEY);
  if (read(FAVICON_SOURCE_KEY) === identity && cachedIcon?.startsWith("data:")) {
    applyFavicon(cachedIcon);
    applyAppleTouchIcon(read(APPLE_TOUCH_STORAGE_KEY));
    return;
  }

  const assets = await buildFaviconAssets(logoUrl);
  if (!assets) return; // rasterization unavailable — keep the logo URL as-is
  applyFavicon(assets.icon);
  applyAppleTouchIcon(assets.appleTouch);
  write(FAVICON_STORAGE_KEY, assets.icon);
  write(APPLE_TOUCH_STORAGE_KEY, assets.appleTouch);
  write(FAVICON_SOURCE_KEY, identity);
}

/**
 * Reconcile the favicon with freshly-fetched branding:
 * - custom logo  → apply it now, then upgrade to the rendered data-URL icon;
 * - default      → apply the default icon and drop the persisted custom one.
 */
export function syncFavicon(branding: Pick<CompanyBranding, "logoUrl">) {
  if (branding.logoUrl) {
    const cached = read(FAVICON_STORAGE_KEY);
    // Only apply the raw logo URL when we have nothing better applied yet —
    // otherwise the already-applied rendered icon stays untouched.
    if (!cached?.startsWith("data:")) {
      applyFavicon(branding.logoUrl);
      persistFavicon(branding.logoUrl);
      preloadFavicon(branding.logoUrl);
    }
    void refreshRenderedIcons(branding.logoUrl);
  } else {
    applyFavicon(DEFAULT_FAVICON);
    applyAppleTouchIcon(null);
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
 *    favicon is corrected and re-persisted as early as possible, even on a
 *    first visit with nothing cached yet.
 */
export function bootstrapFavicon(fetchBranding: () => Promise<CompanyBranding>) {
  const persisted = getPersistedFavicon();
  if (persisted) applyFavicon(persisted);
  const apple = read(APPLE_TOUCH_STORAGE_KEY);
  if (apple) applyAppleTouchIcon(apple);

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
