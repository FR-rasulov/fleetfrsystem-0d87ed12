import type { Shop } from "@/types";
import { US_STATES } from "@/types";

/**
 * Category text → service keywords. This is a matching aid, not a claim that a
 * shop has a capability. Only recorded shop services produce a confirmed match.
 */
const CATEGORY_SERVICE_KEYWORDS: Record<string, string[]> = {
  tires: ["tire"],
  brakes: ["brake"],
  engine: ["engine"],
  transmission: ["transmission"],
  electrical: ["electrical"],
  suspension: ["suspension"],
  "body/frame": ["body", "frame", "welding"],
  hvac: ["hvac", "air conditioning", "a/c"],
  exhaust: ["exhaust", "welding"],
  "fuel system": ["fuel"],
  coolant: ["coolant", "radiator"],
  steering: ["steering"],
  "trailer specific": ["trailer"],
  "preventive maintenance": ["oil change", "preventive", "maintenance", "pm"],
};

export type LocationMatch = "city_state" | "city" | "state" | "none";

export interface ShopRecommendation {
  shop: Shop;
  score: number;
  reasons: string[];
  uncertainties: string[];
  preferredByCompany: boolean;
  matchedServices: string[];
  locationMatch: LocationMatch;
  phone?: string;
  hourlyRate?: number;
  discountNotes?: string;
}

export interface RecommendShopsArgs {
  shops: Shop[];
  companyId: string;
  category: string;
  incidentLocation?: string;
  /** shopId → company ids that explicitly prefer that shop. */
  preferredCompanyIdsByShop?: Record<string, string[]>;
  limit?: number;
}

function categoryKeywords(category: string): string[] {
  const normalized = category.trim().toLowerCase();
  if (!normalized) return [];
  const known = CATEGORY_SERVICE_KEYWORDS[normalized];
  if (known) return known;
  // Custom categories: use meaningful words from the category itself.
  return normalized
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && w !== "other" && w !== "general");
}

export function matchShopServices(shop: Shop, category: string): string[] {
  const keywords = categoryKeywords(category);
  if (!keywords.length) return [];
  const services = Array.isArray(shop.services) ? shop.services : [];
  return services.filter((service) => {
    const s = service.trim().toLowerCase();
    if (!s) return false;
    return keywords.some((k) => s.includes(k) || k.includes(s));
  });
}

const US_STATE_NAMES: Record<string, string> = {
  ALABAMA: "AL", ALASKA: "AK", ARIZONA: "AZ", ARKANSAS: "AR", CALIFORNIA: "CA",
  COLORADO: "CO", CONNECTICUT: "CT", DELAWARE: "DE", FLORIDA: "FL", GEORGIA: "GA",
  HAWAII: "HI", IDAHO: "ID", ILLINOIS: "IL", INDIANA: "IN", IOWA: "IA",
  KANSAS: "KS", KENTUCKY: "KY", LOUISIANA: "LA", MAINE: "ME", MARYLAND: "MD",
  MASSACHUSETTS: "MA", MICHIGAN: "MI", MINNESOTA: "MN", MISSISSIPPI: "MS", MISSOURI: "MO",
  MONTANA: "MT", NEBRASKA: "NE", NEVADA: "NV", "NEW HAMPSHIRE": "NH", "NEW JERSEY": "NJ",
  "NEW MEXICO": "NM", "NEW YORK": "NY", "NORTH CAROLINA": "NC", "NORTH DAKOTA": "ND",
  OHIO: "OH", OKLAHOMA: "OK", OREGON: "OR", PENNSYLVANIA: "PA", "RHODE ISLAND": "RI",
  "SOUTH CAROLINA": "SC", "SOUTH DAKOTA": "SD", TENNESSEE: "TN", TEXAS: "TX", UTAH: "UT",
  VERMONT: "VT", VIRGINIA: "VA", WASHINGTON: "WA", "WEST VIRGINIA": "WV",
  WISCONSIN: "WI", WYOMING: "WY", "DISTRICT OF COLUMBIA": "DC",
};

