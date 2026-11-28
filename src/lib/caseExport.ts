import { neutralizeFormula } from './csvSafe';
import type { ReportConfig } from "./exportReport";
import { buildReportWorkbook, downloadWorkbook } from "./exportReport";
import { format } from "date-fns";

interface ExportCaseRow {
  caseNumber: string;
  vehicleUnitNumber: string;
  vehicleModel: string;
  vehicleYear: number | string;
  vin: string;
  driver: string;
  company: string;
  issueDescription: string;
  category: string;
  address: string;
  responsibleParty: string;
  status: string;
  paidAmount: number;
  savedAmount: number;
  /** Cost split for client billing. */
  partsAmount: number;
  laborAmount: number;
  towingAmount: number;
  otherAmount: number;
  dateCreated: string;
}

interface FilterState {
  companyFilter: string;
  companyName?: string;
  statusFilter: string;
  statusName?: string;
  search: string;
}

/**
 * Generate a meaningful filename based on active filters.
 *
 * Examples:
 *   Cases_2026-06-15.xlsx
 *   Cases_Rooks_2026-06-15.xlsx
 *   Cases_Open_2026-06-15.xlsx
 *   Cases_Rooks_Open_2026-06-15.xlsx
 */
function buildFilename(filters: FilterState): string {
  const dateStr = format(new Date(), "yyyy-MM-dd");
  const parts: string[] = ["Cases"];

  if (filters.companyName) {
    // Sanitize company name for filename (remove special chars)
    const safe = filters.companyName.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 30);
    parts.push(safe);
  }

  if (filters.statusName) {
    parts.push(filters.statusName.replace(/\s+/g, "_"));
  }

  parts.push(dateStr);
  return `${parts.join("_")}.xlsx`;
}

// ── Status color definitions for Cases ──
// Cases don't have PM/compliance, but the status column can still be color-coded.
// We provide per-status colors via the caller.

/**
 * Export the currently filtered cases to a professionally formatted .xlsx report.
 * Triggers a browser file download.
 */
export async function exportCasesToExcel(
  filteredCases: ExportCaseRow[],
  filters: FilterState,
  statusCounts: { name: string; count: number }[],
  totalPaid: number,
  totalSaved: number,
  creatorName?: string,
): Promise<void> {
  if (filteredCases.length === 0) {
    return;
  }

  // Build filter list for the report header
  const reportFilters: { label: string; value: string }[] = [];
  if (filters.companyName) reportFilters.push({ label: "Company Filter", value: filters.companyName });
  if (filters.statusName) reportFilters.push({ label: "Status Filter", value: filters.statusName });
  if (filters.search) reportFilters.push({ label: "Search", value: filters.search });

  // Build summary metrics
  const summary: { label: string; value: string | number }[] = [
    { label: "Total Records", value: filteredCases.length },
  ];
  for (const sc of statusCounts) {
    summary.push({ label: sc.name, value: sc.count });
  }
  summary.push({ label: "Total Paid", value: totalPaid });
  summary.push({ label: "Total Saved", value: totalSaved });

  const headers = CASE_EXPORT_HEADERS;
  const rows = buildCaseTableRows(filteredCases);

  const filename = buildFilename(filters);

  const config: ReportConfig = {
    title: "Cases Report",
    creatorName,
    sheetName: "Cases",
    filename,
    filters: reportFilters,
    summary,
    headers,
    rows,
    statusColumnIndexes: [11], // Status column is index 11 (0-based)
    currencyColumnIndexes: [12, 13], // Paid Amount, Saved Amount
  };

  try {
    const wb = await buildReportWorkbook(config);
    await downloadWorkbook(wb, filename);
  } catch (err) {
    console.warn("Styled Excel export failed, falling back to basic export:", err);
    // Fallback to basic XLSX export
    await fallbackExport(rows, headers, filename);
  }
}

// ── Shared table shape (Excel / CSV / PDF) ──

const CASE_EXPORT_HEADERS = [
  "Case #",
  "Vehicle Unit #",
  "Vehicle Model",
  "Vehicle Year",
  "VIN",
  "Driver",
  "Company",
  "Issue Description",
  "Category",
  "Address",
  "Responsible Party",
  "Status",
  "Paid Amount",
  "Saved Amount",
  "Parts",
  "Labor",
  "Towing",
  "Other",
  "Date Created",
];

