import { neutralizeFormula } from './csvSafe';
import type { ReportConfig } from "./exportReport";
import { buildReportWorkbook, downloadWorkbook } from "./exportReport";
import { format } from "date-fns";

// ── Types ──

export interface FleetExportRow {
  unitNumber: string;
  company: string;
  driver: string;
  vehicle: string;          // "Model • Year"
  vin: string;
  vehicleType: string;      // Truck / Trailer
  pmStatus: string;
  pmRemaining: string;      // formatted miles or "—"
  mileage: string;          // formatted miles or "—"
  complianceStatus: string;
  expirationDate: string;   // formatted date or "—"
  daysLeft: string;         // string with "d" suffix or "—"
  recordCategory: string;   // "Maintenance", "Compliance", "Both"
  notes: string;
}

export interface FleetFilterState {
  tab: 'Truck' | 'Trailer';
  companyName?: string;
  driver?: string;
  pmFilter: string;
  compFilter: string;
  categoryFilter: string;   // 'all' | 'maintenance' | 'compliance'
  /** Human-readable labels for the filename */
  bucketLabel?: string;
}

// ── Helpers ──

function sanitize(s: string): string {
  return s.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 30);
}

export function categoryLabelFn(key: string): string {
  switch (key) {
    case 'maintenance': return 'Maintenance Only';
    case 'compliance': return 'Compliance Only';
    default: return 'All Records';
  }
}

// ── Filename Builder ──

function buildFleetFilename(filters: FleetFilterState): string {
  const dateStr = format(new Date(), "yyyy-MM-dd");
  const parts: string[] = ["Fleet"];

  // Include tab in filename
  parts.push(filters.tab === 'Trailer' ? 'Trailers' : 'Trucks');

  if (filters.companyName) parts.push(sanitize(filters.companyName));
  if (filters.driver && filters.driver !== 'all') parts.push(sanitize(filters.driver));
  if (filters.bucketLabel) parts.push(sanitize(filters.bucketLabel));
  if (filters.categoryFilter && filters.categoryFilter !== 'all') {
    const cl = categoryLabelFn(filters.categoryFilter);
    if (cl && cl !== 'All Records') parts.push(cl);
  }
  if (filters.pmFilter !== 'all') {
    const pmLabels: Record<string, string> = { valid: 'Valid', warning: 'Due_Soon', critical: 'Critical', overdue: 'Overdue', disabled: 'Disabled' };
    parts.push(`PM_${pmLabels[filters.pmFilter] || filters.pmFilter}`);
  }
  if (filters.compFilter !== 'all') {
    const compLabels: Record<string, string> = { valid: 'Valid', warning: 'Due_Soon', critical: 'Critical', expired: 'Expired', missing: 'Missing' };
    parts.push(`Comp_${compLabels[filters.compFilter] || filters.compFilter}`);
  }

  parts.push(dateStr);
  return `${parts.join("_")}.xlsx`;
}

// ── Status label maps ──

const PM_LABEL_MAP: Record<string, string> = {
  valid: 'Valid',
  warning: 'Due Soon',
  critical: 'Critical',
  overdue: 'Overdue',
  disabled: 'Disabled',
};

const COMP_LABEL_MAP: Record<string, string> = {
  valid: 'Valid',
  warning: 'Due Soon',
  critical: 'Critical',
  expired: 'Expired',
  missing: 'Missing',
};

// ── Main Export Function ──

const HEADERS = [
  "Unit #",
  "Company",
  "Driver",
  "Vehicle",
  "VIN",
  "Vehicle Type",
  "PM Status",
  "PM Remaining (mi)",
  "Mileage (mi)",
  "Compliance Status",
  "Expiration Date",
  "Days Left",
  "Record Category",
  "Notes",
];

/**
 * Export the currently filtered fleet rows to a professionally formatted .xlsx report.
 * Triggers a browser download.
 */
