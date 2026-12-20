import { describe, expect, it } from "vitest";
import type { ComplianceInspection, Vehicle } from "@/types";
import { computeServiceReminders } from "./serviceReminders";

const NOW = new Date("2026-06-15T12:00:00.000Z");

function daysFromNow(days: number): string {
  return new Date(NOW.getTime() + days * 86400000).toISOString();
}

function vehicle(over: Partial<Vehicle> = {}): Vehicle {
  return {
    id: "v1",
    type: "Truck",
    unitNumber: "101",
    companyId: "c1",
    maintenanceEnabled: true,
    currentMileage: 412500,
    currentMileageDate: NOW.toISOString(),
    oilChangeInterval: 25000,
    lastOilChangeMileage: 387500, // next at 412500
    complianceInspections: [],
    ...over,
  };
}

function dot(expiresInDays: number, extra: Partial<ComplianceInspection> = {}): ComplianceInspection {
  return {
    id: "dot-1",
    kind: "dot",
    performedDate: daysFromNow(-300),
    expirationDate: daysFromNow(expiresInDays),
    attachmentIds: [],
    archived: false,
    createdAt: daysFromNow(-300),
    ...extra,
  };
}

describe("PM reminders", () => {
  it("applies the 500-mile default threshold at exact boundaries", () => {
    const at500 = computeServiceReminders(vehicle({ currentMileage: 412000 }), { now: NOW });
    expect(at500.pm?.state).toBe("due_soon");
    expect(at500.pm?.remainingMiles).toBe(500);

    const at501 = computeServiceReminders(vehicle({ currentMileage: 411999 }), { now: NOW });
    expect(at501.pm).toBeNull();

    const dueNow = computeServiceReminders(vehicle({ currentMileage: 412500 }), { now: NOW });
    expect(dueNow.pm?.state).toBe("due_now");
    expect(dueNow.pm?.remainingMiles).toBe(0);

    const overdue = computeServiceReminders(vehicle({ currentMileage: 412501 }), { now: NOW });
    expect(overdue.pm?.state).toBe("overdue");
    expect(overdue.pm?.remainingMiles).toBe(-1);
  });

  it("uses a custom PM threshold when provided", () => {
    const res = computeServiceReminders(vehicle({ currentMileage: 412000 }), {
      now: NOW,
      pmThresholdMiles: 400,
    });
    expect(res.pm).toBeNull();
  });

  it("flags missing mileage baseline or odometer date as Missing Information, never safe", () => {
    const noBaseline = computeServiceReminders(vehicle({ lastOilChangeMileage: undefined }), { now: NOW });
    expect(noBaseline.pm?.state).toBe("missing");
    expect(noBaseline.pm?.detail).toContain("cannot be confirmed");

    const noDate = computeServiceReminders(vehicle({ currentMileageDate: undefined }), { now: NOW });
    expect(noDate.pm?.state).toBe("missing");
  });

  it("treats stale mileage as Missing Information instead of safe", () => {
    const stale = computeServiceReminders(
      vehicle({
        // Remaining miles would look healthy, but the reading is 31 days old.
        currentMileage: 390000,
        currentMileageDate: daysFromNow(-31),
      }),
      { now: NOW },
    );
    expect(stale.pm?.state).toBe("missing");
    expect(stale.pm?.summary).toContain("stale");

    const fresh = computeServiceReminders(
      vehicle({ currentMileage: 390000, currentMileageDate: daysFromNow(-30) }),
      { now: NOW },
    );
    expect(fresh.pm).toBeNull();
  });

  it("returns no PM reminder when maintenance tracking is disabled", () => {
    const res = computeServiceReminders(vehicle({ maintenanceEnabled: false }), { now: NOW });
    expect(res.pm).toBeNull();
  });
});

describe("annual DOT reminders", () => {
  it("applies the 30-day default threshold at exact boundaries", () => {
    const at30 = computeServiceReminders(vehicle({ complianceInspections: [dot(30)] }), { now: NOW });
    expect(at30.dot?.state).toBe("due_soon");
    expect(at30.dot?.remainingDays).toBe(30);

    const at31 = computeServiceReminders(vehicle({ complianceInspections: [dot(31)] }), { now: NOW });
    expect(at31.dot).toBeNull();

    const dueNow = computeServiceReminders(vehicle({ complianceInspections: [dot(0)] }), { now: NOW });
    expect(dueNow.dot?.state).toBe("due_now");

    const overdue = computeServiceReminders(vehicle({ complianceInspections: [dot(-1)] }), { now: NOW });
    expect(overdue.dot?.state).toBe("overdue");
    expect(overdue.dot?.remainingDays).toBe(-1);
  });

  it("uses the expiry date, not the completion date", () => {
    const res = computeServiceReminders(
      vehicle({
        complianceInspections: [
          dot(14, { performedDate: daysFromNow(-351), expirationDate: daysFromNow(14) }),
        ],
      }),
      { now: NOW },
    );
    expect(res.dot?.state).toBe("due_soon");
    expect(res.dot?.remainingDays).toBe(14);
    expect(res.dot?.sourceDate).toBe(daysFromNow(14));
    expect(res.dot?.sourceLabel).toContain("due/expiry");
  });

  it("reports missing inspection or missing due date as Missing Information", () => {
    const none = computeServiceReminders(vehicle({ complianceInspections: [] }), { now: NOW });
    expect(none.dot?.state).toBe("missing");
    expect(none.dot?.summary).toContain("No annual DOT inspection");

    const noExpiry = computeServiceReminders(
      vehicle({ complianceInspections: [dot(1, { expirationDate: "" })] }),
      { now: NOW },
    );
    expect(noExpiry.dot?.state).toBe("missing");
  });

  it("honors a custom DOT threshold", () => {
    const res = computeServiceReminders(vehicle({ complianceInspections: [dot(14)] }), {
      now: NOW,
      dotThresholdDays: 10,
    });
    expect(res.dot).toBeNull();
  });

  it("computes both reminders together for the example unit", () => {
    const res = computeServiceReminders(
      vehicle({
        currentMileage: 412820,
        lastOilChangeMileage: 388000, // next 413000 -> 180 remaining
        complianceInspections: [dot(14)],
      }),
      { now: NOW },
    );
    expect(res.pm?.state).toBe("due_soon");
    expect(res.pm?.remainingMiles).toBe(180);
    expect(res.dot?.state).toBe("due_soon");
    expect(res.dot?.remainingDays).toBe(14);
  });
});
