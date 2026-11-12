import { describe, expect, it } from "vitest";
import type { ComplianceInspection, Vehicle } from "@/types";
import {
  computeComplianceStatus,
  computeDocumentStatus,
  getActiveInspection,
  defaultExpirationFor,
} from "./compliance";

const DAY = 86400000;

function isoInDays(days: number): string {
  return new Date(Date.now() + days * DAY).toISOString();
}

function vehicleWith(inspections: ComplianceInspection[]): Vehicle {
  return {
    id: "v1",
    type: "Truck",
    unitNumber: "101",
    companyId: "c1",
    complianceInspections: inspections,
  } as Vehicle;
}

function record(
  kind: ComplianceInspection["kind"],
  expiresInDays: number,
  extra: Partial<ComplianceInspection> = {},
): ComplianceInspection {
  return {
    id: `${kind}-${expiresInDays}`,
    kind,
    performedDate: isoInDays(-300),
    expirationDate: isoInDays(expiresInDays),
    attachmentIds: [],
    archived: false,
    createdAt: isoInDays(-300),
    ...extra,
  };
}

describe("compliance tracking", () => {
  it("alerts 30 days ahead of a renewal", () => {
    const vehicle = vehicleWith([record("dot", 25)]);
    const state = computeDocumentStatus(vehicle, "dot");
    expect(state.kind).toBe("warning");
    expect(state.daysRemaining).toBeGreaterThan(0);
  });

  it("escalates to critical inside 15 days and expired after the date", () => {
    expect(computeDocumentStatus(vehicleWith([record("dot", 10)]), "dot").kind).toBe("critical");
    expect(computeDocumentStatus(vehicleWith([record("dot", -1)]), "dot").kind).toBe("expired");
    expect(computeDocumentStatus(vehicleWith([record("dot", 120)]), "dot").kind).toBe("valid");
  });

  it("tracks registration and insurance separately from the annual DOT", () => {
    const vehicle = vehicleWith([
      record("dot", 200),
      record("registration", 20),
      record("insurance", 300),
    ]);

    expect(computeDocumentStatus(vehicle, "dot").kind).toBe("valid");
    expect(computeDocumentStatus(vehicle, "registration").kind).toBe("warning");
    expect(computeDocumentStatus(vehicle, "insurance").kind).toBe("valid");

    const summary = computeComplianceStatus(vehicle);
    expect(summary.kind).toBe("warning");
    expect(summary.documents.find((d) => d.docKind === "registration")?.kind).toBe("warning");
  });

  it("reports missing only when no document is on file", () => {
    const empty = computeComplianceStatus(vehicleWith([]));
    expect(empty.kind).toBe("missing");
    expect(empty.documents.every((d) => d.kind === "missing")).toBe(true);
  });

  it("treats legacy records without a kind as the annual DOT", () => {
    const legacy = { ...record(undefined, 40) };
    delete (legacy as { kind?: unknown }).kind;
    const vehicle = vehicleWith([legacy]);

    expect(getActiveInspection(vehicle, "dot")?.id).toBe(legacy.id);
    expect(getActiveInspection(vehicle, "insurance")).toBeNull();
    expect(computeComplianceStatus(vehicle).documents.find((d) => d.docKind === "dot")?.active?.id).toBe(
      legacy.id,
    );
  });

  it("ignores archived records for the active document", () => {
    const vehicle = vehicleWith([
      record("dot", 30, { archived: true }),
      record("dot", 200),
    ]);
    const active = getActiveInspection(vehicle, "dot");
    expect(new Date(active!.expirationDate).getTime()).toBeGreaterThan(Date.now() + 100 * DAY);
  });

  it("defaults an expiration to one year after the performed date", () => {
    const performed = "2026-01-15T00:00:00.000Z";
    expect(defaultExpirationFor(performed)).toBe("2027-01-15T00:00:00.000Z");
  });
});