export async function exportFleetToExcel(
  rows: FleetExportRow[],
  filters: FleetFilterState,
  creatorName?: string,
): Promise<void> {
  if (rows.length === 0) return;

  // ── Build filter list for report header ──
  const reportFilters: { label: string; value: string }[] = [];
  if (filters.companyName) reportFilters.push({ label: "Company Filter", value: filters.companyName });
  if (filters.driver && filters.driver !== 'all') reportFilters.push({ label: "Driver Filter", value: filters.driver });
  if (filters.categoryFilter && filters.categoryFilter !== 'all') {
    reportFilters.push({ label: "Record Type", value: categoryLabelFn(filters.categoryFilter) });
  }
  reportFilters.push({ label: "Vehicle Type", value: filters.tab === 'Trailer' ? 'Trailers' : 'Trucks' });
  if (filters.pmFilter !== 'all') reportFilters.push({ label: "PM Filter", value: PM_LABEL_MAP[filters.pmFilter] || filters.pmFilter });
  if (filters.compFilter !== 'all') reportFilters.push({ label: "Compliance Filter", value: COMP_LABEL_MAP[filters.compFilter] || filters.compFilter });
  if (filters.bucketLabel) reportFilters.push({ label: "Status Filter", value: filters.bucketLabel });

  // ── Build summary metrics ──
  let criticalPM = 0, dueSoonPM = 0, validPM = 0, disabledPM = 0, overduePM = 0;
  let criticalComp = 0, dueSoonComp = 0, validComp = 0, expiredComp = 0, missingComp = 0;

  for (const r of rows) {
    // PM counts
    switch (r.pmStatus) {
      case 'Critical': criticalPM++; break;
      case 'Due Soon': dueSoonPM++; break;
      case 'Valid': validPM++; break;
      case 'Disabled': disabledPM++; break;
      case 'Overdue': overduePM++; break;
    }
    // Compliance counts
    switch (r.complianceStatus) {
      case 'Critical': criticalComp++; break;
      case 'Due Soon': dueSoonComp++; break;
      case 'Valid': validComp++; break;
      case 'Expired': expiredComp++; break;
      case 'Missing': missingComp++; break;
    }
  }

  const summary: { label: string; value: string | number }[] = [
    { label: "Total Records", value: rows.length },
  ];

  if (criticalPM + overduePM > 0) {
    summary.push({ label: "Critical PM", value: criticalPM + overduePM });
  }
  if (dueSoonPM > 0) {
    summary.push({ label: "Due Soon PM", value: dueSoonPM });
  }
  if (missingComp > 0) {
    summary.push({ label: "Missing Compliance", value: missingComp });
  }
  if (expiredComp > 0) {
    summary.push({ label: "Expired Compliance", value: expiredComp });
  }
  if (dueSoonComp > 0) {
    summary.push({ label: "Due Soon Compliance", value: dueSoonComp });
  }
  if (validComp > 0) {
    summary.push({ label: "Valid Compliance", value: validComp });
  }

  // ── Build data rows ──
  const data: (string | number | null | undefined)[][] = [];

  for (const r of rows) {
    data.push([
      r.unitNumber,
      r.company,
      r.driver,
      r.vehicle,
      r.vin,
      r.vehicleType,
      r.pmStatus,
      r.pmRemaining,
      r.mileage,
      r.complianceStatus,
      r.expirationDate,
      r.daysLeft,
      r.recordCategory,
      r.notes,
    ]);
  }

  const filename = buildFleetFilename(filters);

  const config: ReportConfig = {
    title: "Fleet Maintenance & Compliance Report",
    creatorName,
    sheetName: "Fleet Maintenance & Compliance",
    filename,
    filters: reportFilters,
    summary,
    headers: HEADERS,
    rows: data,
    // PM Status is column 6, Compliance Status is column 9 (0-based)
    statusColumnIndexes: [6, 9],
    currencyColumnIndexes: [],
  };

  try {
    const wb = await buildReportWorkbook(config);
    await downloadWorkbook(wb, filename);
  } catch (err) {
    console.warn("Styled Excel export failed, falling back to basic export:", err);
    await fallbackExport(data, HEADERS, filename);
  }
}