/** Column indexes that hold money, used for currency formatting in every format. */
const CASE_CURRENCY_COLUMNS = [12, 13, 14, 15, 16, 17];
const CASE_STATUS_COLUMN = 11;

function buildCaseTableRows(
  filteredCases: ExportCaseRow[],
): (string | number | null | undefined)[][] {
  return filteredCases.map((c) => [
    c.caseNumber,
    c.vehicleUnitNumber || "—",
    c.vehicleModel || "—",
    c.vehicleYear ?? "—",
    c.vin || "—",
    c.driver || "—",
    c.company || "—",
    c.issueDescription || "—",
    c.category || "—",
    c.address || "—",
    c.responsibleParty || "—",
    c.status || "—",
    c.paidAmount,
    c.savedAmount,
    c.partsAmount,
    c.laborAmount,
    c.towingAmount,
    c.otherAmount,
    c.dateCreated,
  ]);
}

function buildCaseFilters(filters: FilterState): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  if (filters.companyName) out.push({ label: "Company Filter", value: filters.companyName });
  if (filters.statusName) out.push({ label: "Status Filter", value: filters.statusName });
  if (filters.search) out.push({ label: "Search", value: filters.search });
  return out;
}

function downloadBlobFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function csvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = neutralizeFormula(raw);
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * Instant CSV expense report for the currently filtered cases.
 * Opens in Excel / Google Sheets and can be attached straight to a client invoice.
 */
export function exportCasesToCsv(
  filteredCases: ExportCaseRow[],
  filters: FilterState,
  creatorName?: string,
): void {
  if (filteredCases.length === 0) return;

  const rows = buildCaseTableRows(filteredCases);
  const currency = (n: number) => n.toFixed(2);

  const lines: string[] = [];
  lines.push(csvCell(`${creatorName ? `${creatorName} — ` : ""}Cases Report`));
  lines.push(csvCell(`Generated: ${format(new Date(), "yyyy-MM-dd HH:mm")}`));
  for (const f of buildCaseFilters(filters)) {
    lines.push(csvCell(`${f.label}: ${f.value}`));
  }
  lines.push(csvCell(`Records Exported: ${rows.length}`));
  lines.push("");
  lines.push(CASE_EXPORT_HEADERS.map(csvCell).join(","));

  for (const row of rows) {
    lines.push(
      row
        .map((value, idx) =>
          CASE_CURRENCY_COLUMNS.includes(idx) && typeof value === "number"
            ? currency(value)
            : csvCell(value),
        )
        .join(","),
    );
  }

  const filename = buildFilename(filters).replace(/\.xlsx$/, ".csv");
  downloadBlobFile(
    new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }),
    filename,
  );
}

/**
 * Instant PDF expense report for the currently filtered cases.
 * Branded header, applied filters, cost totals and a full case table.
 */
export async function exportCasesToPdf(
  filteredCases: ExportCaseRow[],
  filters: FilterState,
  statusCounts: { name: string; count: number }[],
  totalPaid: number,
  totalSaved: number,
  creatorName?: string,
): Promise<void> {
  if (filteredCases.length === 0) return;

  const { default: jsPDF } = await import("jspdf");
  const { default: autoTable } = await import("jspdf-autotable");

  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const marginX = 40;
  const money = (n: number) =>
    `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  doc.setFontSize(16);
  doc.setTextColor(27, 58, 92);
  doc.text(`${creatorName ? `${creatorName} — ` : ""}Cases Report`, marginX, 44);

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  let y = 62;
  doc.text(`Generated: ${format(new Date(), "MMMM d, yyyy HH:mm")}`, marginX, y);
  y += 13;
  for (const f of buildCaseFilters(filters)) {
    doc.text(`${f.label}: ${f.value}`, marginX, y);
    y += 13;
  }
  doc.text(`Records: ${filteredCases.length}`, marginX, y);
  y += 13;
  const sumOf = (pick: (c: ExportCaseRow) => number) =>
    filteredCases.reduce((n, c) => n + pick(c), 0);
  doc.text(`Total paid: ${money(totalPaid)}   ·   Total saved: ${money(totalSaved)}`, marginX, y);
  y += 13;
  doc.text(
    `Parts: ${money(sumOf((c) => c.partsAmount))}   ·   Labor: ${money(sumOf((c) => c.laborAmount))}   ·   Towing: ${money(sumOf((c) => c.towingAmount))}   ·   Other: ${money(sumOf((c) => c.otherAmount))}`,
    marginX,
    y,
  );
  y += 10;

  if (statusCounts.length > 0) {
    doc.setFontSize(8);
    doc.text(
      statusCounts.map((s) => `${s.name}: ${s.count}`).join("   ·   "),
      marginX,
      y + 12,
    );
    y += 12;
  }

  autoTable(doc, {
    startY: y + 14,
    head: [CASE_EXPORT_HEADERS],
    body: buildCaseTableRows(filteredCases).map((row) =>
      row.map((value, idx) =>
        CASE_CURRENCY_COLUMNS.includes(idx) && typeof value === "number"
          ? money(value)
          : value === null || value === undefined
            ? ""
            : String(value),
      ),
    ),
    styles: { fontSize: 7, cellPadding: 4, overflow: "linebreak" },
    headStyles: { fillColor: [27, 58, 92], textColor: 255, fontStyle: "bold", fontSize: 7 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      12: { halign: "right" },
      13: { halign: "right" },
    },
    margin: { left: marginX, right: marginX },
  });

  const pageCount = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${creatorName ? `${creatorName} · ` : ""}Page ${i} of ${pageCount}`,
      marginX,
      pageHeight - 20,
    );
  }

  doc.save(buildFilename(filters).replace(/\.xlsx$/, ".pdf"));
}

