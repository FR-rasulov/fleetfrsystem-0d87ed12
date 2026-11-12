import { describe, expect, it } from "vitest";
import {
  DEFAULT_INSPECTION_POINTS,
  inspectionCheckKey,
  pmItemRemaining,
  type PmItem,
} from "./fleetExtras";

const DAY = 86400000;

function daysFromNow(days: number): string {
  return new Date(Date.now() + days * DAY).toISOString();
}

describe("scheduled PM items", () => {
  it("computes remaining miles from the last service reading", () => {
    const item: PmItem = {
      id: "pm1",
      type: "Brakes",
      intervalMiles: 25000,
      lastServiceMileage: 100000,
    };
    expect(pmItemRemaining(item, 120000).miles).toBe(5000);
    expect(pmItemRemaining(item, 126000).miles).toBe(-1000);
  });

  it("computes remaining days for time-based items", () => {
    const item: PmItem = {
      id: "pm2",
      type: "Coolant",
      intervalDays: 30,
      lastServiceDate: daysFromNow(-20),
    };
    expect(pmItemRemaining(item, 1000).days).toBe(10);
  });

  it("returns null when the item has no interval configured", () => {
    const rem = pmItemRemaining({ id: "pm3", type: "Other" }, 1000);
    expect(rem.miles).toBeNull();
    expect(rem.days).toBeNull();
  });

  it("keeps one checklist per vehicle week", () => {
    expect(inspectionCheckKey("veh-1", "2026-11-09")).toBe("veh-1::2026-11-09");
    expect(DEFAULT_INSPECTION_POINTS.length).toBeGreaterThan(5);
  });
});