function fleetFilenameWithExt(filters: FleetFilterState, ext: string): string {
  return buildFleetFilename(filters).replace(/\.xlsx$/, ext);
}

function fleetDataRows(rows: FleetExportRow[]): (string | number)[][] {
  return rows.map((r) => [
    r.unitNumber, r.company, r.driver, r.vehicle, r.vin, r.vehicleType,
    r.pmStatus, r.pmRemaining, r.mileage, r.complianceStatus,
    r.expirationDate, r.daysLeft, r.recordCategory, r.notes,
  ]);
}

function fleetFilterList(filters: FleetFilterState): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  if (filters.companyName) out.push({ label: "Company Filter", value: filters.companyName });
  if (filters.driver && filters.driver !== 'all') out.push({ label: "Driver Filter", value: filters.driver });
  if (filters.categoryFilter && filters.categoryFilter !== 'all') {
    out.push({ label: "Record Type", value: categoryLabelFn(filters.categoryFilter) });
  }
  out.push({ label: "Vehicle Type", value: filters.tab === 'Trailer' ? 'Trailers' : 'Trucks' });
  if (filters.pmFilter !== 'all') out.push({ label: "PM Filter", value: PM_LABEL_MAP[filters.pmFilter] || filters.pmFilter });
  if (filters.compFilter !== 'all') out.push({ label: "Compliance Filter", value: COMP_LABEL_MAP[filters.compFilter] || filters.compFilter });
  if (filters.bucketLabel) out.push({ label: "Status Filter", value: filters.bucketLabel });
  return out;
}

