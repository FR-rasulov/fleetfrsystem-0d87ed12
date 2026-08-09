import { useLocation } from "react-router-dom";
import { useHeadTags } from "@/lib/head";
import { useBranding } from "@/store/BrandingContext";
import { DEFAULT_BRAND_NAME } from "@/lib/ownerApi";

const SITE = "https://fleetfrsystem.lovable.app";

interface Meta {
  title: string;
  description: string;
}

function defaultMeta(brand: string): Meta {
  return {
    title: `${brand} — Fleet Service & Repair Management`,
    description:
      `${brand} manages logistics fleet service and repair cases, vehicles, shops and compliance in one structured digital workflow.`,
  };
}

function routeMeta(brand: string): Record<string, Meta> {
  return {
    "/": {
      title: `Dashboard — ${brand}`,
      description:
        "Operational dashboard for fleet service and repair: open cases, compliance alerts and preventive maintenance at a glance.",
    },
    "/cases": {
      title: `Repair Cases — ${brand}`,
      description:
        "Track every fleet service and repair case with status, assigned shop, costs and full activity history in one workspace.",
    },
    "/fleet": {
      title: `Fleet Trucks & Trailers — ${brand}`,
      description:
        "Browse all trucks and trailers across every company with instant search on unit number, VIN, model, driver and ownership.",
    },
    "/gallery": {
      title: `Attachment Gallery — ${brand}`,
      description:
        "Central gallery of every photo, video and document attached to fleet cases, vehicles, companies and repair shops.",
    },
    "/companies": {
      title: `Companies & Vehicles — ${brand}`,
      description:
        "Manage carrier companies, their contacts and each company's trucks, trailers, files and maintenance records.",
    },
    "/shops": {
      title: `Repair Shops Directory — ${brand}`,
      description:
        "Directory of repair shops and service vendors with addresses, phone numbers, service types, rates and linked cases.",
    },
    "/maintenance-compliance": {
      title: `Maintenance & Compliance — ${brand}`,
      description:
        "Operational control center for preventive maintenance, annual inspections and expiring compliance across the fleet.",
    },
    "/reports": {
      title: `Fleet Reports — ${brand}`,
      description:
        "Export and review fleet reporting on repair spend, case volume, vehicle downtime and maintenance compliance.",
    },
    "/control-panel": {
      title: `Control Panel — ${brand}`,
      description:
        "Administrative control panel for fleet workflow configuration, operational data and system-wide maintenance actions.",
    },
    "/settings": {
      title: `Settings — ${brand}`,
      description:
        `Configure vehicle models, statuses, shop service types, resolution methods and other ${brand} workflow options.`,
    },
    "/inbox": {
      title: `Inbox — ${brand}`,
      description:
        "Notifications, announcements and operational updates for your fleet service and repair workspace.",
    },
    "/auth": {
      title: `Sign In — ${brand}`,
      description:
        `Sign in to ${brand} to manage fleet service and repair cases, vehicles, shops and compliance records.`,
    },
    "/reset-password": {
      title: `Reset Password — ${brand}`,
      description:
        `Reset your ${brand} password to regain access to your fleet service and repair management workspace.`,
    },
  };
}

function resolve(pathname: string, brand: string): Meta {
  const table = routeMeta(brand);
  if (table[pathname]) return table[pathname];
  if (pathname.startsWith("/cases/")) {
    return {
      title: `Case Details — ${brand}`,
      description:
        "Full detail view for a fleet repair case: vehicle, linked shops, service stops, costs, files and activity timeline.",
    };
  }
  if (pathname.startsWith("/owner")) {
    return {
      title: `Owner Portal — ${brand}`,
      description:
        `Private owner portal for ${brand} administration, user management and operational announcements.`,
    };
  }
  return defaultMeta(brand);
}

/** Per-route head tags: title, description, canonical and social preview. */
export function RouteMeta() {
  const { pathname } = useLocation();
  const { branding } = useBranding();
  const brand = branding.name || DEFAULT_BRAND_NAME;
  const meta = resolve(pathname, brand);
  const url = `${SITE}${pathname === "/" ? "/" : pathname}`;

  useHeadTags({
    title: meta.title,
    description: meta.description,
    canonical: url,
    noindex: pathname.startsWith("/owner"),
  });

  return null;
}

export default RouteMeta;
