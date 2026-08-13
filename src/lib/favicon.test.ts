import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  applyFavicon,
  bootstrapFavicon,
  clearPersistedFavicon,
  consumeInFlightBrandingFetch,
  DEFAULT_FAVICON,
  FAVICON_STORAGE_KEY,
  getPersistedFavicon,
  persistFavicon,
  syncFavicon,
} from "./favicon";

// Vitest runs with cwd = project root, so index.html is a stable path away.
const INDEX_HTML = readFileSync(path.resolve(process.cwd(), "index.html"), "utf8");

const CUSTOM_LOGO = "https://cdn.example.com/logo.png?token=abc123";

function iconLink(): HTMLLinkElement | null {
  return document.querySelector('link[rel="icon"]');
}

beforeEach(() => {
  localStorage.clear();
  document.head.querySelectorAll('link[rel="icon"]').forEach((l) => l.remove());
  consumeInFlightBrandingFetch(); // clear any boot fetch left by a previous test
});

describe("applyFavicon", () => {
  it("updates the existing icon link in place", () => {
    const link = document.createElement("link");
    link.rel = "icon";
    link.type = "image/x-icon";
    document.head.appendChild(link);

    applyFavicon(CUSTOM_LOGO);

    const el = iconLink();
    expect(el).toBe(link);
    expect(el!.getAttribute("href")).toBe(CUSTOM_LOGO);
    // Non-.ico sources drop the legacy icon type so browsers sniff the image.
    expect(el!.hasAttribute("type")).toBe(false);
  });

  it("creates an icon link when none exists", () => {
    applyFavicon(CUSTOM_LOGO);
    expect(iconLink()!.getAttribute("href")).toBe(CUSTOM_LOGO);
  });

  it("keeps the image/x-icon type for .ico sources", () => {
    applyFavicon(DEFAULT_FAVICON);
    const el = iconLink();
    expect(el!.getAttribute("href")).toBe(DEFAULT_FAVICON);
    expect(el!.getAttribute("type")).toBe("image/x-icon");
  });
});

describe("persistence", () => {
  it("persists, reads and clears the favicon source", () => {
    expect(getPersistedFavicon()).toBeNull();
    persistFavicon(CUSTOM_LOGO);
    expect(getPersistedFavicon()).toBe(CUSTOM_LOGO);
    clearPersistedFavicon();
    expect(getPersistedFavicon()).toBeNull();
  });
});

describe("syncFavicon", () => {
  it("applies and persists a custom logo", () => {
    syncFavicon({ logoUrl: CUSTOM_LOGO });
    expect(iconLink()!.getAttribute("href")).toBe(CUSTOM_LOGO);
    expect(getPersistedFavicon()).toBe(CUSTOM_LOGO);
  });

  it("restores the default icon and clears persistence when branding is reset", () => {
    persistFavicon(CUSTOM_LOGO);
    syncFavicon({ logoUrl: null });
    expect(iconLink()!.getAttribute("href")).toBe(DEFAULT_FAVICON);
    expect(iconLink()!.getAttribute("type")).toBe("image/x-icon");
    expect(getPersistedFavicon()).toBeNull();
  });
});

describe("index.html boot script", () => {
  it("uses the same localStorage key as the module — a drift here breaks persistence", () => {
    expect(INDEX_HTML).toContain(`localStorage.getItem("${FAVICON_STORAGE_KEY}")`);
  });

  it("ships no static icon link — the boot script creates it (no default-icon flash)", () => {
    expect(INDEX_HTML).not.toMatch(/<link[^>]+rel="(icon|shortcut icon)"/);
    expect(INDEX_HTML).toContain('var href = "/favicon.ico";');
  });

  it("runs before the app bundle loads (inline <head> script precedes the module script)", () => {
    const bootScript = INDEX_HTML.indexOf(FAVICON_STORAGE_KEY);
    const moduleScript = INDEX_HTML.indexOf('src="/src/main.tsx"');
    expect(bootScript).toBeGreaterThan(-1);
    expect(moduleScript).toBeGreaterThan(bootScript);
  });
});

describe("bootstrapFavicon", () => {
  it("applies a persisted favicon synchronously before any fetch resolves", () => {
    localStorage.setItem(FAVICON_STORAGE_KEY, CUSTOM_LOGO);
    bootstrapFavicon(() => new Promise(() => {})); // never resolves

    expect(iconLink()!.getAttribute("href")).toBe(CUSTOM_LOGO);
  });

  it("fetches branding immediately and persists the confirmed favicon", async () => {
    const fetchBranding = vi.fn().mockResolvedValue({ name: "Acme", logoUrl: CUSTOM_LOGO });
    bootstrapFavicon(fetchBranding);

    await vi.waitFor(() => expect(getPersistedFavicon()).toBe(CUSTOM_LOGO));
    expect(fetchBranding).toHaveBeenCalledTimes(1);
    expect(iconLink()!.getAttribute("href")).toBe(CUSTOM_LOGO);
  });

  it("keeps the applied favicon when the branding fetch fails", async () => {
    localStorage.setItem(FAVICON_STORAGE_KEY, CUSTOM_LOGO);
    bootstrapFavicon(() => Promise.reject(new Error("boom")));
    consumeInFlightBrandingFetch()?.catch(() => {}); // swallow the rejection

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getPersistedFavicon()).toBe(CUSTOM_LOGO);
    expect(iconLink()!.getAttribute("href")).toBe(CUSTOM_LOGO);
    // The cached fetch is cleared so later loads can retry.
    expect(consumeInFlightBrandingFetch()).toBeNull();
  });
});
