import ExcelJS from "exceljs";
import { format } from "date-fns";

// ── Types ──

export interface ReportFilter {
  label: string;
  value: string;
}

export interface ReportMetric {
  label: string;
  value: string | number;
}

export interface ReportConfig {
  /** Report title displayed in the header (e.g. "Fleet Maintenance & Compliance Report") */
  title: string;
  /** Company/application name used as the workbook creator (defaults to FleetOps). */
  creatorName?: string;
  /** Worksheet tab name */
  sheetName: string;
  /** Output filename (must end in .xlsx) */
  filename: string;
  /** Active filters applied to the export */
  filters: ReportFilter[];
  /** Summary metrics displayed above the table */
  summary: ReportMetric[];
  /** Column header labels */
  headers: string[];
  /** Data rows — outer array = rows, inner array = cells */
  rows: (string | number | null | undefined)[][];
  /** Column indexes (0-based) whose values should be color-coded as statuses */
  statusColumnIndexes?: number[];
  /** Column indexes (0-based) that contain currency ($) values */
  currencyColumnIndexes?: number[];
  /** Optional: explicit column widths (characters). Auto-calculated if omitted. */
  columnWidths?: (number | null)[];
}

// ── Status color definitions ──

interface CellStyleDef {
  fill: string; // ARGB background
  font: string; // ARGB font color
}

const STATUS_STYLES: Record<string, CellStyleDef> = {
  // PM Status
  Critical: { fill: "FFFDE8E8", font: "FFDC2626" },
  Overdue: { fill: "FFFDE8E8", font: "FFDC2626" },
  "Due Soon": { fill: "FFFFF3E0", font: "FFF97316" },
  Valid: { fill: "FFE8F5E9", font: "FF16A34A" },
  Disabled: { fill: "FFF5F5F5", font: "FF6B7280" },
  // Compliance Status
  Missing: { fill: "FFFDE8E8", font: "FFDC2626" },
  Expired: { fill: "FFFDE8E8", font: "FFDC2626" },
};

function getStatusStyle(value: string): CellStyleDef | null {
  return STATUS_STYLES[value] ?? null;
}

// ── Constants ──

const HEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF1B3A5C" }, // Dark navy blue
};

const HEADER_FONT: Partial<ExcelJS.Font> = {
  bold: true,
  size: 11,
  name: "Calibri",
  color: { argb: "FFFFFFFF" },
};

const HEADER_ALIGNMENT: Partial<ExcelJS.Alignment> = {
  vertical: "middle",
  horizontal: "center",
  wrapText: true,
};

const TITLE_FONT: Partial<ExcelJS.Font> = {
  bold: true,
  size: 16,
  name: "Calibri",
  color: { argb: "FF1B3A5C" },
};

const META_FONT: Partial<ExcelJS.Font> = {
  size: 10,
  name: "Calibri",
  color: { argb: "FF64748B" }, // Slate-500
};

const SUMMARY_LABEL_FONT: Partial<ExcelJS.Font> = {
  size: 10,
  name: "Calibri",
  color: { argb: "FF64748B" },
  bold: true,
};

const SUMMARY_VALUE_FONT: Partial<ExcelJS.Font> = {
  size: 12,
  name: "Calibri",
  bold: true,
  color: { argb: "FF1B3A5C" },
};

const DATA_FONT: Partial<ExcelJS.Font> = {
  size: 10,
  name: "Calibri",
  color: { argb: "FF1F2937" }, // Gray-800
};

const ZEBRA_COLORS = ["FFFFFFFF", "FFF1F5F9"]; // white, slate-50

const ROW_HEIGHT_DATA = 22;
const ROW_HEIGHT_HEADER = 30;

// ── Report Builder ──

/**
 * Build a professionally styled report workbook for the configured brand.
 *
 * Places a report header, summary section, and a formatted data table
 * with frozen headers, status color-coding, zebra striping, and
 * auto-sized columns.
 */
