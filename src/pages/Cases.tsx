import { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import { useFleet } from '@/store/FleetContext';
import { useBranding } from '@/store/BrandingContext';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search, FolderOpen, FileDown, FileSpreadsheet, FileText, X, UserPlus, Keyboard } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/common/EmptyState';
import { useCompanyUsers } from '@/hooks/useCompanyUsers';
import { JsonLd, collectionPage } from '@/components/seo/JsonLd';
import { StatusBadge } from '@/components/StatusBadge';
import { VinDisplay } from '@/components/VinDisplay';
import { formatModelYear } from '@/lib/vehicleFormat';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CaseFormDialog } from '@/components/CaseFormDialog';
import { ShiftHandoffButton } from '@/components/cases/ShiftHandoffButton';
import { evaluateReleaseEligibility } from '@/lib/vehicleStatusSync';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { activationFocus, activationProps, cn } from '@/lib/utils';
import { exportCasesToExcel, exportCasesToCsv, exportCasesToPdf, buildExportRows, type CaseCostSplit } from '@/lib/caseExport';
import { useFleetExtras } from '@/lib/fleetExtras';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';

interface BulkReleasePrompt {
  caseId: string;
  caseNumber: string;
  offer: boolean;
  releaseStatus: string | null;
  blockers: { id: string; caseNumber: string }[];
  reason?: string;
  vehicleId: string;
  vehicleLabel: string;
  previousStatus: string | null;
}