/** Instant CSV of the current fleet / compliance view. */
export function exportFleetToCsv(
  rows: FleetExportRow[],
  filters: FleetFilterState,
  creatorName?: string,
): void {
  if (rows.length === 0) return;
  const esc = (v: string | number | null | undefined) => {
    const raw = v === null || v === undefined ? "" : String(v);
    const safe = neutralizeFormula(raw);
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const lines: string[] = [];
  lines.push(esc(`${creatorName ? `${creatorName} — ` : ""}Fleet Maintenance & Compliance Report`));
  lines.push(esc(`Generated: ${format(new Date(), "yyyy-MM-dd HH:mm")}`));
  for (const f of fleetFilterList(filters)) lines.push(esc(`${f.label}: ${f.value}`));
  lines.push(esc(`Records Exported: ${rows.length}`));
  lines.push("");
  lines.push(HEADERS.map(esc).join(","));
  for (const row of fleetDataRows(rows)) lines.push(row.map(esc).join(","));

  const blob = new Blob(["\ufeff" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fleetFilenameWithExt(filters, ".csv");
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Instant PDF of the current fleet / compliance view. */
export async function exportFleetToPdf(
  rows: FleetExportRow[],
  filters: FleetFilterState,
  creatorName?: string,
): Promise<void> {
  if (rows.length === 0) return;

  const { default: jsPDF } = await import("jspdf");
  const { default: autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const marginX = 40;

  doc.setFontSize(16);
  doc.setTextColor(27, 58, 92);
  doc.text(
    `${creatorName ? `${creatorName} — ` : ""}Fleet Maintenance & Compliance`,
    marginX,
    44,
  );

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  let y = 62;
  doc.text(`Generated: ${format(new Date(), "MMMM d, yyyy HH:mm")}`, marginX, y);
  y += 13;
  for (const f of fleetFilterList(filters)) {
    doc.text(`${f.label}: ${f.value}`, marginX, y);
    y += 13;
  }
  doc.text(`Records: ${rows.length}`, marginX, y);

  autoTable(doc, {
    startY: y + 14,
    head: [HEADERS],
    body: fleetDataRows(rows).map((row) => row.map((v) => String(v ?? ""))),
    styles: { fontSize: 7, cellPadding: 4, overflow: "linebreak" },
    headStyles: { fillColor: [27, 58, 92], textColor: 255, fontStyle: "bold", fontSize: 7 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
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

  doc.save(fleetFilenameWithExt(filters, ".pdf"));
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
    return { wch: Math.min(Math.max(maxLen + 3, 12), 55) };
  });

  ws["!freeze"] = { x: 0, y: 1 };
  XLSX.utils.book_append_sheet(wb, ws, "Fleet Maintenance & Compliance");

  try {
    XLSX.writeFile(wb, filename, { bookType: "xlsx", type: "binary" });
  } catch (err2) {
    console.warn("XLSX fallback failed, using CSV:", err2);
    const csvFilename = filename.replace(/\.xlsx$/, ".csv");
    XLSX.writeFile(wb, csvFilename, { bookType: "csv", type: "binary" });
  }
}

/**
 * Build export rows from the sorted, filtered row data used by the Fleet page.
 */
export function buildFleetExportRows(
  sortedData: Array<{
    v: { id: string; unitNumber: string; vin?: string; model?: string; year?: number; assignedDriver?: string; type: 'Truck' | 'Trailer'; currentMileage?: number; notes?: string; companyId: string; maintenanceEnabled?: boolean };
    companyName: string;
    comp: { kind: string; label: string; daysRemaining: number | null; active: { expirationDate: string } | null };
    pmKind: string;
    pmRemaining: number | null;
  }>,
): FleetExportRow[] {
  return sortedData.map((r) => {
    const hasPM = r.v.maintenanceEnabled === true && r.pmKind !== 'disabled';
    const hasComp = r.comp.active !== null;
    const recordCategory = hasPM && hasComp ? "Both" : hasPM ? "Maintenance" : hasComp ? "Compliance" : "—";

    let pmLabel: string;
    switch (r.pmKind) {
      case 'valid': pmLabel = 'Valid'; break;
      case 'warning': pmLabel = 'Due Soon'; break;
      case 'critical': pmLabel = 'Critical'; break;
      case 'overdue': pmLabel = 'Overdue'; break;
      case 'disabled': pmLabel = 'Disabled'; break;
      default: pmLabel = '—';
    }

    let compLabel: string;
    switch (r.comp.kind) {
      case 'valid': compLabel = 'Valid'; break;
      case 'warning': compLabel = 'Due Soon'; break;
      case 'critical': compLabel = 'Critical'; break;
      case 'expired': compLabel = 'Expired'; break;
      case 'missing': compLabel = 'Missing'; break;
      default: compLabel = '—';
    }

    const pmRemainingStr = r.pmRemaining !== null
      ? r.pmRemaining.toLocaleString()
      : (r.v.maintenanceEnabled ? "—" : "—");

    const mileageStr = r.v.currentMileage
      ? r.v.currentMileage.toLocaleString()
      : "—";

    const expDate = r.comp.active
      ? format(new Date(r.comp.active.expirationDate), "MMM d, yyyy")
      : "—";

    const daysLeft = r.comp.daysRemaining !== null
      ? `${r.comp.daysRemaining}d`
      : "—";

    const vehicleStr = [r.v.model, r.v.year].filter(Boolean).join(" • ") || "—";

    return {
      unitNumber: r.v.unitNumber,
      company: r.companyName,
      driver: r.v.assignedDriver || "—",
      vehicle: vehicleStr,
      vin: r.v.vin || "—",
      vehicleType: r.v.type,
      pmStatus: pmLabel,
      pmRemaining: pmRemainingStr,
      mileage: mileageStr,
      complianceStatus: compLabel,
      expirationDate: expDate,
      daysLeft,
      recordCategory,
      notes: r.v.notes || "—",
    };
  });
}
