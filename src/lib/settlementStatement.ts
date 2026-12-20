import type { Case, Company, Payment, Vehicle } from "@/types";
import type { PaymentBreakdown } from "@/lib/fleetExtras";
import { neutralizeFormula } from "@/lib/csvSafe";

export interface SettlementLine {
  id: string;
  label: string;
  detail: string;
  amount: number;
}

export interface SettlementStatement {
  generatedAt: string;
  caseId: string;
  caseNumber: string;
  companyName: string;
  unitLabel: string;
  vin?: string;
  openDate: string;
  doneDate?: string;
  statusLabel: string;
  eligibility: "draft" | "final";
  draftReasons: string[];
  charges: SettlementLine[];
  payments: SettlementLine[];
  reimbursements: SettlementLine[];
  costSplit: { label: string; amount: number }[];
  totals: {
    charges: number;
    payments: number;
    reimbursements: number;
    remaining: number;
    savings: number;
  };
  responsibility: {
    party?: string;
    resolution?: string;
    outcome?: string;
    unallocated: boolean;
  };
  notes: string[];
}

export function roundMoney(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function money(n: number): string {
  return roundMoney(n).toFixed(2);
}

export interface BuildSettlementArgs {
  caseItem: Case;
  company?: Company;
  vehicle?: Vehicle;
  payments: Payment[];
  breakdowns: Record<string, PaymentBreakdown>;
  statusLabel: string;
  isFinal: boolean;
  resolutionName?: string;
  outcomeName?: string;
  generatedAt?: string;
}

/**
 * Build the internal case settlement statement from existing recorded finance
 * data. Charges, payments, reimbursements and responsibility are separated so
 * nothing is counted twice. No financial record is modified.
 */
export function buildSettlementStatement(args: BuildSettlementArgs): SettlementStatement {
  const {
    caseItem,
    company,
    vehicle,
    payments,
    breakdowns,
    statusLabel,
    isFinal,
    resolutionName,
    outcomeName,
  } = args;

  const charges: SettlementLine[] = [];
  const paymentLines: SettlementLine[] = [];
  const draftReasons: string[] = [];
  let chargesTotal = 0;
  let paymentsTotal = 0;
  let savingsTotal = 0;
  let missingOriginalCount = 0;
  let missingPaidCount = 0;

  for (const p of payments) {
    const paid = roundMoney(Number(p.paidAmount ?? p.amount) || 0);
    const charge = roundMoney(
      Number(p.originalAmount ?? (p.paidAmount != null ? p.paidAmount : p.amount)) || 0,
    );
    const savings = roundMoney(
      p.savingsAmount != null
        ? Number(p.savingsAmount)
        : p.originalAmount != null
          ? Math.max(0, charge - paid)
          : 0,
    );
    const date = p.createdAt ? p.createdAt.slice(0, 10) : "date not recorded";
    const ref = `Payment record ${p.id.slice(0, 8)}`;

    charges.push({
      id: `charge-${p.id}`,
      label: `Recorded charge — ${p.method || "method not recorded"}`,
      detail: `${ref} · ${date}${p.originalAmount == null ? " · original charge not separately recorded" : ""}`,
      amount: charge,
    });
    paymentLines.push({
      id: `payment-${p.id}`,
      label: `Payment — ${p.method || "method not recorded"}`,
      detail: `${ref} · ${date}${savings > 0 ? ` · recorded savings $${money(savings)}` : ""}`,
      amount: paid,
    });
    chargesTotal += charge;
    paymentsTotal += paid;
    savingsTotal += savings;
    if (p.originalAmount == null) missingOriginalCount++;
    if (p.originalAmount != null && p.paidAmount == null) missingPaidCount++;
  }

  chargesTotal = roundMoney(chargesTotal);
  paymentsTotal = roundMoney(paymentsTotal);
  savingsTotal = roundMoney(savingsTotal);
  const reimbursements: SettlementLine[] = [];
  const reimbursementsTotal = 0;
  const remaining = roundMoney(chargesTotal - paymentsTotal - reimbursementsTotal);

  // Cost split is informational only — never added to totals.
  const splitTotals: Record<"parts" | "labor" | "towing" | "other", number | null> = {
    parts: null,
    labor: null,
    towing: null,
    other: null,
  };
  for (const p of payments) {
    const b = breakdowns[p.id];
    if (!b) continue;
    for (const key of ["parts", "labor", "towing", "other"] as const) {
      if (b[key] != null && Number.isFinite(Number(b[key]))) {
        splitTotals[key] = roundMoney((splitTotals[key] ?? 0) + Number(b[key]));
      }
    }
  }
  const splitLabels: Record<typeof splitTotals extends Record<infer K, unknown> ? K : never, string> = {
    parts: "Parts",
    labor: "Labor",
    towing: "Towing",
    other: "Other",
  };
  const costSplit = (Object.keys(splitTotals) as (keyof typeof splitTotals)[])
    .filter((k) => splitTotals[k] != null)
    .map((k) => ({ label: splitLabels[k], amount: splitTotals[k] as number }));

  const party = caseItem.responsibleParty?.trim() || undefined;
  const unallocated = !party;

  if (!isFinal) draftReasons.push(`Case status "${statusLabel}" is not a final status.`);
  if (chargesTotal <= 0 && paymentsTotal <= 0) draftReasons.push("No charges or payments are recorded.");
  if (unallocated) draftReasons.push("Responsible party is not recorded — responsibility is unallocated.");
  if (missingOriginalCount > 0) {
    draftReasons.push(
      `${missingOriginalCount} payment record${missingOriginalCount === 1 ? "" : "s"} have no separately recorded original charge; the payment amount is shown as the charge.`,
    );
  }
  if (missingPaidCount > 0) {
    draftReasons.push(
      `${missingPaidCount} payment record${missingPaidCount === 1 ? "" : "s"} have a recorded charge but no recorded paid amount.`,
    );
  }
  if (payments.length === 0 && chargesTotal > 0) draftReasons.push("No payments are recorded against the charges.");

  const notes = [
    "Internal case settlement statement. Not a vendor invoice and not proof of payment.",
    "Built from recorded case, payment, and cost-split records. Generating or exporting this statement does not change any financial record.",
    "No reimbursement records are stored in the current financial model.",
    "Cost split lines are informational and are not added to the totals.",
  ];

  return {
    generatedAt: args.generatedAt ?? new Date().toISOString(),
    caseId: caseItem.id,
    caseNumber: caseItem.caseNumber,
    companyName: company?.name || "Unknown company",
    unitLabel: vehicle ? `${vehicle.type} ${vehicle.unitNumber}` : "—",
    vin: vehicle?.vin || undefined,
    openDate: caseItem.openDate,
    doneDate: caseItem.doneDate,
    statusLabel,
    eligibility: draftReasons.length ? "draft" : "final",
    draftReasons,
    charges,
    payments: paymentLines,
    reimbursements,
    costSplit,
    totals: {
      charges: chargesTotal,
      payments: paymentsTotal,
      reimbursements: reimbursementsTotal,
      remaining,
      savings: savingsTotal,
    },
    responsibility: {
      party,
      resolution: resolutionName,
      outcome: outcomeName,
      unallocated,
    },
    notes,
  };
}

function csvCell(value: string | number): string {
  const raw = typeof value === "number" ? money(value) : String(value ?? "");
  const safe = neutralizeFormula(raw);
  return `"${safe.replace(/"/g, '""')}"`;
}

/** CSV export with formula-injection protection on every cell. */
export function buildSettlementCsv(statement: SettlementStatement, brandingName: string): string {
  const rows: (string | number)[][] = [];
  rows.push(["Internal Case Settlement Statement"]);
  rows.push(["Branding", brandingName]);
  rows.push(["Eligibility", statement.eligibility === "final" ? "Final" : "Draft"]);
  rows.push(["Case #", statement.caseNumber]);
  rows.push(["Company", statement.companyName]);
  rows.push(["Unit", statement.unitLabel]);
  rows.push(["VIN", statement.vin || "Not recorded"]);
  rows.push(["Case opened", statement.openDate]);
  rows.push(["Case closed", statement.doneDate || "Not closed"]);
  rows.push(["Case status", statement.statusLabel]);
  rows.push(["Generated at", statement.generatedAt]);
  rows.push([]);
  rows.push(["Section", "Label", "Detail", "Amount"]);
  for (const c of statement.charges) rows.push(["Charges", c.label, c.detail, c.amount]);
  for (const p of statement.payments) rows.push(["Payments", p.label, p.detail, p.amount]);
  if (statement.reimbursements.length === 0) {
    rows.push(["Reimbursements", "None recorded", "No reimbursement records in the financial model", 0]);
  } else {
    for (const r of statement.reimbursements) rows.push(["Reimbursements", r.label, r.detail, r.amount]);
  }
  for (const s of statement.costSplit) {
    rows.push(["Cost split (informational)", s.label, "Not added to totals", s.amount]);
  }
  rows.push(["Totals", "Recorded charges", "", statement.totals.charges]);
  rows.push(["Totals", "Recorded payments", "", statement.totals.payments]);
  rows.push(["Totals", "Recorded reimbursements", "", statement.totals.reimbursements]);
  rows.push(["Totals", "Remaining balance", "", statement.totals.remaining]);
  rows.push(["Totals", "Recorded savings", "", statement.totals.savings]);
  rows.push(["Responsibility", "Responsible party", statement.responsibility.party || "Unallocated", ""]);
  rows.push(["Responsibility", "Resolution method", statement.responsibility.resolution || "Not recorded", ""]);
  rows.push(["Responsibility", "Operational outcome", statement.responsibility.outcome || "Not recorded", ""]);
  rows.push([]);
  for (const r of statement.draftReasons) rows.push(["Draft reason", r]);
  for (const n of statement.notes) rows.push(["Note", n]);
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}
