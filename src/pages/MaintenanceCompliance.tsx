import { useEffect, useMemo, useState, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  ShieldCheck, Wrench, Search, ArrowUp, ArrowDown, AlertTriangle, X,
  ChevronsUpDown, RefreshCw, Upload, ExternalLink, FilterX, FileDown,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription,
} from '@/components/ui/sheet';
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from '@/components/ui/tooltip';
import { useFleet } from '@/store/FleetContext';
import { useBranding } from '@/store/BrandingContext';
import { useDebounce } from '@/hooks/useDebounce';
import { computeComplianceStatus, complianceTone, type ComplianceKind } from '@/lib/compliance';
import { computeMaintenance } from '@/components/MaintenancePanel';
import { VehicleAccordionTabs } from '@/components/vehicle/VehicleAccordionTabs';
import { Lightbox } from '@/components/Lightbox';
import type { Vehicle } from '@/types';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { exportFleetToExcel, buildFleetExportRows, categoryLabelFn } from '@/lib/fleetExport';

type PmKind = 'valid' | 'warning' | 'critical' | 'overdue' | 'disabled';
type SortKey = 'unit' | 'company' | 'driver' | 'mileage' | 'pmRemaining' | 'compExp' | 'daysRemaining';
type SortDir = 'asc' | 'desc';
type StatusBucket = 'expired' | 'critical' | 'dueSoon' | 'missing';
type PanelTab = 'overview' | 'maintenance' | 'compliance' | 'files' | 'history';

interface RowData {
  v: Vehicle;
  companyName: string;
  comp: ReturnType<typeof computeComplianceStatus>;
  pmKind: PmKind;
  pmRemaining: number | null;
  buckets: Set<StatusBucket>;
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
    default: return 'text-muted-foreground border-border bg-muted/40';
  }
}
const pmLabel = (k: PmKind) =>
  ({ valid: 'Valid', warning: 'Due Soon', critical: 'Critical', overdue: 'Overdue', disabled: 'Disabled' } as const)[k];
const compLabel = (k: ComplianceKind) =>
  ({ valid: 'Valid', warning: 'Due Soon', critical: 'Critical', expired: 'Expired', missing: 'Missing' } as const)[k];

/** Unified operational buckets combining PM + Compliance signals. */
function bucketsFor(comp: ReturnType<typeof computeComplianceStatus>, pm: PmKind): Set<StatusBucket> {
  const out = new Set<StatusBucket>();
  if (comp.kind === 'expired' || pm === 'overdue') out.add('expired');
  if (comp.kind === 'critical' || pm === 'critical') out.add('critical');
  if (comp.kind === 'warning' || pm === 'warning') out.add('dueSoon');
  if (comp.kind === 'missing') out.add('missing');
  return out;
}

