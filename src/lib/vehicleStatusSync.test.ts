import { describe, expect, it } from "vitest";
import type { Case, Vehicle, WorkflowStatus } from "@/types";
import {
  DEFAULT_AUTO_STATUS_SYNC,
  evaluateReleaseEligibility,
  groundingStatuses,
  mappedStatusForCategory,
  normalizeAutoStatusSync,
  resolveReleaseStatus,
  type AutoStatusSyncConfig,
} from "./vehicleStatusSync";

const statuses: WorkflowStatus[] = [
  { id: "open", name: "Open", color: "#000", order: 0, isFinal: false },
  { id: "resolved", name: "Resolved", color: "#0f0", order: 1, isFinal: true },
  { id: "closed", name: "Closed", color: "#00f", order: 2, isFinal: true },
];

const config: AutoStatusSyncConfig = {
  enabled: true,
  categoryStatusMap: { Engine: "Breakdown", Tires: "At Shop", Brakes: "At Shop" },
  releaseStatusName: "Ready",
};

const vehicleStatuses = ["Ready", "Breakdown", "At Shop", "Yard"];

function makeCase(over: Partial<Case> & { id: string }): Case {
  return {
    caseNumber: over.id,
    companyId: "co-1",
    vehicleId: "v1",
    driverName: "Driver",
    category: "Engine",
    issueDescription: "Issue",
    statusId: "open",
    attachments: [],
    serviceStops: [],
    openDate: "2026-01-01T00:00:00.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

function makeVehicle(over: Partial<Vehicle> & { id: string }): Vehicle {
  return {
    type: "Truck",
    unitNumber: "101",
    companyId: "co-1",
    ...over,
  };
}

describe("auto vehicle status sync rules", () => {
  it("defaults to OFF and normalizes partial config", () => {
    expect(DEFAULT_AUTO_STATUS_SYNC.enabled).toBe(false);
    expect(normalizeAutoStatusSync(undefined).enabled).toBe(false);
    expect(normalizeAutoStatusSync({ enabled: "yes" } as any).enabled).toBe(false);
    expect(normalizeAutoStatusSync({ categoryStatusMap: { Engine: "Breakdown" } }).categoryStatusMap).toEqual({
      Engine: "Breakdown",
    });
  });

  it("maps only configured categories to configured vehicle statuses", () => {
    expect(mappedStatusForCategory(config, "Engine", vehicleStatuses)).toBe("Breakdown");
    expect(mappedStatusForCategory(config, "Other", vehicleStatuses)).toBeNull();
    expect(mappedStatusForCategory({ ...config, categoryStatusMap: { Engine: "Ghost" } }, "Engine", vehicleStatuses)).toBeNull();
  });

  it("uses the configured release status and does not assume Active exists", () => {
    expect(resolveReleaseStatus(config, vehicleStatuses)).toBe("Ready");
    expect(resolveReleaseStatus({ ...config, releaseStatusName: "" }, ["Yard", "At Shop"])).toBeNull();
    expect(resolveReleaseStatus({ ...config, releaseStatusName: "" }, ["Yard", "Active"])).toBe("Active");
    expect(groundingStatuses(config, vehicleStatuses).sort()).toEqual(["At Shop", "Breakdown"]);
  });

  it("offers release when a mapped case becomes final and no other grounding case is open", () => {
    const finalCase = makeCase({ id: "c1", statusId: "resolved", vehicleId: "v1" });
    const result = evaluateReleaseEligibility({
      caseItem: finalCase,
      cases: [finalCase],
      vehicles: [makeVehicle({ id: "v1", status: "Breakdown" })],
      statuses,
      config,
      vehicleStatuses,
    });
    expect(result.offer).toBe(true);
    expect(result.releaseStatus).toBe("Ready");
    expect(result.blockers).toEqual([]);
  });

  it("does not auto-change or offer release when the toggle is OFF", () => {
    const off = { ...config, enabled: false };
    const finalCase = makeCase({ id: "c1", statusId: "resolved" });
    const result = evaluateReleaseEligibility({
      caseItem: finalCase,
      cases: [finalCase],
      vehicles: [makeVehicle({ id: "v1", status: "Breakdown" })],
      statuses,
      config: off,
      vehicleStatuses,
    });
    expect(result.offer).toBe(false);
    expect(result.reason).toContain("off");
  });

  it("blocks release when another unresolved grounding case affects the same unit", () => {
    const finalCase = makeCase({ id: "c1", caseNumber: "C-1", statusId: "closed" });
    const other = makeCase({ id: "c2", caseNumber: "C-2", category: "Brakes", statusId: "open" });
    const unrelatedOpen = makeCase({ id: "c3", caseNumber: "C-3", category: "Other", statusId: "open" });
    const closedCase = makeCase({ id: "c4", caseNumber: "C-4", category: "Engine", statusId: "resolved" });
    const result = evaluateReleaseEligibility({
      caseItem: finalCase,
      cases: [finalCase, other, unrelatedOpen, closedCase],
      vehicles: [makeVehicle({ id: "v1", status: "At Shop" })],
      statuses,
      config,
      vehicleStatuses,
    });
    expect(result.offer).toBe(false);
    expect(result.blockers).toEqual([{ id: "c2", caseNumber: "C-2" }]);
    expect(result.reason).toContain("C-2");
  });

  it("does not treat a case on another unit or an unmapped category as a blocker", () => {
    const finalCase = makeCase({ id: "c1", statusId: "resolved" });
    const otherUnit = makeCase({ id: "c2", vehicleId: "v2", statusId: "open" });
    const unmapped = makeCase({ id: "c3", category: "Other", statusId: "open" });
    const result = evaluateReleaseEligibility({
      caseItem: finalCase,
      cases: [finalCase, otherUnit, unmapped],
      vehicles: [makeVehicle({ id: "v1", status: "Breakdown" }), makeVehicle({ id: "v2", status: "Breakdown" })],
      statuses,
      config,
      vehicleStatuses,
    });
    expect(result.offer).toBe(true);
  });

  it("does not offer release for non-final cases or when vehicle is already released", () => {
    const openCase = makeCase({ id: "c1", statusId: "open" });
    const nonFinal = evaluateReleaseEligibility({
      caseItem: openCase,
      cases: [openCase],
      vehicles: [makeVehicle({ id: "v1", status: "Breakdown" })],
      statuses,
      config,
      vehicleStatuses,
    });
    expect(nonFinal.offer).toBe(false);

    const finalCase = makeCase({ id: "c1", statusId: "resolved" });
    const already = evaluateReleaseEligibility({
      caseItem: finalCase,
      cases: [finalCase],
      vehicles: [makeVehicle({ id: "v1", status: "Ready" })],
      statuses,
      config,
      vehicleStatuses,
    });
    expect(already.offer).toBe(false);
  });

  it("does not invent a release status when none is configured", () => {
    const finalCase = makeCase({ id: "c1", statusId: "resolved" });
    const result = evaluateReleaseEligibility({
      caseItem: finalCase,
      cases: [finalCase],
      vehicles: [makeVehicle({ id: "v1", status: "Breakdown" })],
      statuses,
      config: { ...config, releaseStatusName: "" },
      vehicleStatuses: ["Breakdown", "At Shop", "Yard"],
    });
    expect(resolveReleaseStatus({ ...config, releaseStatusName: "" }, ["Breakdown", "Yard"])).toBeNull();
    expect(result.offer).toBe(false);
  });
});