export function parseIncidentLocation(location?: string): { city: string | null; state: string | null } {
  if (!location?.trim()) return { city: null, state: null };
  const segments = location
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  let state: string | null = null;
  let stateIdx = -1;
  for (let i = segments.length - 1; i >= 0; i--) {
    const upper = segments[i].toUpperCase();
    const tokens = upper.split(/\s+/);
    const code = tokens.find((t) => US_STATES.includes(t));
    if (code) {
      state = code;
      stateIdx = i;
      break;
    }
    // Full state name or a trailing full state name (e.g. "Gary Indiana").
    const nameKey = Object.keys(US_STATE_NAMES).find(
      (n) => upper === n || upper.endsWith(` ${n}`),
    );
    if (nameKey) {
      state = US_STATE_NAMES[nameKey];
      stateIdx = i;
      break;
    }
  }
  let city: string | null = null;
  if (stateIdx > 0) {
    const candidate = segments[stateIdx - 1];
    if (candidate && !/\d/.test(candidate)) city = candidate;
  } else if (stateIdx === 0) {
    // e.g. "Gary Indiana" in one segment: take text before the state name.
    const upper = segments[0].toUpperCase();
    const nameKey = Object.keys(US_STATE_NAMES).find((n) => upper.endsWith(` ${n}`));
    if (nameKey) {
      const prefix = segments[0].slice(0, segments[0].length - nameKey.length).trim();
      if (prefix && !/\d/.test(prefix)) city = prefix;
    }
  } else if (segments.length === 1 && !/\d/.test(segments[0])) {
    city = segments[0];
  }
  return { city, state };
}

function locationMatchFor(shop: Shop, incident: { city: string | null; state: string | null }): LocationMatch {
  const shopCity = shop.city?.trim().toLowerCase() || "";
  const shopState = shop.state?.trim().toLowerCase() || "";
  const incCity = incident.city?.trim().toLowerCase() || "";
  const incState = incident.state?.trim().toLowerCase() || "";
  const cityMatch = !!incCity && !!shopCity && incCity === shopCity;
  const stateMatch = !!incState && !!shopState && incState === shopState;
  if (cityMatch && stateMatch) return "city_state";
  if (cityMatch) return "city";
  if (stateMatch) return "state";
  return "none";
}

function locationReason(match: LocationMatch): string | null {
  switch (match) {
    case "city_state":
      return "Same city and state as the incident location (text match, not a distance estimate).";
    case "city":
      return "Same city as the incident location (state not confirmed; not a distance estimate).";
    case "state":
      return "Same state as the incident location (proximity not confirmed).";
    default:
      return null;
  }
}

/**
 * Rank existing, active shops for a case. No distance or travel time is
 * inferred from city/state text. Blocked and inactive shops are excluded.
 */
export function recommendShops({
  shops,
  companyId,
  category,
  incidentLocation,
  preferredCompanyIdsByShop = {},
  limit = 3,
}: RecommendShopsArgs): ShopRecommendation[] {
  if (!companyId) return [];
  const incident = parseIncidentLocation(incidentLocation);
  const results: ShopRecommendation[] = [];

  for (const shop of shops) {
    if (shop.status === "Blocked" || shop.status === "Inactive") continue;

    const preferredByCompany = (preferredCompanyIdsByShop[shop.id] || []).includes(companyId);
    const matchedServices = matchShopServices(shop, category);
    const locationMatch = locationMatchFor(shop, incident);
    const orgPreferred = shop.status === "Preferred";

    // A shop needs at least one recorded signal to be recommended.
    if (!preferredByCompany && matchedServices.length === 0 && locationMatch === "none" && !orgPreferred) {
      continue;
    }

    const reasons: string[] = [];
    const uncertainties: string[] = [];
    let score = 0;

    if (preferredByCompany) {
      score += 100;
      reasons.push("Preferred by this company.");
    }
    if (matchedServices.length > 0) {
      score += 40 + Math.min(10, matchedServices.length * 5);
      for (const service of matchedServices) {
        reasons.push(`Recorded ${service} service capability.`);
      }
    } else {
      uncertainties.push(
        category.trim()
          ? `Service capability for "${category.trim()}" is not recorded — compatibility is unconfirmed.`
          : "No case category selected — service compatibility is unconfirmed.",
      );
    }
    if (orgPreferred) {
      score += 6;
      reasons.push("Marked Preferred in the shop directory.");
    }
    const locReason = locationReason(locationMatch);
    if (locReason) {
      score += locationMatch === "city_state" ? 12 : locationMatch === "city" ? 8 : 4;
      reasons.push(locReason);
    }

    results.push({
      shop,
      score,
      reasons,
      uncertainties,
      preferredByCompany,
      matchedServices,
      locationMatch,
      phone: shop.phone?.trim() || undefined,
      hourlyRate: shop.hourlyRate != null && Number(shop.hourlyRate) > 0 ? Number(shop.hourlyRate) : undefined,
      discountNotes: shop.discountNotes?.trim() || undefined,
    });
  }

  return results
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.preferredByCompany !== b.preferredByCompany) return a.preferredByCompany ? -1 : 1;
      return a.shop.name.localeCompare(b.shop.name);
    })
    .slice(0, limit);
}
