import { neutralizeFormula } from './csvSafe';
import { format } from 'date-fns';
import type { Company, InspectionStatus, Vehicle, WeeklyInspection } from '@/types';
import { COMPLIANCE_DOCS, computeDocumentStatus, computeComplianceStatus, type ComplianceKind } from './compliance';

const STATUS_LABEL: Record<ComplianceKind, string> = {
  valid: 'Valid',
  warning: 'Due Soon',
  critical: 'Critical',
  expired: 'Expired',
  missing: 'Not on file',
};

const AUDIT_HEADERS = [
  'Unit #',
  'Type',
  'Company',
  'VIN',
  'State',
  'Odometer',
  'DOT Expires',
  'DOT Status',
  'Registration Expires',
  'Registration Status',
  'Insurance Expires',
  'Insurance Status',
  'Overall',
  'Days Left',
];

const INSPECTION_HEADERS = ['Unit #', 'Company', 'Week Of', 'Status', 'Completed', 'Inspector', 'Notes'];

export interface ComplianceAuditInput {
  vehicles: Vehicle[];
  companies: Company[];
  inspections: WeeklyInspection[];
  inspectionStatuses: InspectionStatus[];
  creatorName?: string;
}

function fmt(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : format(d, 'MMM d, yyyy');
}

function baseName(): string {
  return `Fleet_Compliance_Audit_${format(new Date(), 'yyyy-MM-dd')}`;
}

/** Per-vehicle compliance rows: one column pair per tracked document. */
function auditRows(input: ComplianceAuditInput): string[][] {
  const companyById = new Map(input.companies.map((c) => [c.id, c.name]));
  return [...input.vehicles]
    .sort((a, b) => a.unitNumber.localeCompare(b.unitNumber, undefined, { numeric: true }))
    .map((v) => {
      const summary = computeComplianceStatus(v);
      const docs = COMPLIANCE_DOCS.map((doc) => computeDocumentStatus(v, doc.kind));
      return [
        v.unitNumber,
        v.type,
        companyById.get(v.companyId) || '—',
        v.vin || '—',
        v.stateRegistered || '—',
        v.currentMileage ? v.currentMileage.toLocaleString() : '—',
        fmt(docs[0].active?.expirationDate),
        STATUS_LABEL[docs[0].kind],
        fmt(docs[1].active?.expirationDate),
        STATUS_LABEL[docs[1].kind],
        fmt(docs[2].active?.expirationDate),
        STATUS_LABEL[docs[2].kind],
        STATUS_LABEL[summary.kind],
        summary.daysRemaining === null ? '—' : String(summary.daysRemaining),
      ];
    });
}

/** Weekly inspection log for the trailing six months. */
function inspectionRows(input: ComplianceAuditInput): string[][] {
  const cutoff = Date.now() - 182 * 86400000;
  const companyById = new Map(input.companies.map((c) => [c.id, c.name]));
  const unitById = new Map(input.vehicles.map((v) => [v.id, v]));
  const statusById = new Map(input.inspectionStatuses.map((s) => [s.id, s.name]));
  const auditVehicleIds = new Set(input.vehicles.map((v) => v.id));

  return input.inspections
    .filter((i) => auditVehicleIds.has(i.vehicleId))
    .filter((i) => new Date(i.weekStart).getTime() >= cutoff)
    .sort((a, b) => new Date(b.weekStart).getTime() - new Date(a.weekStart).getTime())
    .map((i) => {
      const v = unitById.get(i.vehicleId);
      return [
        v?.unitNumber || '—',
        v ? companyById.get(v.companyId) || '—' : '—',
        fmt(i.weekStart),
        statusById.get(i.statusId) || '—',
        i.completedAt ? fmt(i.completedAt) : 'Not completed',
        i.createdBy?.displayName || '—',
        (i.notes || '').replace(/\s+/g, ' ').slice(0, 140) || '—',
      ];
    });
}

function summaryLine(input: ComplianceAuditInput): string {
  let expired = 0;
  let expiring = 0;
  for (const v of input.vehicles) {
    const s = computeComplianceStatus(v);
    if (s.kind === 'expired') expired++;
    else if (s.kind === 'warning' || s.kind === 'critical') expiring++;
  }
  return `Vehicles: ${input.vehicles.length} · Expired: ${expired} · Expiring ≤30d: ${expiring}`;
}

/** Instant CSV audit pack: compliance register + recent inspection log. */
export function exportComplianceAuditCsv(input: ComplianceAuditInput): void {
  if (input.vehicles.length === 0) return;
  const esc = (v: string) => { const s = neutralizeFormula(v); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines: string[] = [];

  lines.push(esc(`${input.creatorName ? `${input.creatorName} — ` : ''}Fleet Compliance Audit`));
  lines.push(esc(`Generated: ${format(new Date(), 'yyyy-MM-dd HH:mm')}`));
  lines.push(esc(summaryLine(input)));
  lines.push('');
  lines.push(esc('VEHICLE COMPLIANCE REGISTER'));
  lines.push(AUDIT_HEADERS.map(esc).join(','));
  for (const row of auditRows(input)) lines.push(row.map(esc).join(','));

  const logs = inspectionRows(input);
  lines.push('');
  lines.push(esc('WEEKLY INSPECTION LOG (LAST 6 MONTHS)'));
  lines.push(INSPECTION_HEADERS.map(esc).join(','));
  for (const row of logs) lines.push(row.map(esc).join(','));

  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${baseName()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Instant PDF audit pack: compliance register + recent inspection log. */
export async function exportComplianceAuditPdf(input: ComplianceAuditInput): Promise<void> {
  if (input.vehicles.length === 0) return;

  const { default: jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const marginX = 32;

  doc.setFontSize(16);
  doc.setTextColor(27, 58, 92);
  doc.text(`${input.creatorName ? `${input.creatorName} — ` : ''}Fleet Compliance Audit`, marginX, 40);

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${format(new Date(), 'MMMM d, yyyy HH:mm')}`, marginX, 58);
  doc.text(summaryLine(input), marginX, 71);

  autoTable(doc, {
    startY: 84,
    head: [AUDIT_HEADERS],
    body: auditRows(input),
    styles: { fontSize: 7, cellPadding: 3.5, overflow: 'linebreak' },
    headStyles: { fillColor: [27, 58, 92], textColor: 255, fontStyle: 'bold', fontSize: 7 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: marginX, right: marginX },
  });

  const logs = inspectionRows(input);
  if (logs.length) {
    const lastY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 90;
    const pageHeight = doc.internal.pageSize.getHeight();
    if (lastY > pageHeight - 120) doc.addPage();

    doc.setFontSize(12);
    doc.setTextColor(27, 58, 92);
    const headingY = lastY > pageHeight - 120 ? 44 : lastY + 26;
    doc.text('Weekly Inspection Log (last 6 months)', marginX, headingY);

    autoTable(doc, {
      startY: headingY + 10,
      head: [INSPECTION_HEADERS],
      body: logs,
      styles: { fontSize: 7, cellPadding: 3.5, overflow: 'linebreak' },
      headStyles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold', fontSize: 7 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: marginX, right: marginX },
    });
  }

  const pageCount = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${input.creatorName ? `${input.creatorName} · ` : ''}Page ${i} of ${pageCount}`,
      marginX,
      pageHeight - 18,
    );
  }

  doc.save(`${baseName()}.pdf`);
}
