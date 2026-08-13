import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { BrandingProvider, useBranding } from "./BrandingContext";
import { FAVICON_STORAGE_KEY, DEFAULT_FAVICON, applyFavicon } from "@/lib/favicon";

const api = vi.hoisted(() => ({
  getBranding: vi.fn(),
  updateBranding: vi.fn(),
  resetBranding: vi.fn(),
}));

vi.mock("@/lib/ownerApi", () => ({
  DEFAULT_BRANDING: { name: "FleetOps", logoUrl: null },
  getBranding: api.getBranding,
  updateBranding: api.updateBranding,
  resetBranding: api.resetBranding,
}));

const CUSTOM_LOGO = "https://cdn.example.com/logo.png?token=abc123";

function iconHref(): string | null {
  return document.querySelector('link[rel="icon"]')?.getAttribute("href") ?? null;
}

/** Consumer that exercises the context actions like the real owner portal page. */
function Probe() {
  const { branding, update, reset } = useBranding();
  return (
    <div>
      <span data-testid="brand-name">{branding.name}</span>
      <button onClick={() => update({ name: "Acme", logoDataUrl: "data:image/png;base64,AAAA" })}>save</button>
      <button onClick={() => reset()}>reset</button>
    </div>
  );
}

beforeEach(() => {
  localStorage.clear();
  document.head.querySelectorAll('link[rel="icon"]').forEach((l) => l.remove());
  vi.clearAllMocks();
});

describe("BrandingProvider favicon sync", () => {
  it("applies and persists the fetched logo as the favicon on initial load", async () => {
    api.getBranding.mockResolvedValue({ name: "Acme", logoUrl: CUSTOM_LOGO });

    render(
      <BrandingProvider>
        <Probe />
      </BrandingProvider>
    );

    await waitFor(() => expect(iconHref()).toBe(CUSTOM_LOGO));
    expect(localStorage.getItem(FAVICON_STORAGE_KEY)).toBe(CUSTOM_LOGO);
    expect(screen.getByTestId("brand-name").textContent).toBe("Acme");
  });

  it("keeps the currently-applied favicon when the branding fetch fails", async () => {
    // The inline <head> boot script already applied the persisted favicon.
    localStorage.setItem(FAVICON_STORAGE_KEY, CUSTOM_LOGO);
    applyFavicon(CUSTOM_LOGO);
    api.getBranding.mockRejectedValue(new Error("edge function unreachable"));

    render(
      <BrandingProvider>
        <Probe />
      </BrandingProvider>
    );

    await waitFor(() => expect(screen.getByTestId("brand-name").textContent).toBe("FleetOps"));
    // Never downgraded to the default icon because of a transient failure.
    expect(iconHref()).toBe(CUSTOM_LOGO);
    expect(localStorage.getItem(FAVICON_STORAGE_KEY)).toBe(CUSTOM_LOGO);
  });

  it("applies + persists the new logo as the favicon when the owner updates branding", async () => {
    api.getBranding.mockResolvedValue({ name: "Acme", logoUrl: null });
    const NEW_LOGO = "https://cdn.example.com/logo-v2.png?token=xyz";
    api.updateBranding.mockResolvedValue({ name: "Acme", logoUrl: NEW_LOGO });

    render(
      <BrandingProvider>
        <Probe />
      </BrandingProvider>
    );
    await waitFor(() => expect(screen.getByTestId("brand-name").textContent).toBe("Acme"));

    fireEvent.click(screen.getByText("save"));

    await waitFor(() => expect(iconHref()).toBe(NEW_LOGO));
    expect(localStorage.getItem(FAVICON_STORAGE_KEY)).toBe(NEW_LOGO);
  });

  it("restores the default favicon and clears persistence when branding is reset", async () => {
    api.getBranding.mockResolvedValue({ name: "Acme", logoUrl: CUSTOM_LOGO });
    api.resetBranding.mockResolvedValue({ name: "FleetOps", logoUrl: null });

    render(
      <BrandingProvider>
        <Probe />
      </BrandingProvider>
    );
    await waitFor(() => expect(iconHref()).toBe(CUSTOM_LOGO));

    fireEvent.click(screen.getByText("reset"));

    await waitFor(() => expect(iconHref()).toBe(DEFAULT_FAVICON));
    expect(localStorage.getItem(FAVICON_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId("brand-name").textContent).toBe("FleetOps");
  });
});
