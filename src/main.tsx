import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { bootstrapFavicon } from "./lib/favicon";
import { getBranding } from "./lib/ownerApi";

// Apply the owner-configured favicon before React renders anything, without
// waiting on components, auth state, dashboard data or branding API calls.
// The inline <head> script in index.html already applied any persisted icon;
// this fires the background branding fetch that corrects/re-persists it.
bootstrapFavicon(getBranding);

createRoot(document.getElementById("root")!).render(<App />);