export async function buildReportWorkbook(config: ReportConfig): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  wb.creator = config.creatorName || "FleetOps";
  wb.created = new Date();

  const ws = wb.addWorksheet(config.sheetName, {
    pageSetup: {
      paperSize: 9, // A4
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 0.5, right: 0.5, top: 0.5, bottom: 0.5,
        header: 0.3, footer: 0.3,
      },
    },
    properties: { tabColor: { argb: "FF1B3A5C" } },
  });

  // ── Track current row ──
  let rowCursor = 1;

  // ── 1. Report Header Section ──

  // Row 1: Title
  ws.mergeCells(rowCursor, 1, rowCursor, config.headers.length);
  const titleCell = ws.getCell(rowCursor, 1);
  titleCell.value = config.title;
  titleCell.font = TITLE_FONT;
  titleCell.alignment = { vertical: "middle", horizontal: "left" };
  ws.getRow(rowCursor).height = 30;
  rowCursor++;

  // Row 2: Generated date
  ws.mergeCells(rowCursor, 1, rowCursor, config.headers.length);
  const dateCell = ws.getCell(rowCursor, 1);
  dateCell.value = `Generated: ${format(new Date(), "MMMM d, yyyy")}`;
  dateCell.font = META_FONT;
  ws.getRow(rowCursor).height = 20;
  rowCursor++;

  // Rows 3+: Active filters
  for (const filter of config.filters) {
    ws.mergeCells(rowCursor, 1, rowCursor, config.headers.length);
    const filterCell = ws.getCell(rowCursor, 1);
    filterCell.value = `${filter.label}: ${filter.value}`;
    filterCell.font = META_FONT;
    ws.getRow(rowCursor).height = 18;
    rowCursor++;
  }

  // Records exported count
  ws.mergeCells(rowCursor, 1, rowCursor, config.headers.length);
  const recordsCell = ws.getCell(rowCursor, 1);
  recordsCell.value = `Records Exported: ${config.rows.length}`;
  recordsCell.font = { size: 10, name: "Calibri", color: { argb: "FF1B3A5C" }, bold: true };
  ws.getRow(rowCursor).height = 18;
  rowCursor++;

  // Separator row
  rowCursor++;

  // ── 2. Summary Section ──
  if (config.summary.length > 0) {
    // Group metrics into pairs for inline display
    // Each metric pair gets two columns: label + value
    // We'll lay them out as: [Row start] label value | label value | ...

    const pairs: [ReportMetric, ReportMetric | null][] = [];
    for (let i = 0; i < config.summary.length; i += 2) {
      pairs.push([config.summary[i], config.summary[i + 1] ?? null]);
    }

    // Build a compact summary table
    const summaryRowStart = rowCursor;
    for (let pairIdx = 0; pairIdx < pairs.length; pairIdx++) {
      const [metricA, metricB] = pairs[pairIdx];
      const colBase = pairIdx * 4 + 1; // 4 columns per pair: label | value | spacer | spacer

      // Label
      const labelCell = ws.getCell(rowCursor, colBase);
      labelCell.value = metricA.label;
      labelCell.font = SUMMARY_LABEL_FONT;
      labelCell.alignment = { vertical: "middle" };

      // Value
      const valCell = ws.getCell(rowCursor, colBase + 1);
      valCell.value = metricA.value;
      valCell.font = SUMMARY_VALUE_FONT;
      valCell.alignment = { vertical: "middle" };

      // Optional second metric in the pair
      if (metricB) {
        const labelBCell = ws.getCell(rowCursor, colBase + 2);
        labelBCell.value = metricB.label;
        labelBCell.font = SUMMARY_LABEL_FONT;
        labelBCell.alignment = { vertical: "middle" };

        const valBCell = ws.getCell(rowCursor, colBase + 3);
        valBCell.value = metricB.value;
        valBCell.font = SUMMARY_VALUE_FONT;
        valBCell.alignment = { vertical: "middle" };
      }

      ws.getRow(rowCursor).height = 22;
      rowCursor++;
    }

    // Apply a light background to the summary block
    for (let r = summaryRowStart; r < rowCursor; r++) {
      for (let c = 1; c <= config.headers.length; c++) {
        const cell = ws.getCell(r, c);
        const existingFill = cell.fill as { type?: string; fgColor?: { argb?: string } } | undefined;
        if (!existingFill || existingFill.type !== "pattern" || !existingFill.fgColor?.argb) {
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFF8FAFC" },
          };
        }
      }
    }

    // Add a bottom border to the last summary row
    const lastSummaryRow = ws.getRow(rowCursor - 1);
    for (let c = 1; c <= config.headers.length; c++) {
      const cell = lastSummaryRow.getCell(c);
      cell.border = {
        ...cell.border,
        bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
      };
    }

    // Separator row after summary
    rowCursor++;
  }

  // ── 3. Data Table ──

  // Auto-calculate column widths if not explicitly provided
  const colWidths: number[] = config.columnWidths ?? autoColWidths(config.headers, config.rows);
  config.headers.forEach((_, idx) => {
    ws.getColumn(idx + 1).width = colWidths[idx];
  });

  // Header row
  const headerRow = ws.getRow(rowCursor);
  headerRow.height = ROW_HEIGHT_HEADER;

  config.headers.forEach((header, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = header;
    cell.font = HEADER_FONT;
    cell.fill = HEADER_FILL;
    cell.alignment = HEADER_ALIGNMENT;
    cell.border = {
      top: { style: "thin", color: { argb: "FF1B3A5C" } },
      bottom: { style: "thin", color: { argb: "FF1B3A5C" } },
      left: { style: "thin", color: { argb: "FF1B3A5C" } },
      right: { style: "thin", color: { argb: "FF1B3A5C" } },
    };
  });

  // Freeze header row
  ws.views = [
    { state: "frozen", ySplit: rowCursor, xSplit: 0, activeCell: "A1" },
  ];

  const headerRowNum = rowCursor;
  rowCursor++;

  // Data rows with zebra striping and status highlighting
  const statusSet = new Set(config.statusColumnIndexes ?? []);

  config.rows.forEach((rowData, rowIdx) => {
    const row = ws.getRow(rowCursor);
    row.height = ROW_HEIGHT_DATA;

    const bgColor = ZEBRA_COLORS[rowIdx % 2];

    rowData.forEach((cellValue, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = cellValue ?? "";
      cell.font = DATA_FONT;
      cell.alignment = { vertical: "middle", wrapText: true };

      // Apply zebra striping
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: bgColor },
      };

      // Apply status color-coding
      if (statusSet.has(colIdx) && typeof cellValue === "string") {
        const style = getStatusStyle(cellValue);
        if (style) {
          cell.font = {
            ...DATA_FONT,
            bold: true,
            color: { argb: style.font },
          };
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: style.fill },
          };
        }
      }

      // Currency formatting
      if (config.currencyColumnIndexes?.includes(colIdx) && typeof cellValue === "number") {
        cell.numFmt = '$#,##0.00';
        cell.alignment = { vertical: "middle", horizontal: "right" };
      }

      // Border between rows
      cell.border = {
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
      };
    });

    rowCursor++;
  });

  // ── 4. Print settings ──
  ws.pageSetup.printTitlesRow = `${headerRowNum}:${headerRowNum}`; // Repeat header on print

  return wb;
}

/**
 * Trigger a browser download of the workbook as an .xlsx file.
 */
export async function downloadWorkbook(wb: ExcelJS.Workbook, filename: string): Promise<void> {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ── Helpers ──

function autoColWidths(headers: string[], rows: (string | number | null | undefined)[][]): number[] {
  return headers.map((header, idx) => {
    let maxLen = String(header).length;
    for (const row of rows) {
      const val = row[idx];
      const len = String(val ?? "").length;
      if (len > maxLen) maxLen = len;
    }
    // Cap to avoid super-wide columns; min 12
    return Math.min(Math.max(maxLen + 3, 12), 55);
  });
}
