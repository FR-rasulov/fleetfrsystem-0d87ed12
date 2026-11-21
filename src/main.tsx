import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { bootstrapFavicon } from "./lib/favicon";
import { getBranding } from "./lib/ownerApi";

// Apply the confirmed favicon before React renders anything, without waiting
// on components, auth state, dashboard data or branding API calls. The inline
// <head> script in index.html already applied any persisted icon; this fires
// the background branding fetch that corrects/re-persists it.
//
// On an invite page (or while a worker is still passing the access gate) the
// tenant behind ?company=<slug> / the stored join link is resolved first, so
// the global FleetOps identity is never applied instead of the tenant's.
function resolveBootCompany(): string | null {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("company");
    if (fromUrl?.trim() && window.location.pathname.startsWith("/auth")) {
      return fromUrl.trim().toLowerCase();
    }
    return localStorage.getItem("fleetops_join_company");
  } catch {
    return null;
  }
}

bootstrapFavicon(() => getBranding({ company: resolveBootCompany() }));

createRoot(document.getElementById("root")!).render(<App />);
