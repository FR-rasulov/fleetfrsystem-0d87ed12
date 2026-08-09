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

  // Headers
  const headers = [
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
    "Date Created",
  ];

  // Build data rows
  const rows: (string | number | null | undefined)[][] = [];

  for (const c of filteredCases) {
    rows.push([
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
      c.dateCreated,
    ]);
  }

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
export function buildExportRows(
  cases: any[],
  companies: any[],
  vehicles: any[],
  statuses: any[],
  paymentsByCase: Map<string, number>,
  savingsByCase: Map<string, { total: number }>,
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
      dateCreated: c.createdAt
        ? format(new Date(c.createdAt), "MMM d, yyyy")
        : "",
    };
  });
}
