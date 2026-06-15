import * as XLSX from "xlsx";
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

function autoColWidths(data: (string | number)[][]): XLSX.ColInfo[] {
  return data[0].map((_, colIdx) => {
    let maxLen = String(data[0][colIdx] || "").length;
    for (let r = 1; r < data.length; r++) {
      const cellLen = String(data[r][colIdx] ?? "").length;
      if (cellLen > maxLen) maxLen = cellLen;
    }
    const width = Math.min(Math.max(maxLen + 3, 12), 55);
    return { wch: width };
  });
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
 * Export the currently filtered fleet rows to a formatted .xlsx file.
 * Triggers a browser download.
 */
export function exportFleetToExcel(
  rows: FleetExportRow[],
  filters: FleetFilterState,
): void {
  if (rows.length === 0) return;

  // 1. Build data
  const data: (string | number)[][] = [HEADERS];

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

  // 2. Create workbook
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(data);

  // 3. Auto-size columns
  ws["!cols"] = autoColWidths(data);

  // 4. Freeze header row
  ws["!freeze"] = { x: 0, y: 1 };

  // 5. Add to workbook
  XLSX.utils.book_append_sheet(wb, ws, "Fleet Maintenance & Compliance");

  // 6. Download (xlsx preferred, csv fallback)
  const filename = buildFleetFilename(filters);
  try {
    XLSX.writeFile(wb, filename, { bookType: "xlsx", type: "binary" });
  } catch (err) {
    console.warn("XLSX write failed, falling back to CSV:", err);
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