/**
 * Basic XLSX fallback if the styled export fails.
 */
async function fallbackExport(
  rows: (string | number | null | undefined)[][],
  headers: string[],
  filename: string,
): Promise<void> {
  const XLSX = await import("xlsx");
  const allRows: (string | number | null | undefined)[][] = [headers, ...rows];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(allRows);

  ws["!cols"] = headers.map((h, idx) => {
    let maxLen = h.length;
    for (const row of rows) {
      const len = String(row[idx] ?? "").length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(Math.max(maxLen + 3, 10), 50) };
  });

  ws["!freeze"] = { x: 0, y: 1 };
  XLSX.utils.book_append_sheet(wb, ws, "Cases");

  try {
    XLSX.writeFile(wb, filename, { bookType: "xlsx", type: "binary" });
  } catch (err2) {
    console.warn("XLSX fallback failed, using CSV:", err2);
    const csvFilename = filename.replace(/\.xlsx$/, ".csv");
    XLSX.writeFile(wb, csvFilename, { bookType: "csv", type: "binary" });
  }
}

/**
 * Build the export data rows by joining cases with their related entities.
 */
export interface CaseCostSplit {
  parts: number;
  labor: number;
  towing: number;
  other: number;
}

export function buildExportRows(
  cases: any[],
  companies: any[],
  vehicles: any[],
  statuses: any[],
  paymentsByCase: Map<string, number>,
  savingsByCase: Map<string, { total: number }>,
  costSplitsByCase?: Map<string, CaseCostSplit>,
): ExportCaseRow[] {
  const companyMap = new Map(companies.map((c: any) => [c.id, c]));
  const vehicleMap = new Map(vehicles.map((v: any) => [v.id, v]));
  const statusMap = new Map(statuses.map((s: any) => [s.id, s]));

  return cases.map((c) => {
    const company = companyMap.get(c.companyId);
    const vehicle = vehicleMap.get(c.vehicleId);
    const status = statusMap.get(c.statusId);
    const paidTotal = paymentsByCase.get(c.id) || 0;
    const savingsEntry = savingsByCase.get(c.id);
    const savedTotal = savingsEntry?.total || 0;
    const split = costSplitsByCase?.get(c.id);

    return {
      caseNumber: c.caseNumber || "",
      vehicleUnitNumber: vehicle?.unitNumber || "",
      vehicleModel: vehicle?.model || "",
      vehicleYear: vehicle?.year ?? "",
      vin: vehicle?.vin || "",
      driver: c.driverName || "",
      company: company?.name || "",
      issueDescription: c.issueDescription || "",
      category: c.category || "",
      address: c.address || "",
      responsibleParty: c.responsibleParty || "",
      status: status?.name || "",
      paidAmount: paidTotal,
      savedAmount: savedTotal,
      partsAmount: split?.parts || 0,
      laborAmount: split?.labor || 0,
      towingAmount: split?.towing || 0,
      otherAmount: split?.other || 0,
      dateCreated: c.createdAt
        ? format(new Date(c.createdAt), "MMM d, yyyy")
        : "",
    };
  });
}