export default function Cases() {
  const { state, updateCaseStatus, patchCase, changeVehicleStatus } = useFleet();
  const [releaseQueue, setReleaseQueue] = useState<BulkReleasePrompt[]>([]);
  const [releaseBusy, setReleaseBusy] = useState(false);
  const { users: staff } = useCompanyUsers();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const { branding } = useBranding();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [companyFilter, setCompanyFilter] = useState('all');
  const [showCreate, setShowCreate] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { paymentBreakdowns } = useFleetExtras();

  // "Add first case" buttons elsewhere link here with ?new=1
  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setShowCreate(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Live status counts (only shown when count > 0)
  const statusCounts = useMemo(() => {
    const counts = new Map<string, number>();
    state.cases.forEach(c => counts.set(c.statusId, (counts.get(c.statusId) || 0) + 1));
    return state.statuses
      .filter(s => (counts.get(s.id) || 0) > 0)
      .sort((a, b) => a.order - b.order)
      .map(s => ({ status: s, count: counts.get(s.id) || 0 }));
  }, [state.cases, state.statuses]);

  const paymentsByCase = useMemo(() => {
    const m = new Map<string, number>();
    state.payments.forEach(p => m.set(p.caseId, (m.get(p.caseId) || 0) + Number(p.amount || 0)));
    return m;
  }, [state.payments]);

  // Savings per case (total savings amount across all payments for this case)
  const savingsByCase = useMemo(() => {
    const m = new Map<string, { total: number; reasons: string[] }>();
    state.payments.forEach(p => {
      if (p.savingsAmount && p.savingsAmount > 0) {
        const entry = m.get(p.caseId) || { total: 0, reasons: [] };
        entry.total += p.savingsAmount;
        if (p.savingsReason) entry.reasons.push(p.savingsReason.toLowerCase());
        m.set(p.caseId, entry);
      }
    });
    return m;
  }, [state.payments]);

  // Unique companies that have cases, sorted alphabetically
  const companyOptions = useMemo(() => {
    const companyIdsWithCases = new Set(state.cases.map(c => c.companyId));
    return state.companies
      .filter(c => companyIdsWithCases.has(c.id))
      .map(c => ({ id: c.id, name: c.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [state.cases, state.companies]);

  const filtered = state.cases
    .filter(c => {
      if (statusFilter !== 'all' && c.statusId !== statusFilter) return false;
      if (companyFilter !== 'all' && c.companyId !== companyFilter) return false;
      if (search) {
        const q = search.toLowerCase().trim();
        const qNorm = q.replace(/^\$/, '');
        const company = state.companies.find(co => co.id === c.companyId);
        const vehicle = state.vehicles.find(v => v.id === c.vehicleId);
        const total = paymentsByCase.get(c.id) || 0;
        const savings = savingsByCase.get(c.id);
        const hay = [
          c.caseNumber, c.issueDescription, c.driverName,
          company?.name,
          vehicle?.unitNumber, vehicle?.vin, vehicle?.model, vehicle?.year ? String(vehicle.year) : '',
          c.address, c.responsibleParty, c.category,
          total ? total.toFixed(2) : '',
          total ? `$${total.toFixed(2)}` : '',
          // Savings searchable
          savings ? savings.total.toFixed(2) : '',
          savings ? `$${savings.total.toFixed(2)}` : '',
          savings ? `saved $${savings.total.toFixed(2)}` : '',
          ...(savings?.reasons || []),
        ].filter(Boolean).join(' ').toLowerCase();
        return hay.includes(q) || hay.includes(qNorm);
      }
      return true;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const filteredIds = filtered.map(c => c.id);
  const allSelected = filteredIds.length > 0 && filteredIds.every(id => selected.has(id));
  const someSelected = selected.size > 0;

  const toggleOne = (id: string) =>
    setSelected(prev => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(filteredIds));
  const clearSelection = () => setSelected(new Set());

  // Drop selections that are no longer visible after filtering
  const filteredKey = filteredIds.join(',');
  useEffect(() => {
    setSelected(prev => {
      const visible = new Set(filteredKey ? filteredKey.split(',') : []);
      const n = new Set([...prev].filter(id => visible.has(id)));
      return n.size === prev.size ? prev : n;
    });
  }, [filteredKey]);

  const bulkStatus = async (statusId: string) => {
    const status = state.statuses.find(s => s.id === statusId);
    const ids = [...selected];
    const results = await Promise.all(ids.map(id => updateCaseStatus(id, statusId)));
    const failed = results.filter(ok => !ok).length;
    if (failed > 0) {
      toast.error(`Could not move ${failed} of ${ids.length} case${ids.length === 1 ? '' : 's'}. Please try again.`);
    } else {
      toast.success(`${ids.length} case${ids.length === 1 ? '' : 's'} moved to ${status?.name ?? 'new status'}`);
    }
    // Final statuses never auto-change; offer the release for each moved case.
    if (status?.isFinal && state.autoStatusSync.enabled) {
      const movedIds = new Set(ids.filter((_, i) => results[i]));
      const updatedCases = state.cases.map(c =>
        movedIds.has(c.id) ? { ...c, statusId } : c,
      );
      const prompts: BulkReleasePrompt[] = [];
      for (const c of updatedCases) {
        if (!movedIds.has(c.id)) continue;
        const eligibility = evaluateReleaseEligibility({
          caseItem: c,
          cases: updatedCases,
          vehicles: state.vehicles,
          statuses: state.statuses,
          config: state.autoStatusSync,
          vehicleStatuses: state.dropdowns.vehicleStatuses,
        });
        const vehicle = state.vehicles.find(v => v.id === c.vehicleId);
        if (!vehicle) continue;
        if (!eligibility.offer && eligibility.blockers.length === 0) continue;
        prompts.push({
          caseId: c.id,
          caseNumber: c.caseNumber,
          offer: eligibility.offer,
          releaseStatus: eligibility.releaseStatus,
          blockers: eligibility.blockers,
          reason: eligibility.reason,
          vehicleId: vehicle.id,
          vehicleLabel: `${vehicle.type} ${vehicle.unitNumber}`,
          previousStatus: vehicle.status ?? null,
        });
      }
      if (prompts.length > 0) setReleaseQueue(prev => [...prev, ...prompts]);
    }
    clearSelection();
  };

  const currentRelease = releaseQueue[0];

  const dismissRelease = () => setReleaseQueue(prev => prev.slice(1));

  const confirmRelease = async () => {
    if (!currentRelease || !currentRelease.offer || !currentRelease.releaseStatus) return;
    if (releaseBusy) return;
    setReleaseBusy(true);
    const result = await changeVehicleStatus({
      vehicleId: currentRelease.vehicleId,
      newStatus: currentRelease.releaseStatus,
      reason: `Case ${currentRelease.caseNumber} resolved — vehicle released by dispatcher`,
      caseId: currentRelease.caseId,
      caseNumber: currentRelease.caseNumber,
      expectedStatus: currentRelease.previousStatus,
    });
    setReleaseBusy(false);
    if (result.ok) {
      toast.success(`${currentRelease.vehicleLabel} status set to ${currentRelease.releaseStatus}`);
      dismissRelease();
    } else if (result.conflict) {
      toast.error('Vehicle status changed by someone else. Review the current status and try again.');
      dismissRelease();
    } else {
      toast.error('Failed to update vehicle status. Save was not applied.');
    }
  };

  const bulkAssign = async (agentId: string) => {
    const user = staff.find(u => u.id === agentId);
    const ids = [...selected];
    const results = await Promise.all(
      ids.map(id => patchCase(id, c => ({ ...c, agentId: agentId === 'none' ? undefined : agentId }))),
    );
    const failed = results.filter(ok => !ok).length;
    if (failed > 0) {
      toast.error(`Could not update ${failed} of ${ids.length} case${ids.length === 1 ? '' : 's'}. Please try again.`);
    } else {
      toast.success(
        agentId === 'none'
          ? `Unassigned ${ids.length} case${ids.length === 1 ? '' : 's'}`
          : `Assigned ${ids.length} case${ids.length === 1 ? '' : 's'} to ${user?.name ?? 'agent'}`,
      );
    }
    clearSelection();
  };

  // Keyboard shortcuts: "/" search, "N" new case, Ctrl/Cmd+A select all, Esc clear
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable || !!t.closest('[role="dialog"],[role="listbox"],[role="menu"]'));
      if (e.key === 'Escape' && !typing && selected.size) { clearSelection(); return; }
      if (typing || showCreate) return;
      if (e.key === '/') { e.preventDefault(); searchRef.current?.focus(); }
      else if ((e.key === 'n' || e.key === 'N') && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); setShowCreate(true); }
      else if ((e.key === 'a' || e.key === 'A') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); setSelected(new Set(filteredIds)); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const agentName = (id?: string) => (id ? staff.find(u => u.id === id)?.name : undefined);

  // Determine active filter state for export filename
  const activeFilters = useMemo(() => {
    const company = state.companies.find(co => co.id === companyFilter);
    const status = state.statuses.find(s => s.id === statusFilter);
    return {
      companyFilter,
      companyName: companyFilter !== 'all' ? company?.name : undefined,
      statusFilter,
      statusName: statusFilter !== 'all' ? status?.name : undefined,
      search,
    };
  }, [companyFilter, statusFilter, search, state.companies, state.statuses]);

  // Compute totals for the export summary
  const { totalPaid, totalSaved } = useMemo(() => {
    let tp = 0, ts = 0;
    for (const c of filtered) {
      tp += paymentsByCase.get(c.id) || 0;
      const s = savingsByCase.get(c.id);
      if (s) ts += s.total;
    }
    return { totalPaid: tp, totalSaved: ts };
  }, [filtered, paymentsByCase, savingsByCase]);

  const handleExport = useCallback(async (format: 'xlsx' | 'csv' | 'pdf' = 'xlsx') => {
    if (filtered.length === 0) {
      toast.error('No cases available to export.');
      return;
    }

    setExporting(true);

    // Use a small timeout to allow the UI to show the loading state
    await new Promise(resolve => setTimeout(resolve, 100));

    try {
      // Aggregate the optional parts/labor/towing split per case for the report.
      const costSplitsByCase = new Map<string, CaseCostSplit>();
      for (const p of state.payments) {
        const b = paymentBreakdowns[p.id];
        if (!b) continue;
        const entry = costSplitsByCase.get(p.caseId) || { parts: 0, labor: 0, towing: 0, other: 0 };
        entry.parts += Number(b.parts) || 0;
        entry.labor += Number(b.labor) || 0;
        entry.towing += Number(b.towing) || 0;
        entry.other += Number(b.other) || 0;
        costSplitsByCase.set(p.caseId, entry);
      }

      const exportRows = buildExportRows(
        filtered,
        state.companies,
        state.vehicles,
        state.statuses,
        paymentsByCase,
        savingsByCase,
        costSplitsByCase,
      );

      // Build status counts for the export
      const exportStatusCounts = state.statuses
        .map(s => ({
          name: s.name,
          count: filtered.filter(c => c.statusId === s.id).length,
        }))
        .filter(sc => sc.count > 0);

      if (format === 'csv') {
        exportCasesToCsv(exportRows, activeFilters, branding.name);
      } else if (format === 'pdf') {
        await exportCasesToPdf(
          exportRows,
          activeFilters,
          exportStatusCounts,
          totalPaid,
          totalSaved,
          branding.name,
        );
      } else {
        await exportCasesToExcel(exportRows, activeFilters, exportStatusCounts, totalPaid, totalSaved, branding.name);
      }
      toast.success(
        `Exported ${exportRows.length} case${exportRows.length === 1 ? '' : 's'} to ${format === 'csv' ? 'CSV' : format === 'pdf' ? 'PDF' : 'Excel'}`,
      );
    } catch (err) {
      console.error('Export failed:', err);
      toast.error('Failed to export cases. Please try again.');
    } finally {
      setExporting(false);
    }
  }, [filtered, state.companies, state.vehicles, state.statuses, state.payments, paymentsByCase, savingsByCase, paymentBreakdowns, activeFilters, totalPaid, totalSaved, branding.name]);

  return (
    <div className="max-w-6xl mx-auto animate-fade-in">
      <div className="flex flex-col sm:flex-row flex-wrap items-start sm:items-center justify-between gap-3 mb-6">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Cases</h1>
          <p className="text-sm text-muted-foreground mt-1">{state.cases.length} total cases</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden lg:inline-flex items-center gap-1.5 text-[11px] text-muted-foreground" title="Keyboard shortcuts">
            <Keyboard className="h-3.5 w-3.5" />
            <kbd className="px-1.5 py-0.5 rounded border border-border bg-muted font-mono">/</kbd> search
            <kbd className="px-1.5 py-0.5 rounded border border-border bg-muted font-mono">N</kbd> new
            <kbd className="px-1.5 py-0.5 rounded border border-border bg-muted font-mono">⌘A</kbd> select all
          </span>
          <ShiftHandoffButton />
                    <Button onClick={() => setShowCreate(true)} size="sm" className="shrink-0 whitespace-nowrap">
            <Plus className="h-4 w-4 mr-1" /> New Case
          </Button>
        </div>
      </div>

      {/* Status summary cards (live, only shown for statuses with count > 0) */}
      {statusCounts.length > 0 && (
        <div className="flex gap-2 mb-4 overflow-x-auto pb-2 -mx-2 px-2 snap-x snap-mandatory">
          <button
            onClick={() => setStatusFilter('all')}
            className={cn(
              'shrink-0 snap-start rounded-lg border px-2.5 sm:px-3 py-2 text-left transition-colors',
              statusFilter === 'all'
                ? 'border-primary/40 bg-primary/10 ring-1 ring-primary/30'
                : 'border-border bg-card hover:border-primary/20'
            )}
          >
            <div className="text-[11px] text-muted-foreground font-medium">Total</div>
            <div className="text-base sm:text-lg font-semibold leading-tight">{state.cases.length}</div>
          </button>
          {statusCounts.map(({ status, count }) => {
            const active = statusFilter === status.id;
            return (
              <button
                key={status.id}
                onClick={() => setStatusFilter(active ? 'all' : status.id)}
                className={cn(
                  'shrink-0 snap-start rounded-lg border px-2.5 sm:px-3 py-2 text-left transition-colors',
                  active ? 'ring-1' : 'hover:border-primary/20',
                )}
                style={{
                  borderColor: active ? status.color : undefined,
                  backgroundColor: active ? `${status.color}14` : undefined,
                  // @ts-expect-error CSS custom property not in csstype's Properties
                  '--tw-ring-color': active ? `${status.color}66` : undefined,
                }}
              >
                <div className="flex items-center gap-1.5 text-[11px] font-medium" style={{ color: status.color }}>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: status.color }} />
                  {status.name}
                </div>
                <div className="text-base sm:text-lg font-semibold leading-tight">{count}</div>
              </button>
            );
          })}
        </div>
      )}

      <JsonLd data={collectionPage('Fleet repair cases', `Service and repair cases tracked across the fleet in ${branding.name}.`, '/cases')} />

      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            ref={searchRef}
            aria-label="Search cases"
            placeholder="Search cases…  ( / )"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-[180px] h-10">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {state.statuses.map(s => (
              <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={companyFilter} onValueChange={setCompanyFilter}>
          <SelectTrigger className="w-full sm:w-[180px] h-10">
            <SelectValue placeholder="All Companies" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Companies</SelectItem>
            {companyOptions.map(co => (
              <SelectItem key={co.id} value={co.id}>{co.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              disabled={exporting || filtered.length === 0}
              className="shrink-0 gap-1.5 h-10"
              title={filtered.length === 0 ? 'No cases available to export' : 'Export the filtered cases'}
            >
              <FileDown className="h-4 w-4" />
              {exporting ? 'Exporting…' : 'Export'}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => handleExport('pdf')} className="gap-2">
              <FileText className="h-4 w-4" /> PDF report
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => handleExport('csv')} className="gap-2">
              <FileSpreadsheet className="h-4 w-4" /> CSV report
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => handleExport('xlsx')} className="gap-2">
              <FileSpreadsheet className="h-4 w-4" /> Excel workbook
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {someSelected && (
        <div className="sticky top-2 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-card/95 backdrop-blur px-3 py-2 shadow-lg animate-fade-in">
          <span className="text-sm font-medium mr-1">{selected.size} selected</span>
          <Select onValueChange={bulkStatus}>
            <SelectTrigger className="h-8 w-[160px] text-xs"><SelectValue placeholder="Change status" /></SelectTrigger>
            <SelectContent>
              {[...state.statuses].sort((a, b) => a.order - b.order).map(s => (
                <SelectItem key={s.id} value={s.id}>
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />{s.name}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select onValueChange={bulkAssign}>
            <SelectTrigger className="h-8 w-[160px] text-xs">
              <UserPlus className="h-3.5 w-3.5 mr-1 shrink-0" /><SelectValue placeholder="Assign to" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Unassigned</SelectItem>
              {staff.map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="ghost" size="sm" className="h-8 ml-auto gap-1 text-xs" onClick={clearSelection}>
            <X className="h-3.5 w-3.5" /> Clear <kbd className="hidden sm:inline ml-1 px-1 rounded border border-border font-mono text-[11px]">Esc</kbd>
          </Button>
        </div>
      )}

      <div className="surface-1 rounded-lg border border-border overflow-hidden">
        {filtered.length === 0 ? (
          state.cases.length === 0 ? (
            <EmptyState
              icon={FolderOpen}
              title="Add your first case"
              description="Track a repair from the first call to the final payment — all in one place."
              actionLabel="New case"
              onAction={() => setShowCreate(true)}
            />
          ) : (
            <div className="p-12 text-center">
              <Search className="h-6 w-6 text-muted-foreground/40 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">No cases match your filters.</p>
              <Button variant="link" size="sm" onClick={() => { setSearch(''); setStatusFilter('all'); setCompanyFilter('all'); }}>
                Clear filters
              </Button>
            </div>
          )
        ) : (
          <>
          {/* Mobile cards */}
          <div className="lg:hidden">
            <label className="flex items-center gap-2 px-3 py-2 border-b border-border text-xs text-muted-foreground">
              <Checkbox checked={allSelected} onCheckedChange={toggleAll} aria-label="Select all cases" className="!min-h-0 !h-5 !w-5" />
              Select all ({filtered.length})
            </label>
            <ul className="divide-y divide-border">
              {filtered.map(c => {
                const status = state.statuses.find(s => s.id === c.statusId);
                const company = state.companies.find(co => co.id === c.companyId);
                const vehicle = state.vehicles.find(v => v.id === c.vehicleId);
                const total = paymentsByCase.get(c.id) || 0;
                const agent = agentName(c.agentId);
                const isSel = selected.has(c.id);
                return (
                  <li key={c.id} className={cn('flex gap-3 px-3 py-3 transition-colors', isSel && 'bg-primary/5')}>
                    <Checkbox checked={isSel} onCheckedChange={() => toggleOne(c.id)} aria-label={`Select case ${c.caseNumber}`} className="mt-0.5 !min-h-0 !h-5 !w-5" />
                    <button type="button" onClick={() => navigate(`/cases/${c.id}`)} className="flex-1 min-w-0 text-left">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono font-semibold">{c.caseNumber}</span>
                        {status && <StatusBadge name={status.name} color={status.color} />}
                      </div>
                      <p className="text-sm mt-1 line-clamp-2">{c.issueDescription}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                        {vehicle && <span>{vehicle.type} <span className="text-foreground font-medium">{vehicle.unitNumber}</span></span>}
                        <span className="truncate max-w-[140px]">{company?.name || '—'}</span>
                        {c.driverName && <span>{c.driverName}</span>}
                        {agent && <span className="text-primary">@{agent}</span>}
                        {total > 0 && <span className="text-emerald-500 font-medium">${total.toFixed(2)}</span>}
                        <span>{format(new Date(c.createdAt), 'MMM d')}</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Desktop table */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full table-fixed">
              <thead>
                <tr className="border-b border-border">
                  <th className="w-11 pl-4 py-2.5">
                    <Checkbox checked={allSelected ? true : someSelected ? 'indeterminate' : false} onCheckedChange={toggleAll} aria-label="Select all cases" />
                  </th>
                  <th className="w-[88px] px-4 py-2.5 text-left text-[11px] font-medium text-muted-foreground">Case #</th>
                  <th className="w-24 px-4 py-2.5 text-left text-[11px] font-medium text-muted-foreground">Vehicle</th>
                  <th className="hidden w-[118px] px-4 py-2.5 text-left text-[11px] font-medium text-muted-foreground 2xl:table-cell">Model • Year</th>
                  <th className="hidden w-28 px-4 py-2.5 text-left text-[11px] font-medium text-muted-foreground 2xl:table-cell">VIN</th>
                  <th className="hidden w-[104px] px-4 py-2.5 text-left text-[11px] font-medium text-muted-foreground lg:table-cell">Driver</th>
                  <th className="w-32 px-4 py-2.5 text-left text-[11px] font-medium text-muted-foreground">Company</th>
                  <th className="hidden px-4 py-2.5 text-left text-[11px] font-medium text-muted-foreground lg:table-cell">Issue</th>
                  <th className="w-32 px-4 py-2.5 text-left text-[11px] font-medium text-muted-foreground">Status</th>
                  <th className="hidden w-[136px] px-4 py-2.5 text-left text-[11px] font-medium text-muted-foreground xl:table-cell">Paid</th>
                  <th className="hidden w-[108px] px-4 py-2.5 text-left text-[11px] font-medium text-muted-foreground xl:table-cell">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map(c => {
                  const status = state.statuses.find(s => s.id === c.statusId);
                  const company = state.companies.find(co => co.id === c.companyId);
                  const vehicle = state.vehicles.find(v => v.id === c.vehicleId);
                  return (
                    <tr
                      key={c.id}
                      {...activationProps<HTMLTableRowElement>(
                        () => navigate(`/cases/${c.id}`),
                        `Open case ${c.caseNumber}`,
                      )}
                      onClick={() => navigate(`/cases/${c.id}`)}
                      className={cn('group hover:bg-accent/50 cursor-pointer transition-colors', activationFocus, selected.has(c.id) && 'bg-primary/5')}
                    >
                      <td className="w-10 pl-4 py-2.5" onClick={e => e.stopPropagation()}>
                        <Checkbox checked={selected.has(c.id)} onCheckedChange={() => toggleOne(c.id)} aria-label={`Select case ${c.caseNumber}`} />
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="text-xs font-mono font-medium whitespace-nowrap">{c.caseNumber}</span>
                      </td>
                      <td className="px-4 py-2.5 text-sm break-words">
                        {vehicle ? (
                          <span>
                            <span className="text-muted-foreground text-xs">{vehicle.type}</span>{' '}
                            <span className="font-medium">{vehicle.unitNumber}</span>
                          </span>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground hidden 2xl:table-cell break-words">{formatModelYear(vehicle) || '—'}</td>
                      <td className="px-4 py-2.5 hidden 2xl:table-cell" onClick={e => e.stopPropagation()}><VinDisplay vin={vehicle?.vin} /></td>
                      <td className="px-4 py-2.5 text-sm hidden lg:table-cell break-words">{c.driverName}</td>
                      <td className="px-4 py-2.5 text-sm break-words">{company?.name || '—'}</td>
                      <td className="px-4 py-2.5 text-sm hidden lg:table-cell">
                        <span className="block truncate text-muted-foreground" title={c.issueDescription}>{c.issueDescription}</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="whitespace-nowrap">{status && <StatusBadge name={status.name} color={status.color} />}</span>
                      </td>
                      <td className="px-4 py-2.5 hidden xl:table-cell">
                        {(() => {
                          const total = paymentsByCase.get(c.id) || 0;
                          const savings = savingsByCase.get(c.id);
                          if (total > 0) {
                            return (
                              <div className="flex flex-col gap-0.5">
                                <span className="inline-flex items-center text-[11px] px-2 py-0.5 rounded-md border border-emerald-500/25 bg-emerald-500/10 text-emerald-500 font-medium whitespace-nowrap">
                                  Paid ${total.toFixed(2)}
                                </span>
                                {savings && savings.total > 0 && (
                                  <span className="inline-flex items-center text-[11px] px-1.5 py-0.5 rounded-md border border-emerald-500/15 bg-emerald-500/5 text-emerald-500/80 font-medium whitespace-nowrap">
                                    Saved $${savings.total.toFixed(2)}
                                  </span>
                                )}
                              </div>
                            );
                          }
                          return <span className="text-muted-foreground text-xs">—</span>;
                        })()}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground hidden xl:table-cell whitespace-nowrap">
                        {format(new Date(c.createdAt), 'MMM d, yyyy')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      <CaseFormDialog open={showCreate} onOpenChange={setShowCreate} />

      <AlertDialog open={!!currentRelease} onOpenChange={o => !o && dismissRelease()}>
        <AlertDialogContent className="border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {currentRelease?.offer ? 'Release vehicle status?' : 'Vehicle release blocked'}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                {currentRelease?.offer && currentRelease.releaseStatus ? (
                  <p>
                    Case <span className="font-medium text-foreground">{currentRelease.caseNumber}</span> is now final. Mark{' '}
                    <span className="font-medium text-foreground">{currentRelease.vehicleLabel}</span>{' '}
                    as <span className="font-medium text-foreground">{currentRelease.releaseStatus}</span>?
                    Choose “Keep current status” to leave the vehicle unchanged.
                  </p>
                ) : (
                  <>
                    <p>{currentRelease?.reason || 'Another unresolved grounding case affects this unit.'}</p>
                    {currentRelease?.blockers && currentRelease.blockers.length > 0 && (
                      <p className="flex flex-wrap gap-x-2">
                        Blocking case{currentRelease.blockers.length === 1 ? '' : 's'}:
                        {currentRelease.blockers.map(b => (
                          <button
                            key={b.id}
                            type="button"
                            className="font-medium text-primary underline"
                            onClick={() => {
                              dismissRelease();
                              navigate(`/cases/${b.id}`);
                            }}
                          >
                            Case {b.caseNumber}
                          </button>
                        ))}
                      </p>
                    )}
                    <p>The vehicle status will not be changed automatically.</p>
                  </>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep current status</AlertDialogCancel>
            {currentRelease?.offer && currentRelease.releaseStatus && (
              <AlertDialogAction asChild>
                <Button size="sm" disabled={releaseBusy} onClick={() => void confirmRelease()}>
                  {releaseBusy ? 'Saving…' : `Mark vehicle ${currentRelease.releaseStatus}`}
                </Button>
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
