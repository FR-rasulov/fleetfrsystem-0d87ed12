import { describe, expect, it } from "vitest";
import type { Case, Payment } from "@/types";
import { buildSettlementCsv, buildSettlementStatement, roundMoney } from "./settlementStatement";

const caseItem: Case = {
  id: "case-1",
  caseNumber: "2407#1",
  companyId: "co-1",
  vehicleId: "v1",
  driverName: "Driver",
  category: "Engine",
  issueDescription: "Issue",
  statusId: "resolved",
  responsibleParty: "Company",
  attachments: [],
  serviceStops: [],
  openDate: "2026-06-01T00:00:00.000Z",
  doneDate: "2026-06-05T00:00:00.000Z",
  createdAt: "2026-06-01T00:00:00.000Z",
};

function pay(over: Partial<Payment> & { id: string }): Payment {
  return {
    caseId: "case-1",
    amount: 0,
    method: "Card",
    createdAt: "2026-06-02T00:00:00.000Z",
    ...over,
  };
}

function build(over: Partial<Parameters<typeof buildSettlementStatement>[0]> = {}) {
  return buildSettlementStatement({
    caseItem,
    company: { id: "co-1", name: "Acme", state: "IN", supportedPaymentMethods: [], createdAt: "2026-01-01T00:00:00.000Z" },
    vehicle: { id: "v1", type: "Truck", unitNumber: "WT-101", companyId: "co-1", vin: "1HGCM82633A004352" },
    payments: [pay({ id: "p1", amount: 900, originalAmount: 1250, paidAmount: 900 })],
    breakdowns: {},
    statusLabel: "Resolved",
    isFinal: true,
    resolutionName: "EFS",
    outcomeName: "Planned at Yard",
    generatedAt: "2026-06-06T00:00:00.000Z",
    ...over,
  });
}

describe("settlement statement", () => {
  it("shows the recorded $1,250 charge, $900 payment, and $350 remaining balance", () => {
    const s = build();
    expect(s.totals.charges).toBe(1250);
    expect(s.totals.payments).toBe(900);
    expect(s.totals.remaining).toBe(350);
    expect(s.totals.savings).toBe(350);
    expect(s.eligibility).toBe("final");
    expect(s.charges).toHaveLength(1);
    expect(s.payments).toHaveLength(1);
    expect(s.caseNumber).toBe("2407#1");
    expect(s.vin).toBe("1HGCM82633A004352");
  });

  it("sums partial payments and does not double-count charges or reimbursements", () => {
    const s = build({
      payments: [
        pay({ id: "p1", amount: 500, originalAmount: 1250, paidAmount: 500 }),
        pay({ id: "p2", amount: 400, originalAmount: 0, paidAmount: 400 }),
      ],
    });
    // p1 charge 1250 + p2 charge 400 (original 0 recorded) = 1650; payments 900; remaining 750
    expect(s.totals.payments).toBe(900);
    expect(s.totals.remaining).toBe(roundMoney(s.totals.charges - s.totals.payments - s.totals.reimbursements));
    expect(s.reimbursements).toEqual([]);
    expect(s.totals.reimbursements).toBe(0);
  });

  it("keeps cost split informational and out of totals", () => {
    const withSplit = build({ breakdowns: { p1: { parts: 300, labor: 600 } } });
    const without = build();
    expect(withSplit.costSplit).toEqual([
      { label: "Parts", amount: 300 },
      { label: "Labor", amount: 600 },
    ]);
    expect(withSplit.totals).toEqual(without.totals);
  });

  it("labels unresolved cases and missing allocations as Draft with reasons", () => {
    const openCase = build({ isFinal: false, statusLabel: "Open" });
    expect(openCase.eligibility).toBe("draft");
    expect(openCase.draftReasons.join(" ")).toContain("not a final status");

    const unallocated = build({ caseItem: { ...caseItem, responsibleParty: undefined } });
    expect(unallocated.eligibility).toBe("draft");
    expect(unallocated.responsibility.unallocated).toBe(true);
    expect(unallocated.draftReasons.join(" ")).toContain("Responsible party is not recorded");

    const missingOriginal = build({ payments: [pay({ id: "p1", amount: 900 })] });
    expect(missingOriginal.eligibility).toBe("draft");
    expect(missingOriginal.draftReasons.join(" ")).toContain("no separately recorded original charge");

    const empty = build({ payments: [] });
    expect(empty.eligibility).toBe("draft");
  });

  it("preserves currency precision with existing rounding rules", () => {
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    const s = build({
      payments: [
        pay({ id: "p1", amount: 10.005, originalAmount: 10.005, paidAmount: 10.005 }),
        pay({ id: "p2", amount: 10.005, originalAmount: 10.005, paidAmount: 10.005 }),
      ],
    });
    // Each 10.005 rounds to 10.01 before summing.
    expect(s.totals.charges).toBe(20.02);
    expect(s.totals.remaining).toBe(0);
  });

  it("neutralizes spreadsheet formulas and includes branding in CSV", () => {
    const s = build({
      caseItem: { ...caseItem, caseNumber: "=1+1", responsibleParty: "+SUM(A1)" },
      company: { id: "co-1", name: "@EvilCorp", state: "IN", supportedPaymentMethods: [], createdAt: "2026-01-01T00:00:00.000Z" },
    });
    const csv = buildSettlementCsv(s, "=Acme Brand");
    expect(csv).toContain("\"Internal Case Settlement Statement\"");
    expect(csv).toContain("'=Acme Brand");
    expect(csv).toContain("'@EvilCorp");
    expect(csv).toContain("'+SUM(A1)");
    expect(csv).toContain("'=1+1");
    expect(csv).not.toMatch(/,"[=+@]/);
    expect(csv).toContain("Not a vendor invoice");
    expect(csv).toContain("350.00");
  });
});
