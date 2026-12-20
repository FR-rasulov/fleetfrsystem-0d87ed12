import type { ComplianceDocKind, ComplianceInspection, Vehicle } from '@/types';

export type ComplianceKind = 'valid' | 'warning' | 'critical' | 'expired' | 'missing';

export interface ComplianceState {
  kind: ComplianceKind;
  label: string;
  daysRemaining: number | null;
  active: ComplianceInspection | null;
}

export interface ComplianceDocState extends ComplianceState {
  /** Which document this state belongs to (DOT / registration / insurance). */
  docKind: ComplianceDocKind;
  /** Human label, e.g. "Annual DOT". */
  documentLabel: string;
}

export interface ComplianceSummary extends ComplianceState {
  /** Per-document state — one entry for every tracked document. */
  documents: ComplianceDocState[];
}

const MS_DAY = 86400000;

/** Documents that carry their own renewal cycle and 30-day alert. */
export const COMPLIANCE_DOCS: { kind: ComplianceDocKind; label: string; hint: string }[] = [
  { kind: 'dot', label: 'Annual DOT', hint: 'Annual DOT / MCS-150 inspection' },
  { kind: 'registration', label: 'Registration', hint: 'Cab card / plate registration' },
  { kind: 'insurance', label: 'Insurance', hint: 'Liability insurance certificate' },
];

export const COMPLIANCE_DOC_KINDS: ComplianceDocKind[] = COMPLIANCE_DOCS.map((d) => d.kind);

export function complianceDocLabel(kind?: ComplianceDocKind): string {
  return COMPLIANCE_DOCS.find((d) => d.kind === (kind || 'dot'))?.label || 'Annual DOT';
}

const docKindOf = (i: ComplianceInspection): ComplianceDocKind => i.kind || 'dot';

/**
 * Active inspection for a document kind = newest non-archived record of that
 * kind, falling back to the newest record of that kind.
 */
export function getActiveInspection(
  v: Vehicle,
  kind?: ComplianceDocKind,
): ComplianceInspection | null {
  const list = (v.complianceInspections || []).filter(
    (i) => !kind || docKindOf(i) === kind,
  );
  if (!list.length) return null;
  const sorted = [...list].sort(
    (a, b) => new Date(b.performedDate).getTime() - new Date(a.performedDate).getTime(),
  );
  return sorted.find((i) => !i.archived) || sorted[0];
}

/** Status for a single document kind. */
export function computeDocumentStatus(
  v: Vehicle,
  kind: ComplianceDocKind,
  nowMs: number = Date.now(),
): ComplianceState {
  const active = getActiveInspection(v, kind);
  if (!active) {
    return { kind: 'missing', label: 'Not on file', daysRemaining: null, active: null };
  }
  const days = Math.ceil((new Date(active.expirationDate).getTime() - nowMs) / MS_DAY);
  if (days < 0) return { kind: 'expired', label: 'Expired', daysRemaining: days, active };
  if (days <= 15) return { kind: 'critical', label: `${days}d left`, daysRemaining: days, active };
  // Alert window: 30 days ahead of the DOT / registration / insurance renewal.
  if (days <= 30) return { kind: 'warning', label: `${days}d left`, daysRemaining: days, active };
  return { kind: 'valid', label: 'Valid', daysRemaining: days, active };
}

const SEVERITY: Record<ComplianceKind, number> = {
  expired: 5,
  critical: 4,
  warning: 3,
  valid: 2,
  missing: 1,
};

/**
 * Overall compliance state across every document on file.
 * Documents that were never recorded stay "Not on file" in the per-document
 * breakdown but do not flag a vehicle that only tracks annual DOT today.
 */
export function computeComplianceStatus(v: Vehicle): ComplianceSummary {
  const documents: ComplianceDocState[] = COMPLIANCE_DOCS.map((doc) => ({
    ...computeDocumentStatus(v, doc.kind),
    docKind: doc.kind,
    documentLabel: doc.label,
  }));

  const tracked = documents.filter((d) => d.active);
  if (!tracked.length) {
    return {
      kind: 'missing',
      label: 'No inspection',
      daysRemaining: null,
      active: null,
      documents,
    };
  }

  const worst = [...tracked].sort((a, b) => {
    const bySeverity = SEVERITY[b.kind] - SEVERITY[a.kind];
    if (bySeverity !== 0) return bySeverity;
    return (a.daysRemaining ?? Infinity) - (b.daysRemaining ?? Infinity);
  })[0];

  return {
    kind: worst.kind,
    label: worst.daysRemaining !== null ? worst.label : worst.kind,
    daysRemaining: worst.daysRemaining,
    active: worst.active,
    documents,
  };
}

export function complianceTone(kind: ComplianceKind): { cls: string; dot: string } {
  switch (kind) {
    case 'valid':
      return { cls: 'text-emerald-500 border-emerald-500/30 bg-emerald-500/10', dot: 'bg-emerald-500' };
    case 'warning':
      return { cls: 'text-amber-500 border-amber-500/30 bg-amber-500/10', dot: 'bg-amber-500' };
    case 'critical':
      return { cls: 'text-orange-500 border-orange-500/30 bg-orange-500/10', dot: 'bg-orange-500' };
    case 'expired':
      return { cls: 'text-rose-500 border-rose-500/30 bg-rose-500/10', dot: 'bg-rose-500' };
    case 'missing':
    default:
      return { cls: 'text-muted-foreground border-border bg-muted/40', dot: 'bg-muted-foreground' };
  }
}

export function defaultExpirationFor(performedISO: string): string {
  const d = new Date(performedISO);
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString();
}