export default function MaintenanceCompliance() {
  const { state, updateVehicle } = useFleet();
  const { branding } = useBranding();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();

  // ---- URL-driven initial filters ----
  const initialBucket = (params.get('status') as StatusBucket | null) || null;
  const initialPm = params.get('pm') || 'all';
  const initialComp = params.get('compliance') || 'all';
  const initialCategory = params.get('category') || 'all';

  const [tab, setTab] = useState<'Truck' | 'Trailer'>('Truck');
  const [searchInput, setSearchInput] = useState('');
  const search = useDebounce(searchInput, 200);
  const [companyId, setCompanyId] = useState<string>('all');
  const [driver, setDriver] = useState<string>('all');
  const [pmFilter, setPmFilter] = useState<string>(initialPm);
  const [compFilter, setCompFilter] = useState<string>(initialComp);
  const [recordCategory, setRecordCategory] = useState<string>(
    ['all', 'maintenance', 'compliance'].includes(initialCategory) ? initialCategory : 'all'
  );
  const [dueWindow, setDueWindow] = useState<string>('all');
  const [bucket, setBucket] = useState<StatusBucket | null>(initialBucket);
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir } | null>({ key: 'daysRemaining', dir: 'asc' });
  const [exporting, setExporting] = useState(false);

  // ---- Slide panel state ----
  const [panelVehicleId, setPanelVehicleId] = useState<string | null>(null);
  const [panelTab, setPanelTab] = useState<PanelTab>('overview');
  const [lightbox, setLightbox] = useState<{ url: string; type: 'image' | 'video'; name?: string } | null>(null);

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
          buckets: bucketsFor(comp, pm.kind),
        };
      });
  }, [state.vehicles, companyMap, tab]);

  const drivers = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => { if (r.v.assignedDriver) set.add(r.v.assignedDriver); });
    return Array.from(set).sort();
  }, [rows]);

  const summary = useMemo(() => {
    const out = { expired: 0, critical: 0, dueSoon: 0, missing: 0 };
    rows.forEach((r) => {
      if (r.buckets.has('expired')) out.expired++;
      if (r.buckets.has('critical')) out.critical++;
      if (r.buckets.has('dueSoon')) out.dueSoon++;
      if (r.buckets.has('missing')) out.missing++;
    });
    return out;
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (bucket && !r.buckets.has(bucket)) return false;
      if (companyId !== 'all' && r.v.companyId !== companyId) return false;
      if (driver !== 'all' && r.v.assignedDriver !== driver) return false;
      if (pmFilter !== 'all' && r.pmKind !== pmFilter) return false;
      if (compFilter !== 'all' && r.comp.kind !== compFilter) return false;
      // Record Category filter
      if (recordCategory !== 'all') {
        const hasPM = r.v.maintenanceEnabled === true && r.pmKind !== 'disabled';
        const hasComp = r.comp.active !== null;
        if (recordCategory === 'maintenance' && !hasPM) return false;
        if (recordCategory === 'compliance' && !hasComp) return false;
      }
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
        const hay = [r.v.unitNumber, r.v.vin, r.v.assignedDriver, r.companyName, r.v.notes]
          .filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, bucket, companyId, driver, pmFilter, compFilter, recordCategory, dueWindow]);

  const sorted = useMemo(() => {
    if (!sort) return filtered;
    const arr = [...filtered];
    const dir = sort.dir === 'asc' ? 1 : -1;
    const num = (n: number | null | undefined) =>
      (n === null || n === undefined || Number.isNaN(n) ? Number.POSITIVE_INFINITY : n);
    arr.sort((a, b) => {
      switch (sort.key) {
        case 'unit': return a.v.unitNumber.localeCompare(b.v.unitNumber, undefined, { numeric: true }) * dir;
        case 'company': return a.companyName.localeCompare(b.companyName) * dir;
        case 'driver': return (a.v.assignedDriver || '').localeCompare(b.v.assignedDriver || '') * dir;
        case 'mileage': return (num(a.v.currentMileage) - num(b.v.currentMileage)) * dir;
        case 'pmRemaining': return (num(a.pmRemaining) - num(b.pmRemaining)) * dir;
        case 'compExp': {
          const ax = a.comp.active ? new Date(a.comp.active.expirationDate).getTime() : Infinity;
          const bx = b.comp.active ? new Date(b.comp.active.expirationDate).getTime() : Infinity;
          return (ax - bx) * dir;
        }
        case 'daysRemaining': return (num(a.comp.daysRemaining) - num(b.comp.daysRemaining)) * dir;
        default: return 0;
      }
    });
    return arr;
  }, [filtered, sort]);

  // 3-state sort cycle: asc → desc → none
  const toggleSort = (key: SortKey) => {
    setSort((s) => {
      if (!s || s.key !== key) return { key, dir: 'asc' };
      if (s.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  };

  // Build filter state for export filename generation
  const fleetExportFilters = useMemo(() => ({
    tab,
    companyName: companyId !== 'all' ? companyMap.get(companyId) : undefined,
    driver: driver !== 'all' ? driver : undefined,
    pmFilter,
    compFilter,
    categoryFilter: recordCategory,
    bucketLabel: bucket || undefined,
  }), [tab, companyId, companyMap, driver, pmFilter, compFilter, recordCategory, bucket]);

  const handleExport = useCallback(async () => {
    if (sorted.length === 0) {
      toast.error('No records available to export.');
      return;
    }
    setExporting(true);

    await new Promise(resolve => setTimeout(resolve, 100));

    try {
      const exportRows = buildFleetExportRows(sorted as Parameters<typeof buildFleetExportRows>[0]);
      await exportFleetToExcel(exportRows, fleetExportFilters, branding.name);
      toast.success(
        `Exported ${exportRows.length} record${exportRows.length === 1 ? '' : 's'} to Excel`,
      );
    } catch (err) {
      console.error('Fleet export failed:', err);
      toast.error('Failed to export records. Please try again.');
    } finally {
      setExporting(false);
    }
  }, [sorted, fleetExportFilters, branding.name]);

  // Sync key filters into URL (shareable + dashboard deep-links)
  useEffect(() => {
    const next = new URLSearchParams(params);
    if (bucket) { next.set('status', bucket); } else { next.delete('status'); }
    if (pmFilter !== 'all') { next.set('pm', pmFilter); } else { next.delete('pm'); }
    if (compFilter !== 'all') { next.set('compliance', compFilter); } else { next.delete('compliance'); }
    if (recordCategory !== 'all') { next.set('category', recordCategory); } else { next.delete('category'); }
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bucket, pmFilter, compFilter, recordCategory]);

  const applyQuickFilter = (b: StatusBucket) => {
    setPmFilter('all'); setCompFilter('all'); setDueWindow('all');
    setBucket((prev) => (prev === b ? null : b));
  };

  const clearAll = () => {
    setSearchInput(''); setCompanyId('all'); setDriver('all');
    setPmFilter('all'); setCompFilter('all'); setRecordCategory('all'); setDueWindow('all');
    setBucket(null); setSort({ key: 'daysRemaining', dir: 'asc' });
  };

  const openPanel = (vehicleId: string, t: PanelTab = 'overview') => {
    setPanelVehicleId(vehicleId);
    setPanelTab(t);
  };

  const panelVehicle = panelVehicleId
    ? state.vehicles.find((v) => v.id === panelVehicleId) || null
    : null;

  const SortHeader = ({ k, label, align = 'left' }: { k: SortKey; label: string; align?: 'left' | 'right' }) => {
    const active = sort?.key === k;
    return (
      <button
        onClick={() => toggleSort(k)}
        className={cn(
          'inline-flex items-center gap-1 hover:text-foreground transition-colors',
          align === 'right' && 'flex-row-reverse',
        )}
      >
        {label}
        {active
          ? (sort!.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)
          : <ChevronsUpDown className="h-3 w-3 opacity-30" />}
      </button>
    );
  };

  // Active filter chips
  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (bucket) chips.push({ key: 'b', label: ({ expired: 'Expired', critical: 'Critical', dueSoon: 'Due Soon', missing: 'Missing' } as const)[bucket], clear: () => setBucket(null) });
  if (search.trim()) chips.push({ key: 's', label: `Search: ${search.trim()}`, clear: () => setSearchInput('') });
  if (companyId !== 'all') chips.push({ key: 'c', label: `Company: ${companyMap.get(companyId) || companyId}`, clear: () => setCompanyId('all') });
  if (driver !== 'all') chips.push({ key: 'd', label: `Driver: ${driver}`, clear: () => setDriver('all') });
  if (recordCategory !== 'all') chips.push({ key: 'rc', label: `Category: ${categoryLabelFn(recordCategory)}`, clear: () => setRecordCategory('all') });
  if (pmFilter !== 'all') chips.push({ key: 'p', label: `PM: ${pmLabel(pmFilter as PmKind)}`, clear: () => setPmFilter('all') });
  if (compFilter !== 'all') chips.push({ key: 'cf', label: `Compliance: ${compLabel(compFilter as ComplianceKind)}`, clear: () => setCompFilter('all') });
  if (dueWindow !== 'all') chips.push({ key: 'w', label: `Window: ${dueWindow === 'expired' ? 'Expired' : dueWindow + 'd'}`, clear: () => setDueWindow('all') });

  return (
    <TooltipProvider delayDuration={150}>
      <div className="max-w-[1600px] mx-auto animate-fade-in space-y-4">
        {/* Header */}
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Fleet Maintenance &amp; Compliance
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Operational control center for PM services and compliance inspections
          </p>
        </div>

        {/* Summary strip — unified operational buckets */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {[
            { key: 'expired' as const, label: 'Expired', count: summary.expired, cls: 'text-rose-500 border-rose-500/30 hover:bg-rose-500/10' },
            { key: 'critical' as const, label: 'Critical', count: summary.critical, cls: 'text-orange-500 border-orange-500/30 hover:bg-orange-500/10' },
            { key: 'dueSoon' as const, label: 'Due Soon', count: summary.dueSoon, cls: 'text-amber-500 border-amber-500/30 hover:bg-amber-500/10' },
            { key: 'missing' as const, label: 'Missing', count: summary.missing, cls: 'text-muted-foreground border-border hover:bg-muted/40' },
          ].map((c) => {
            const active = bucket === c.key;
            return (
              <button
                key={c.key}
                onClick={() => applyQuickFilter(c.key)}
                className={cn(
                  'surface-1 rounded-lg border px-4 py-3 text-left transition-all flex items-center justify-between',
                  c.cls,
                  active && 'ring-2 ring-primary/50 bg-primary/5',
                )}
              >
                <div>
                  <div className="text-[10px] uppercase tracking-wider opacity-80">{c.label}</div>
                  <div className="text-xl font-semibold mt-0.5 text-foreground tabular-nums">{c.count}</div>
                </div>
                <AlertTriangle className="h-4 w-4 opacity-60" />
              </button>
            );
          })}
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
        <div className="space-y-2">
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2">
            <div className="relative col-span-2 md:col-span-2 lg:col-span-2">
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
            <Select value={recordCategory} onValueChange={setRecordCategory}>
              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Category" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Records</SelectItem>
                <SelectItem value="maintenance">Maintenance Only</SelectItem>
                <SelectItem value="compliance">Compliance Only</SelectItem>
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
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={exporting || sorted.length === 0}
              className="h-8 shrink-0 gap-1.5 text-xs"
              title={sorted.length === 0 ? 'No records available to export' : 'Export to Excel'}
            >
              <FileDown className="h-3.5 w-3.5" />
              {exporting ? 'Exporting…' : 'Export'}
            </Button>
          </div>
          {/* Mobile filter overflow: scrollable row */}
          <div className="flex md:hidden gap-2 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-none">
            <Select value={companyId} onValueChange={setCompanyId}>
              <SelectTrigger className="h-8 text-xs w-[130px] shrink-0"><SelectValue placeholder="Company" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All companies</SelectItem>
                {state.companies.map((c) => (<SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>))}
              </SelectContent>
            </Select>
            <Select value={driver} onValueChange={setDriver}>
              <SelectTrigger className="h-8 text-xs w-[120px] shrink-0"><SelectValue placeholder="Driver" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All drivers</SelectItem>
                {drivers.map((d) => (<SelectItem key={d} value={d}>{d}</SelectItem>))}
              </SelectContent>
            </Select>
            <Select value={recordCategory} onValueChange={setRecordCategory}>
              <SelectTrigger className="h-8 text-xs w-[130px] shrink-0"><SelectValue placeholder="Category" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Records</SelectItem>
                <SelectItem value="maintenance">Maintenance Only</SelectItem>
                <SelectItem value="compliance">Compliance Only</SelectItem>
              </SelectContent>
            </Select>
            <Select value={pmFilter} onValueChange={setPmFilter}>
              <SelectTrigger className="h-8 text-xs w-[120px] shrink-0"><SelectValue placeholder="PM" /></SelectTrigger>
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
              <SelectTrigger className="h-8 text-xs w-[130px] shrink-0"><SelectValue placeholder="Compliance" /></SelectTrigger>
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
              <SelectTrigger className="h-8 text-xs w-[130px] shrink-0"><SelectValue placeholder="Window" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any window</SelectItem>
                <SelectItem value="15">Due in 15 days</SelectItem>
                <SelectItem value="30">Due in 30 days</SelectItem>
                <SelectItem value="60">Due in 60 days</SelectItem>
                <SelectItem value="expired">Expired only</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={exporting || sorted.length === 0}
              className="h-8 shrink-0 gap-1.5 text-xs"
              title={sorted.length === 0 ? 'No records available to export' : 'Export to Excel'}
            >
              <FileDown className="h-3.5 w-3.5" />
              {exporting ? 'Exporting…' : 'Export'}
            </Button>
          </div>

          {(chips.length > 0 || sort?.key !== 'daysRemaining' || sort?.dir !== 'asc') && (
            <div className="flex items-center gap-2 flex-wrap">
              {chips.map((c) => (
                <button
                  key={c.key}
                  onClick={c.clear}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border border-border bg-muted/40 hover:bg-muted text-foreground transition-colors"
                >
                  {c.label}
                  <X className="h-3 w-3 opacity-60" />
                </button>
              ))}
              <Button
                variant="ghost"
                size="sm"
                onClick={clearAll}
                className="h-6 text-[11px] px-2 text-muted-foreground hover:text-foreground"
              >
                <FilterX className="h-3 w-3 mr-1" /> Clear filters
              </Button>
            </div>
          )}
        </div>

        {/* Table — card view on mobile, table on tablet+ */}
        <div className="surface-1 rounded-lg border border-border overflow-hidden">
          {/* Mobile card view */}
          <div className="block lg:hidden divide-y divide-border">
            {sorted.length === 0 ? (
              <div className="px-3 py-12 text-center text-sm text-muted-foreground">
                <div className="flex flex-col items-center gap-2">
                  <Search className="h-5 w-5 opacity-40" />
                  <span>No vehicles match the current filters.</span>
                  {chips.length > 0 && (
                    <Button variant="link" size="sm" onClick={clearAll} className="h-auto p-0 text-xs">
                      Clear all filters
                    </Button>
                  )}
                </div>
              </div>
            ) : sorted.map((r) => {
              const ct = complianceTone(r.comp.kind);
              const exp = r.comp.active ? new Date(r.comp.active.expirationDate).toLocaleDateString() : '—';
              return (
                <div
                  key={r.v.id}
                  onClick={() => openPanel(r.v.id, 'overview')}
                  className="px-3 py-3 hover:bg-accent/30 cursor-pointer transition-colors space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm font-semibold">{r.v.unitNumber}</span>
                    <span className="text-xs text-muted-foreground">{r.companyName}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={cn('text-[10px] px-2 py-0.5 rounded-full border inline-flex items-center gap-1 shrink-0 whitespace-nowrap', pmTone(r.pmKind))}>
                      <Wrench className="h-2.5 w-2.5" /> {pmLabel(r.pmKind)}
                    </span>
                    <span className={cn('text-[10px] px-2 py-0.5 rounded-full border inline-flex items-center gap-1 shrink-0 whitespace-nowrap', ct.cls)}>
                      <ShieldCheck className="h-2.5 w-2.5" /> {compLabel(r.comp.kind)}
                    </span>
                    {r.pmRemaining !== null && (
                      <span className="text-[10px] text-muted-foreground">{r.pmRemaining.toLocaleString()} mi</span>
                    )}
                    {r.comp.daysRemaining !== null && (
                      <span className="text-[10px] tabular-nums">{r.comp.daysRemaining}d</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{r.v.assignedDriver || '—'} · {[r.v.model, r.v.year].filter(Boolean).join(' • ') || '—'}</span>
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <ActionIcon label="Renew" onClick={() => openPanel(r.v.id, 'compliance')}>
                        <RefreshCw className="h-3 w-3" />
                      </ActionIcon>
                      <ActionIcon label="Upload" onClick={() => openPanel(r.v.id, 'files')}>
                        <Upload className="h-3 w-3" />
                      </ActionIcon>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {/* Desktop table */}
          <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-card/95 backdrop-blur border-b border-border text-[10px] uppercase tracking-wider font-medium text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 text-left"><SortHeader k="unit" label="Unit" /></th>
                <th className="px-3 py-2.5 text-left"><SortHeader k="company" label="Company" /></th>
                <th className="px-3 py-2.5 text-left"><SortHeader k="driver" label="Driver" /></th>
                <th className="px-3 py-2.5 text-left">Vehicle</th>
                <th className="px-3 py-2.5 text-left">VIN</th>
                <th className="px-3 py-2.5 text-left">PM</th>
                <th className="px-3 py-2.5 text-right"><SortHeader k="pmRemaining" label="PM Remaining" align="right" /></th>
                <th className="px-3 py-2.5 text-right"><SortHeader k="mileage" label="Mileage" align="right" /></th>
                <th className="px-3 py-2.5 text-left">Compliance</th>
                <th className="px-3 py-2.5 text-left"><SortHeader k="compExp" label="Expires" /></th>
                <th className="px-3 py-2.5 text-right"><SortHeader k="daysRemaining" label="Days Left" align="right" /></th>
                <th className="px-3 py-2.5 text-right pr-4">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sorted.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-3 py-12 text-center text-sm text-muted-foreground">
                    <div className="flex flex-col items-center gap-2">
                      <Search className="h-5 w-5 opacity-40" />
                      <span>No vehicles match the current filters.</span>
                      {chips.length > 0 && (
                        <Button variant="link" size="sm" onClick={clearAll} className="h-auto p-0 text-xs">
                          Clear all filters
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : sorted.map((r) => {
                const ct = complianceTone(r.comp.kind);
                const exp = r.comp.active ? new Date(r.comp.active.expirationDate).toLocaleDateString() : '—';
                return (
                  <tr
                    key={r.v.id}
                    onClick={() => openPanel(r.v.id, 'overview')}
                    className="border-b border-border last:border-b-0 hover:bg-accent/30 cursor-pointer transition-colors"
                  >
                    <td className="px-3 py-2 font-mono text-sm font-semibold align-top">
                      <div className="flex flex-col gap-1">
                        <span>{r.v.unitNumber}</span>
                        <div className="flex flex-col gap-0.5">
                          <span className={cn('text-[9px] px-1 py-0.5 rounded border inline-flex items-center gap-1 w-fit shrink-0 whitespace-nowrap', pmTone(r.pmKind))}>
                            <Wrench className="h-2.5 w-2.5" /> {pmLabel(r.pmKind)}
                          </span>
                          <span className={cn('text-[9px] px-1 py-0.5 rounded border inline-flex items-center gap-1 w-fit shrink-0 whitespace-nowrap', ct.cls)}>
                            <ShieldCheck className="h-2.5 w-2.5" /> {compLabel(r.comp.kind)}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground truncate max-w-[160px]" title={r.companyName}>{r.companyName}</td>
                    <td className="px-3 py-2 text-xs">{r.v.assignedDriver || '—'}</td>
                    <td className="px-3 py-2 text-xs">{[r.v.model, r.v.year].filter(Boolean).join(' • ') || '—'}</td>
                    <td className="px-3 py-2 text-xs font-mono text-muted-foreground truncate max-w-[160px]" title={r.v.vin}>{r.v.vin || '—'}</td>
                    <td className="px-3 py-2">
                      <span className={cn('text-[10px] px-2 py-0.5 rounded-full border inline-flex items-center gap-1 shrink-0 whitespace-nowrap', pmTone(r.pmKind))}>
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
                      <span className={cn('text-[10px] px-2 py-0.5 rounded-full border inline-flex items-center gap-1 shrink-0 whitespace-nowrap', ct.cls)}>
                        {compLabel(r.comp.kind)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{exp}</td>
                    <td className="px-3 py-2 text-right text-xs tabular-nums">
                      {r.comp.daysRemaining === null ? '—' : `${r.comp.daysRemaining}d`}
                    </td>
                    <td
                      className="px-2 py-2 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-0.5">
                        <ActionIcon label="Renew inspection" onClick={() => openPanel(r.v.id, 'compliance')}>
                          <RefreshCw className="h-3.5 w-3.5" />
                        </ActionIcon>
                        <ActionIcon label="Update PM" onClick={() => openPanel(r.v.id, 'maintenance')}>
                          <Wrench className="h-3.5 w-3.5" />
                        </ActionIcon>
                        <ActionIcon label="Upload file" onClick={() => openPanel(r.v.id, 'files')}>
                          <Upload className="h-3.5 w-3.5" />
                        </ActionIcon>
                        <ActionIcon
                          label="Open in company workspace"
                          onClick={() => {
                            const tabKey = r.v.type === 'Trailer' ? 'trailers' : 'trucks';
                            navigate(`/companies?company=${r.v.companyId}&vehicle=${r.v.id}&tab=${tabKey}`);
                          }}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </ActionIcon>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>

        <p className="text-[11px] text-muted-foreground">
          Showing {sorted.length} of {rows.length} {tab.toLowerCase()}{rows.length === 1 ? '' : 's'}. Click any row to open the operational panel.
        </p>
      </div>

      {/* Slide panel */}
      <Sheet open={!!panelVehicle} onOpenChange={(o) => { if (!o) setPanelVehicleId(null); }}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-[760px] overflow-y-auto p-0"
        >
          {panelVehicle && (
            <>
              <SheetHeader className="px-5 pt-5 pb-3 border-b border-border bg-card sticky top-0 z-10">
                <SheetTitle className="flex items-center gap-2 text-base">
                  <span className="font-mono">Unit {panelVehicle.unitNumber}</span>
                  <span className="text-xs text-muted-foreground font-normal">
                    · {companyMap.get(panelVehicle.companyId) || '—'}
                  </span>
                </SheetTitle>
                <SheetDescription className="text-xs">
                  Operational workspace — edits sync everywhere.
                </SheetDescription>
              </SheetHeader>
              <div className="p-4">
                <VehicleAccordionTabs
                  key={`${panelVehicle.id}-${panelTab}`}
                  vehicle={panelVehicle}
                  defaultTab={panelTab}
                  onUpdate={(patch) => {
                    // Read latest vehicle from state to avoid stale closure
                    const latest = state.vehicles.find(v => v.id === panelVehicleId);
                    if (latest) updateVehicle({ ...latest, ...patch });
                  }}
                  onOpenLightbox={(url, type, name) => setLightbox({ url, type, name })}
                />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {lightbox && (
        <Lightbox
          url={lightbox.url}
          type={lightbox.type}
          name={lightbox.name}
          onClose={() => setLightbox(null)}
        />
      )}
    </TooltipProvider>
  );
}

function ActionIcon({
  label, onClick, children,
}: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          onClick={onClick}
          className="h-7 w-7 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors focus:outline-none focus:ring-2 focus:ring-ring"
          aria-label={label}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="text-[11px]">{label}</TooltipContent>
    </Tooltip>
  );
}
