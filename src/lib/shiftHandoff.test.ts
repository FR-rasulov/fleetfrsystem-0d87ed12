import { describe, expect, it } from "vitest";
import type { Case, CaseShop, Company, Payment, Vehicle, WorkflowStatus } from "@/types";
import {
  buildHandoffBriefing,
  buildHandoffPrintHtml,
  formatHandoffText,
  type HandoffBriefingInput,
} from "./shiftHandoff";

const statuses: WorkflowStatus[] = [
  { id: "open", name: "Open", color: "#000", order: 0, isFinal: false },
  { id: "waiting", name: "Waiting", color: "#fa0", order: 1, isFinal: false },
  { id: "resolved", name: "Resolved", color: "#0f0", order: 2, isFinal: true },
  { id: "closed", name: "Closed", color: "#00f", order: 3, isFinal: true },
];

const companies: Company[] = [
  { id: "co-1", name: "Acme", state: "IN", supportedPaymentMethods: [], createdAt: "2026-01-01T00:00:00.000Z" },
];

const vehicles: Vehicle[] = [
  { id: "v1", type: "Truck", unitNumber: "WT-101", companyId: "co-1", status: "Breakdown" },
  { id: "v2", type: "Truck", unitNumber: "WT-102", companyId: "co-1", status: "At Shop" },
  {
    id: "v3",
    type: "Truck",
    unitNumber: "WT-103",
    companyId: "co-1",
    status: "Ready",
    complianceInspections: [
      {
        id: "dot3",
        kind: "dot",
        performedDate: "2025-01-01T00:00:00.000Z",
        expirationDate: "2026-01-01T00:00:00.000Z", // expired relative to June 2026
        attachmentIds: [],
        archived: false,
        createdAt: "2025-01-01T00:00:00.000Z",
      },
    ],
  },
];

function c(over: Partial<Case> & { id: string }): Case {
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
    openDate: "2026-06-01T00:00:00.000Z",
    createdAt: "2026-06-01T00:00:00.000Z",
    ...over,
  };
}

const start = "2026-06-15T06:00:00.000Z";
const end = "2026-06-15T18:00:00.000Z";

function baseInput(over: Partial<HandoffBriefingInput> = {}): HandoffBriefingInput {
  return {
    cases: [
      c({ id: "c1", caseNumber: "C-1", vehicleId: "v1", statusId: "waiting" }),
      c({ id: "c2", caseNumber: "C-2", vehicleId: "v3", statusId: "open" }),
      c({ id: "c3", caseNumber: "C-3", vehicleId: "v2", statusId: "resolved", doneDate: "2026-06-15T10:00:00.000Z" }),
      c({ id: "c4", caseNumber: "C-4", vehicleId: "v2", statusId: "closed", doneDate: "2026-06-14T10:00:00.000Z" }),
    ],
    vehicles,
    companies,
    statuses,
    caseShops: [{ id: "cs1", caseId: "c1", shopId: "s1", shopNameSnapshot: "Shop", shopAddressSnapshot: "", createdAt: "2026-06-01T00:00:00.000Z" }] as CaseShop[],
    payments: [
      { id: "p1", caseId: "c3", amount: 500, method: "Card", createdAt: "2026-06-15T11:00:00.000Z" },
      { id: "p2", caseId: "c3", amount: 100, method: "Card", createdAt: "2026-06-14T11:00:00.000Z" },
    ] as Payment[],
    activityLog: [],
    autoSync: {
      enabled: true,
      categoryStatusMap: { Engine: "Breakdown", Tires: "At Shop" },
      releaseStatusName: "Ready",
    },
    vehicleStatuses: ["Ready", "Breakdown", "At Shop"],
    periodStart: start,
    periodEnd: end,
    now: new Date("2026-06-15T18:00:00.000Z"),
    ...over,
  };
}

