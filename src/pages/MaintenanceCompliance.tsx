import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Wrench, Search, ArrowUp, ArrowDown, AlertTriangle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useFleet } from '@/store/FleetContext';
import { useDebounce } from '@/hooks/useDebounce';
import { computeComplianceStatus, complianceTone, type ComplianceKind } from '@/lib/compliance';
import { computeMaintenance, remainingTone } from '@/components/MaintenancePanel';
import type { Vehicle } from '@/types';
import { cn } from '@/lib/utils';

type PmKind = 'valid' | 'warning' | 'critical' | 'overdue' | 'disabled';
type SortKey = 'unit' | 'lastPm' | 'mileage' | 'pmRemaining' | 'compExp' | 'daysRemaining' | 'pmStatus' | 'compStatus';
type SortDir = 'asc' | 'desc';

interface RowData {
  v: Vehicle;
  companyName: string;
  comp: ReturnType<typeof computeComplianceStatus>;
  pmKind: PmKind;
  pmRemaining: number | null;
  pmLastDate: string | null;
}

function pmStatusFor(v: Vehicle): { kind: PmKind; remaining: number | null } {
  if (!v.maintenanceEnabled) return { kind: 'disabled', remaining: null };
  const m = computeMaintenance(v);
  if (!m) return { kind: 'disabled', remaining: null };
  if (m.remaining < 0) return { kind: 'overdue', remaining: m.remaining };
  if (m.remaining <= 1000) return { kind: 'critical', remaining: m.remaining };
  if (m.remaining <= 5000) return { kind: 'warning', remaining: m.remaining };
  return { kind: 'valid', remaining: m.remaining };
}

function pmTone(k: PmKind): string {
  switch (k) {
    case 'valid': return 'text-emerald-500 border-emerald-500/30 bg-emerald-500/10';
    case 'warning': return 'text-amber-500 border-amber-500/30 bg-amber-500/10';
    case 'critical': return 'text-orange-500 border-orange-500/30 bg-orange-500/10';
    case 'overdue': return 'text-rose-500 border-rose-500/30 bg-rose-500/10';
    case 'disabled':
    default: return 'text-muted-foreground border-border bg-muted/40';
  }
}

function pmLabel(k: PmKind): string {
  return ({ valid: 'Valid', warning: 'Due Soon', critical: 'Critical', overdue: 'Overdue', disabled: 'Disabled' } as const)[k];
}

function compLabel(k: ComplianceKind): string {
  return ({ valid: 'Valid', warning: 'Due Soon', critical: 'Critical', expired: 'Expired', missing: 'Missing' } as const)[k];
}

