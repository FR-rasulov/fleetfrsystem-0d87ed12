import { Helmet } from "react-helmet-async";
import { useLocation } from "react-router-dom";

const SITE = "https://fleetfrsystem.lovable.app";
const BRAND = "FleetWise Ops";

interface Meta {
  title: string;
  description: string;
}

const DEFAULT_META: Meta = {
  title: `${BRAND} — Fleet Service & Repair Management`,
  description:
    "FleetWise Ops manages logistics fleet service and repair cases, vehicles, shops and compliance in one structured digital workflow.",
};

const ROUTE_META: Record<string, Meta> = {
  "/": {
    title: `Dashboard — ${BRAND}`,
    description:
      "Operational dashboard for fleet service and repair: open cases, compliance alerts and preventive maintenance at a glance.",
  },
  "/cases": {
    title: `Repair Cases — ${BRAND}`,
    description:
      "Track every fleet service and repair case with status, assigned shop, costs and full activity history in one workspace.",
  },
  "/fleet": {
    title: `Fleet Trucks & Trailers — ${BRAND}`,
    description:
      "Browse all trucks and trailers across every company with instant search on unit number, VIN, model, driver and ownership.",
  },
  "/gallery": {
    title: `Attachment Gallery — ${BRAND}`,
    description:
      "Central gallery of every photo, video and document attached to fleet cases, vehicles, companies and repair shops.",
  },
  "/companies": {
    title: `Companies & Vehicles — ${BRAND}`,
    description:
      "Manage carrier companies, their contacts and each company's trucks, trailers, files and maintenance records.",
  },
  "/shops": {
    title: `Repair Shops Directory — ${BRAND}`,
    description:
      "Directory of repair shops and service vendors with addresses, phone numbers, service types, rates and linked cases.",
  },
  "/maintenance-compliance": {
    title: `Maintenance & Compliance — ${BRAND}`,
    description:
      "Operational control center for preventive maintenance, annual inspections and expiring compliance across the fleet.",
  },
  "/reports": {
    title: `Fleet Reports — ${BRAND}`,
    description:
      "Export and review fleet reporting on repair spend, case volume, vehicle downtime and maintenance compliance.",
  },
  "/control-panel": {
    title: `Control Panel — ${BRAND}`,
    description:
      "Administrative control panel for fleet workflow configuration, operational data and system-wide maintenance actions.",
  },
  "/settings": {
    title: `Settings — ${BRAND}`,
    description:
      "Configure vehicle models, statuses, shop service types, resolution methods and other FleetWise Ops workflow options.",
  },
  "/inbox": {
    title: `Inbox — ${BRAND}`,
    description:
      "Notifications, announcements and operational updates for your fleet service and repair workspace.",
  },
  "/auth": {
    title: `Sign In — ${BRAND}`,
    description:
      "Sign in to FleetWise Ops to manage fleet service and repair cases, vehicles, shops and compliance records.",
  },
  "/reset-password": {
    title: `Reset Password — ${BRAND}`,
    description:
      "Reset your FleetWise Ops password to regain access to your fleet service and repair management workspace.",
  },
};

function resolve(pathname: string): Meta {
  if (ROUTE_META[pathname]) return ROUTE_META[pathname];
  if (pathname.startsWith("/cases/")) {
    return {
      title: `Case Details — ${BRAND}`,
      description:
        "Full detail view for a fleet repair case: vehicle, linked shops, service stops, costs, files and activity timeline.",
    };
  }
  if (pathname.startsWith("/owner")) {
    return {
      title: `Owner Portal — ${BRAND}`,
      description:
        "Private owner portal for FleetWise Ops administration, user management and operational announcements.",
    };
  }
  return DEFAULT_META;
}

/** Per-route head tags: title, description, canonical and social preview. */
export function RouteMeta() {
  const { pathname } = useLocation();
  const meta = resolve(pathname);
  const url = `${SITE}${pathname === "/" ? "/" : pathname}`;
  const noindex = pathname.startsWith("/owner");

  return (
    <Helmet>
      <title>{meta.title}</title>
      <meta name="description" content={meta.description} />
      <link rel="canonical" href={url} />
      {noindex && <meta name="robots" content="noindex, nofollow" />}
      <meta property="og:title" content={meta.title} />
      <meta property="og:description" content={meta.description} />
      <meta property="og:url" content={url} />
      <meta name="twitter:title" content={meta.title} />
      <meta name="twitter:description" content={meta.description} />
    </Helmet>
  );
}

export default RouteMeta;