describe("shift handoff briefing", () => {
  it("groups tested records into critical, action required, in progress, and resolved during period", () => {
    const b = buildHandoffBriefing(baseInput());
    expect(b.entries.some((e) => e.group === "critical" && e.title.includes("WT-101"))).toBe(true);
    expect(b.entries.some((e) => e.group === "critical" && e.title.includes("WT-102"))).toBe(true);
    expect(b.entries.some((e) => e.group === "critical" && e.title.includes("WT-103"))).toBe(true);
    expect(b.entries.some((e) => e.group === "action_required" && e.title.includes("C-2"))).toBe(true);
    expect(b.entries.some((e) => e.group === "in_progress" && e.title.includes("C-1"))).toBe(true);
    expect(b.entries.some((e) => e.group === "resolved" && e.title.includes("C-3"))).toBe(true);
    // C-4 was closed before the period.
    expect(b.entries.some((e) => e.title.includes("C-4"))).toBe(false);
    // Payment inside period included; outside excluded.
    expect(b.entries.filter((e) => e.id.startsWith("resolved-payment"))).toHaveLength(1);
    // Each entry links to a source case or vehicle and explains why.
    for (const e of b.entries) {
      expect(e.link.length).toBeGreaterThan(0);
      expect(e.why.length).toBeGreaterThan(0);
    }
  });

  it("handles exact period boundaries inclusively", () => {
    const atStart = buildHandoffBriefing(
      baseInput({
        cases: [c({ id: "c9", caseNumber: "C-9", statusId: "resolved", doneDate: start })],
        payments: [],
      }),
    );
    const atEnd = buildHandoffBriefing(
      baseInput({
        cases: [c({ id: "c9", caseNumber: "C-9", statusId: "resolved", doneDate: end })],
        payments: [],
      }),
    );
    expect(atStart.entries.some((e) => e.id === "resolved-case-c9")).toBe(true);
    expect(atEnd.entries.some((e) => e.id === "resolved-case-c9")).toBe(true);
  });

  it("never invents an awaiting approval state", () => {
    const b = buildHandoffBriefing(baseInput({ statuses: [...statuses, { id: "hold", name: "Waiting", color: "#000", order: 4, isFinal: false }] }));
    expect(JSON.stringify(b)).not.toMatch(/awaiting approval/i);
  });

  it("keeps published snapshot data stable when source records change later", () => {
    const input = baseInput();
    const briefing = buildHandoffBriefing(input);
    const frozen = JSON.parse(JSON.stringify(briefing));
    input.cases[0].statusId = "resolved";
    input.cases[0].caseNumber = "CHANGED";
    input.vehicles[0].status = "Ready";
    expect(JSON.parse(JSON.stringify(briefing))).toEqual(frozen);
    expect(frozen.entries.some((e: any) => e.title.includes("CHANGED"))).toBe(false);
  });

  it("formats copy text with period, time zone, notes, sections, and entry reasons", () => {
    const briefing = buildHandoffBriefing(baseInput());
    const text = formatHandoffText(briefing, {
      notes: "Watch WT-101",
      author: "Dana",
      publishedAt: end,
      acknowledgedBy: { name: "Lee", at: "2026-06-15T18:05:00.000Z" },
    });
    expect(text).toContain("DISPATCH SHIFT HANDOFF");
    expect(text).toContain(`Time zone: ${briefing.timeZone}`);
    expect(text).toContain("Watch WT-101");
    expect(text).toContain("Critical");
    expect(text).toContain("Why:");
    expect(text).toContain("Acknowledged by: Lee");
  });

  it("builds escaped print HTML for the saved briefing", () => {
    const briefing = buildHandoffBriefing(baseInput());
    const html = buildHandoffPrintHtml(briefing, {
      notes: "<script>alert(1)</script>",
      author: "Dana",
      brandingName: "Acme Logistics",
    });
    expect(html).toContain("Acme Logistics");
    expect(html).toContain("Critical");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
