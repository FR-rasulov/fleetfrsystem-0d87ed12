import { describe, expect, it } from "vitest";
import type { Shop } from "@/types";
import { parseIncidentLocation, recommendShops } from "./shopRecommendations";

function shop(overrides: Partial<Shop> & { id: string; name: string }): Shop {
  return {
    status: "Active",
    services: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

const tireShop = shop({
  id: "s-tire",
  name: "Gary Tire",
  city: "Gary",
  state: "IN",
  services: ["Tires", "Brakes"],
  phone: "219-555-0100",
  hourlyRate: 145,
  discountNotes: "Net 30 fleet rate",
});
const preferredShop = shop({
  id: "s-pref",
  name: "Preferred Diesel",
  city: "Merrillville",
  state: "IN",
  services: ["Engine Diagnostics"],
});
const engineShop = shop({
  id: "s-engine",
  name: "Engine Works",
  city: "Chicago",
  state: "IL",
  services: ["Engine Diagnostics"],
});
const blockedShop = shop({
  id: "s-blocked",
  name: "Blocked Tire",
  city: "Gary",
  state: "IN",
  services: ["Tires"],
  status: "Blocked",
});
const noInfoShop = shop({ id: "s-none", name: "Mystery Shop" });

describe("shop recommendations", () => {
  it("ranks company-preferred shop first, then confirmed service, then location", () => {
    const recs = recommendShops({
      shops: [engineShop, tireShop, preferredShop, blockedShop, noInfoShop],
      companyId: "co-1",
      category: "Tires",
      incidentLocation: "Gary, Indiana",
      preferredCompanyIdsByShop: { "s-pref": ["co-1"] },
    });
    // Engine-only shop in another state has no recorded signal for a tire case.
    expect(recs.map((r) => r.shop.id)).toEqual(["s-pref", "s-tire"]);
    expect(recs[0].reasons).toContain("Preferred by this company.");
    expect(recs[0].uncertainties[0]).toContain("unconfirmed");
    expect(recs[1].reasons.some((r) => r.includes("Recorded Tires service capability"))).toBe(true);
    expect(recs[1].reasons.some((r) => r.includes("Same city and state"))).toBe(true);
    expect(recs[1].phone).toBe("219-555-0100");
    expect(recs[1].hourlyRate).toBe(145);
    expect(recs[1].discountNotes).toBe("Net 30 fleet rate");
  });

  it("never mentions exact distance or travel time", () => {
    const recs = recommendShops({
      shops: [tireShop],
      companyId: "co-1",
      category: "Tires",
      incidentLocation: "Gary, IN",
    });
    const text = recs.flatMap((r) => [...r.reasons, ...r.uncertainties]).join(" ").toLowerCase();
    expect(text).not.toMatch(/miles away|travel time|minutes away|km away|distance of/);
  });

  it("excludes incompatible, blocked, inactive, and unknown-signal shops", () => {
    const recs = recommendShops({
      shops: [
        tireShop,
        blockedShop,
        shop({ id: "s-inactive", name: "Old", services: ["Tires"], status: "Inactive" }),
        noInfoShop,
        shop({ id: "s-weld", name: "Welder", services: ["Welding"], city: "Dallas", state: "TX" }),
      ],
      companyId: "co-1",
      category: "Tires",
      incidentLocation: "Gary, IN",
    });
    expect(recs.map((r) => r.shop.id)).toEqual(["s-tire"]);
  });

  it("shows uncertainty for an unmatched category and handles missing information", () => {
    const recs = recommendShops({
      shops: [shop({ id: "s1", name: "Local", city: "Gary", state: "IN" })],
      companyId: "co-1",
      category: "Refrigerated Unit",
      incidentLocation: "Gary, IN",
    });
    expect(recs).toHaveLength(1);
    expect(recs[0].matchedServices).toEqual([]);
    expect(recs[0].uncertainties[0]).toContain('"Refrigerated Unit"');
    expect(recs[0].phone).toBeUndefined();
    expect(recs[0].hourlyRate).toBeUndefined();
  });

  it("returns an empty list when no recorded signals match", () => {
    const recs = recommendShops({
      shops: [noInfoShop],
      companyId: "co-1",
      category: "Tires",
      incidentLocation: "Gary, IN",
    });
    expect(recs).toEqual([]);
  });

  it("returns no recommendations without a company and limits to three", () => {
    const shops = Array.from({ length: 5 }, (_, i) =>
      shop({ id: `s${i}`, name: `Shop ${i}`, services: ["Tires"], city: "Gary", state: "IN" }),
    );
    expect(recommendShops({ shops, companyId: "", category: "Tires" })).toEqual([]);
    expect(recommendShops({ shops, companyId: "co-1", category: "Tires" })).toHaveLength(3);
  });

  it("isolates preferences and directory records by the shops passed in", () => {
    const orgAShops = [tireShop];
    const orgBShops = [engineShop];
    const prefs = { "s-tire": ["co-a"] };
    const a = recommendShops({ shops: orgAShops, companyId: "co-a", category: "Tires", preferredCompanyIdsByShop: prefs });
    const b = recommendShops({ shops: orgBShops, companyId: "co-a", category: "Tires", preferredCompanyIdsByShop: prefs });
    expect(a.map((r) => r.shop.id)).toEqual(["s-tire"]);
    expect(b.map((r) => r.shop.id)).not.toContain("s-tire");
  });

  it("parses city/state text without inventing a city from a street address", () => {
    expect(parseIncidentLocation("Gary, IN")).toEqual({ city: "Gary", state: "IN" });
    expect(parseIncidentLocation("500 Main St, Gary, Indiana")).toEqual({ city: "Gary", state: "IN" });
    expect(parseIncidentLocation("Gary")).toEqual({ city: "Gary", state: null });
    expect(parseIncidentLocation("I-80 near Gary")).toEqual({ city: null, state: null });
    expect(parseIncidentLocation("")).toEqual({ city: null, state: null });
  });
});
