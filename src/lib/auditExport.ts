import { neutralizeFormula } from './csvSafe';
import { format } from "date-fns";

export interface AuditEvent {
  id: string;
  created_at: string;
  actor_id: string | null;
  actor_snapshot: { displayName?: string; email?: string } | null;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: Record<string, unknown> | null;
}

export interface AuditRow {
  time: string;
  user: string;
  email: string;
  action: string;
  entity: string;
  details: string;
}

const pretty = (s: string) => s.replace(/[._]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

function details(meta: Record<string, unknown> | null): string {
  if (!meta) return "";
  return Object.entries(meta)
    .filter(([, v]) => v !== null && v !== undefined && v !== "" && typeof v !== "object")
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join("; ");
}

export function toAuditRows(events: AuditEvent[]): AuditRow[] {
  return events.map((e) => ({
    time: format(new Date(e.created_at), "yyyy-MM-dd HH:mm:ss"),
    user: e.actor_snapshot?.displayName || "Unknown",
    email: e.actor_snapshot?.email || "",
    action: pretty(e.action),
    entity: `${pretty(e.entity_type)} ${e.entity_id}`.trim(),
    details: details(e.metadata),
  }));
}

const HEADERS = ["Time", "User", "Email", "Action", "Entity", "Details"];

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportAuditCsv(rows: AuditRow[], filename: string) {
  const esc = (v: string) => `"${neutralizeFormula(v).replace(/"/g, '""')}"`;
  const lines = [
    HEADERS.map(esc).join(","),
    ...rows.map((r) => [r.time, r.user, r.email, r.action, r.entity, r.details].map(esc).join(",")),
  ];
  // BOM so Excel opens UTF-8 correctly
  download(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), filename);
}

export async function exportAuditPdf(
  rows: AuditRow[],
  filename: string,
  opts: { brandName: string; rangeLabel: string },
) {
  const { default: jsPDF } = await import("jspdf");
  const { default: autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const w = doc.internal.pageSize.getWidth();

  doc.setFontSize(16);
  doc.text(`${opts.brandName} — Audit Trail`, 40, 44);
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(`Period: ${opts.rangeLabel}   •   Events: ${rows.length}   •   Generated: ${format(new Date(), "MMM d, yyyy HH:mm")}`, 40, 62);

  autoTable(doc, {
    startY: 76,
    head: [HEADERS],
    body: rows.map((r) => [r.time, r.user, r.email, r.action, r.entity, r.details]),
    styles: { fontSize: 7.5, cellPadding: 4, overflow: "linebreak" },
    headStyles: { fillColor: [27, 58, 92], textColor: 255 },
    alternateRowStyles: { fillColor: [241, 245, 249] },
    columnStyles: { 0: { cellWidth: 92 }, 1: { cellWidth: 90 }, 2: { cellWidth: 120 }, 3: { cellWidth: 100 }, 4: { cellWidth: 140 } },
    margin: { left: 40, right: 40 },
    didDrawPage: () => {
      const n = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(140);
      doc.text(`Page ${n}`, w - 80, doc.internal.pageSize.getHeight() - 20);
    },
  });

  doc.save(filename);
}
