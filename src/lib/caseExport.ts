import * as XLSX from "xlsx";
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

/**
 * Auto-size column widths based on the data in the sheet.
 * Returns an array of { wch } objects for `!cols`.
 */
function autoColWidths(data: (string | number)[][]): XLSX.ColInfo[] {
  return data[0].map((_, colIdx) => {
    let maxLen = String(data[0][colIdx] || "").length;
    for (let r = 1; r < data.length; r++) {
      const cellLen = String(data[r][colIdx] ?? "").length;
      if (cellLen > maxLen) maxLen = cellLen;
    }
    // Cap width to avoid super wide columns, min 10
    const width = Math.min(Math.max(maxLen + 3, 10), 50);
    return { wch: width };
  });
}

/**
 * Export the currently filtered cases to a formatted .xlsx file.
 * Triggers a browser file download.
 */
export function exportCasesToExcel(
  filteredCases: ExportCaseRow[],
  filters: FilterState,
): void {
  if (filteredCases.length === 0) {
    return;
  }

  // ── 1. Build header row ──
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

  // ── 2. Build data rows ──
  const rows: (string | number)[][] = [headers];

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

  // ── 3. Create workbook and worksheet ──
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);

  // ── 4. Auto-size columns ──
  ws["!cols"] = autoColWidths(rows);

  // ── 5. Apply number formatting to currency columns ──
  // Paid Amount is column 12 (0-indexed), Saved Amount is column 13
  const currencyCols = [12, 13]; // Paid Amount, Saved Amount
  for (let r = 1; r < rows.length; r++) {
    for (const colIdx of currencyCols) {
      const cellRef = XLSX.utils.encode_cell({ r, c: colIdx });
      const cell = ws[cellRef];
      if (cell && typeof cell.v === "number") {
        cell.z = '$#,##0.00';
        cell.t = 'n'; // ensure type is numeric
      }
    }
  }

  // ── 6. Pin the header row (freeze panes) ──
  ws["!freeze"] = { x: 0, y: 1 };

  // ── 7. Assemble workbook ──
  XLSX.utils.book_append_sheet(wb, ws, "Cases");

  // ── 8. Generate filename and trigger download (xlsx preferred, csv fallback) ──
  const filename = buildFilename(filters);
  try {
    XLSX.writeFile(wb, filename, { bookType: "xlsx", type: "binary" });
  } catch (err) {
    console.warn("XLSX write failed, falling back to CSV:", err);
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
