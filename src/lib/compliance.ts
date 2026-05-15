import type { ComplianceInspection, Vehicle } from '@/types';

export type ComplianceKind = 'valid' | 'warning' | 'critical' | 'expired' | 'missing';

export interface ComplianceState {
  kind: ComplianceKind;
  label: string;
  daysRemaining: number | null;
  active: ComplianceInspection | null;
}

const MS_DAY = 86400000;

/** Active inspection = newest non-archived; falls back to newest. */
export function getActiveInspection(v: Vehicle): ComplianceInspection | null {
  const list = v.complianceInspections || [];
  if (!list.length) return null;
  const sorted = [...list].sort(
    (a, b) => new Date(b.performedDate).getTime() - new Date(a.performedDate).getTime()
  );
  return sorted.find((i) => !i.archived) || sorted[0];
}

export function computeComplianceStatus(v: Vehicle): ComplianceState {
  const active = getActiveInspection(v);
  if (!active) {
    return { kind: 'missing', label: 'No inspection', daysRemaining: null, active: null };
  }
  const days = Math.ceil((new Date(active.expirationDate).getTime() - Date.now()) / MS_DAY);
  if (days < 0) return { kind: 'expired', label: 'Expired', daysRemaining: days, active };
  if (days <= 15) return { kind: 'critical', label: `${days}d left`, daysRemaining: days, active };
  if (days <= 60) return { kind: 'warning', label: `${days}d left`, daysRemaining: days, active };
  return { kind: 'valid', label: 'Valid', daysRemaining: days, active };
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