export default function MaintenanceCompliance() {
  const { state } = useFleet();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'Truck' | 'Trailer'>('Truck');
  const [searchInput, setSearchInput] = useState('');
  const search = useDebounce(searchInput, 250);
  const [companyId, setCompanyId] = useState<string>('all');
  const [driver, setDriver] = useState<string>('all');
  const [pmFilter, setPmFilter] = useState<string>('all');
  const [compFilter, setCompFilter] = useState<string>('all');
  const [dueWindow, setDueWindow] = useState<string>('all');
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: 'daysRemaining', dir: 'asc' });

  const companyMap = useMemo(() => new Map(state.companies.map((c) => [c.id, c.name])), [state.companies]);

  const rows: RowData[] = useMemo(() => {
    return state.vehicles
      .filter((v) => (tab === 'Truck' ? v.type !== 'Trailer' : v.type === 'Trailer'))
      .map((v) => {
        const comp = computeComplianceStatus(v);
        const pm = pmStatusFor(v);
        return {
          v,
          companyName: companyMap.get(v.companyId) || '—',
          comp,
          pmKind: pm.kind,
          pmRemaining: pm.remaining,
          pmLastDate: v.lastOilChangeDate || null,
        };
      });
  }, [state.vehicles, companyMap, tab]);

  const drivers = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => { if (r.v.assignedDriver) set.add(r.v.assignedDriver); });
    return Array.from(set).sort();
  }, [rows]);

  // Operational summary across current tab
  const summary = useMemo(() => {
    const out = { expired: 0, critical: 0, dueSoon: 0, missing: 0 };
    rows.forEach((r) => {
      if (r.comp.kind === 'expired' || r.pmKind === 'overdue') out.expired++;
      if (r.comp.kind === 'critical' || r.pmKind === 'critical') out.critical++;
      if (r.comp.kind === 'warning' || r.pmKind === 'warning') out.dueSoon++;
      if (r.comp.kind === 'missing') out.missing++;
    });
    return out;
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (companyId !== 'all' && r.v.companyId !== companyId) return false;
      if (driver !== 'all' && r.v.assignedDriver !== driver) return false;
      if (pmFilter !== 'all' && r.pmKind !== pmFilter) return false;
      if (compFilter !== 'all' && r.comp.kind !== compFilter) return false;
      if (dueWindow !== 'all') {
        const d = r.comp.daysRemaining;
        if (dueWindow === 'expired') {
          if (!(d !== null && d < 0)) return false;
        } else {
          const max = parseInt(dueWindow, 10);
          if (d === null || d < 0 || d > max) return false;
        }
      }
      if (q) {
        const hay = [
          r.v.unitNumber, r.v.vin, r.v.assignedDriver, r.companyName, r.v.notes,
        ].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, companyId, driver, pmFilter, compFilter, dueWindow]);

  const sorted = useMemo(() => {
    const arr = [...filtered];
    const dir = sort.dir === 'asc' ? 1 : -1;
    const num = (n: number | null | undefined) => (n === null || n === undefined || Number.isNaN(n) ? Number.POSITIVE_INFINITY : n);
    arr.sort((a, b) => {
      switch (sort.key) {
        case 'unit': return a.v.unitNumber.localeCompare(b.v.unitNumber) * dir;
        case 'mileage': return (num(a.v.currentMileage) - num(b.v.currentMileage)) * dir;
        case 'pmRemaining': return (num(a.pmRemaining) - num(b.pmRemaining)) * dir;
        case 'lastPm': return ((a.pmLastDate ? new Date(a.pmLastDate).getTime() : Infinity) - (b.pmLastDate ? new Date(b.pmLastDate).getTime() : Infinity)) * dir;
        case 'compExp': {
          const ax = a.comp.active ? new Date(a.comp.active.expirationDate).getTime() : Infinity;
          const bx = b.comp.active ? new Date(b.comp.active.expirationDate).getTime() : Infinity;
          return (ax - bx) * dir;
        }
        case 'daysRemaining': return (num(a.comp.daysRemaining) - num(b.comp.daysRemaining)) * dir;
        case 'pmStatus': return a.pmKind.localeCompare(b.pmKind) * dir;
        case 'compStatus': return a.comp.kind.localeCompare(b.comp.kind) * dir;
        default: return 0;
      }
    });
    return arr;
  }, [filtered, sort]);

  const toggleSort = (key: SortKey) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  };

  const openVehicle = (r: RowData) => {
    const tabKey = r.v.type === 'Trailer' ? 'trailers' : 'trucks';
    navigate(`/companies?company=${r.v.companyId}&vehicle=${r.v.id}&tab=${tabKey}`);
  };

  // Quick filter via summary card
  const applyQuickFilter = (kind: 'expired' | 'critical' | 'dueSoon' | 'missing') => {
    setPmFilter('all'); setCompFilter('all'); setDueWindow('all');
    if (kind === 'expired') { setCompFilter('expired'); }
    else if (kind === 'critical') { setCompFilter('critical'); }
    else if (kind === 'dueSoon') { setCompFilter('warning'); }
    else if (kind === 'missing') { setCompFilter('missing'); }
  };

  const SortHeader = ({ k, label, className }: { k: SortKey; label: string; className?: string }) => (
    <button
      onClick={() => toggleSort(k)}
      className={cn('inline-flex items-center gap-1 hover:text-foreground transition-colors', className)}
    >
      {label}
      {sort.key === k && (sort.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
    </button>
  );

  return (
    <div className="max-w-[1600px] mx-auto animate-fade-in space-y-4">
      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-primary" />
          Fleet Maintenance &amp; Compliance
        </h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          Operational tracking for PM services and compliance inspections
        </p>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {[
          { key: 'expired' as const, label: 'Expired', count: summary.expired, cls: 'text-rose-500 border-rose-500/30 hover:bg-rose-500/10' },
          { key: 'critical' as const, label: 'Critical', count: summary.critical, cls: 'text-orange-500 border-orange-500/30 hover:bg-orange-500/10' },
          { key: 'dueSoon' as const, label: 'Due Soon', count: summary.dueSoon, cls: 'text-amber-500 border-amber-500/30 hover:bg-amber-500/10' },
          { key: 'missing' as const, label: 'Missing', count: summary.missing, cls: 'text-muted-foreground border-border hover:bg-muted/40' },
        ].map((c) => (
          <button
            key={c.key}
            onClick={() => applyQuickFilter(c.key)}
            className={cn(
              'surface-1 rounded-lg border px-4 py-3 text-left transition-colors flex items-center justify-between',
              c.cls,
            )}
          >
            <div>
              <div className="text-[10px] uppercase tracking-wider opacity-80">{c.label}</div>
              <div className="text-xl font-semibold mt-0.5 text-foreground">{c.count}</div>
            </div>
            <AlertTriangle className="h-4 w-4 opacity-60" />
          </button>
        ))}
      </div>

      {/* Tabs */}
      <div className="border-b border-border flex items-center gap-1">
        {(['Truck', 'Trailer'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              'relative px-4 py-2 text-sm font-medium transition-colors',
              tab === t ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t === 'Truck' ? 'Trucks' : 'Trailers'}
            {tab === t && <span className="absolute bottom-[-1px] left-0 right-0 h-0.5 bg-primary rounded-t" />}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
        <div className="relative col-span-2 md:col-span-3 lg:col-span-2">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Search unit, VIN, driver, company, notes…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-8 h-8 text-xs"
          />
        </div>
        <Select value={companyId} onValueChange={setCompanyId}>
          <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Company" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All companies</SelectItem>
            {state.companies.map((c) => (<SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>))}
          </SelectContent>
        </Select>
        <Select value={driver} onValueChange={setDriver}>
          <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Driver" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All drivers</SelectItem>
            {drivers.map((d) => (<SelectItem key={d} value={d}>{d}</SelectItem>))}
          </SelectContent>
        </Select>
        <Select value={pmFilter} onValueChange={setPmFilter}>
          <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="PM status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">PM: All</SelectItem>
            <SelectItem value="valid">Valid</SelectItem>
            <SelectItem value="warning">Due Soon</SelectItem>
            <SelectItem value="critical">Critical</SelectItem>
            <SelectItem value="overdue">Overdue</SelectItem>
            <SelectItem value="disabled">Disabled</SelectItem>
          </SelectContent>
        </Select>
        <Select value={compFilter} onValueChange={setCompFilter}>
          <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Compliance" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Comp: All</SelectItem>
            <SelectItem value="valid">Valid</SelectItem>
            <SelectItem value="warning">Due Soon</SelectItem>
            <SelectItem value="critical">Critical</SelectItem>
            <SelectItem value="expired">Expired</SelectItem>
            <SelectItem value="missing">Missing</SelectItem>
          </SelectContent>
        </Select>
        <Select value={dueWindow} onValueChange={setDueWindow}>
          <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Due window" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any window</SelectItem>
            <SelectItem value="15">Due in 15 days</SelectItem>
            <SelectItem value="30">Due in 30 days</SelectItem>
            <SelectItem value="60">Due in 60 days</SelectItem>
            <SelectItem value="expired">Expired only</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      <div className="surface-1 rounded-lg border border-border overflow-x-auto">
        <table className="w-full text-sm min-w-[1200px]">
          <thead className="sticky top-0 z-10 bg-muted/40 backdrop-blur border-b border-border text-[10px] uppercase tracking-wider font-medium text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 text-left"><SortHeader k="unit" label="Unit" /></th>
              <th className="px-3 py-2.5 text-left">Company</th>
              <th className="px-3 py-2.5 text-left">Driver</th>
              <th className="px-3 py-2.5 text-left">Vehicle</th>
              <th className="px-3 py-2.5 text-left">VIN</th>
              <th className="px-3 py-2.5 text-left"><SortHeader k="pmStatus" label="PM" /></th>
              <th className="px-3 py-2.5 text-right"><SortHeader k="pmRemaining" label="PM Remaining" /></th>
              <th className="px-3 py-2.5 text-right"><SortHeader k="mileage" label="Mileage" /></th>
              <th className="px-3 py-2.5 text-left"><SortHeader k="compStatus" label="Compliance" /></th>
              <th className="px-3 py-2.5 text-left"><SortHeader k="compExp" label="Expires" /></th>
              <th className="px-3 py-2.5 text-right"><SortHeader k="daysRemaining" label="Days Left" /></th>
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr><td colSpan={11} className="px-3 py-10 text-center text-sm text-muted-foreground">No vehicles match the current filters</td></tr>
            ) : sorted.map((r) => {
              const ct = complianceTone(r.comp.kind);
              const exp = r.comp.active ? new Date(r.comp.active.expirationDate).toLocaleDateString() : '—';
              return (
                <tr
                  key={r.v.id}
                  onClick={() => openVehicle(r)}
                  className="border-b border-border last:border-b-0 hover:bg-accent/30 cursor-pointer transition-colors"
                >
                  <td className="px-3 py-2 font-mono text-sm font-semibold">
                    <div className="flex flex-col gap-1">
                      <span>{r.v.unitNumber}</span>
                      <div className="flex items-center gap-1">
                        <span className={cn('text-[9px] px-1 py-0.5 rounded border inline-flex items-center gap-1', pmTone(r.pmKind))}>
                          <Wrench className="h-2.5 w-2.5" />
                        </span>
                        <span className={cn('text-[9px] px-1 py-0.5 rounded border inline-flex items-center gap-1', ct.cls)}>
                          <ShieldCheck className="h-2.5 w-2.5" />
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground truncate max-w-[160px]" title={r.companyName}>{r.companyName}</td>
                  <td className="px-3 py-2 text-xs">{r.v.assignedDriver || '—'}</td>
                  <td className="px-3 py-2 text-xs">{[r.v.model, r.v.year].filter(Boolean).join(' • ') || '—'}</td>
                  <td className="px-3 py-2 text-xs font-mono text-muted-foreground truncate max-w-[160px]" title={r.v.vin}>{r.v.vin || '—'}</td>
                  <td className="px-3 py-2">
                    <span className={cn('text-[10px] px-2 py-0.5 rounded-full border inline-flex items-center gap-1', pmTone(r.pmKind))}>
                      {pmLabel(r.pmKind)}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right text-xs tabular-nums">
                    {r.pmRemaining === null ? '—' : `${r.pmRemaining.toLocaleString()} mi`}
                  </td>
                  <td className="px-3 py-2 text-right text-xs tabular-nums text-muted-foreground">
                    {r.v.currentMileage ? r.v.currentMileage.toLocaleString() : '—'}
                  </td>
                  <td className="px-3 py-2">
                    <span className={cn('text-[10px] px-2 py-0.5 rounded-full border inline-flex items-center gap-1', ct.cls)}>
                      {compLabel(r.comp.kind)}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{exp}</td>
                  <td className="px-3 py-2 text-right text-xs tabular-nums">
                    {r.comp.daysRemaining === null ? '—' : `${r.comp.daysRemaining}d`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] text-muted-foreground">
        Showing {sorted.length} of {rows.length} {tab.toLowerCase()}{rows.length === 1 ? '' : 's'}. Click any row to open in the company workspace.
      </p>
    </div>
  );
}
