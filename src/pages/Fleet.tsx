import { useMemo, useState } from 'react';
import { useFleet } from '@/store/FleetContext';
import { useBranding } from '@/store/BrandingContext';
import { JsonLd, collectionPage } from '@/components/seo/JsonLd';
import { Plus, Search, Truck as TruckIcon, Container, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { VehicleFormDialog } from '@/components/VehicleFormDialog';
import { VinDisplay } from '@/components/VinDisplay';
import { useDebounce } from '@/hooks/useDebounce';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useConfirm } from '@/components/ui/confirm-dialog';
import type { Vehicle } from '@/types';
import { formatModelYear } from '@/lib/vehicleFormat';

type Tab = 'trucks' | 'trailers';

function statusToneClass(status?: string): string {
  if (!status) return 'bg-muted text-muted-foreground border-border';
  const s = status.toLowerCase();
  if (s.includes('not active')) return 'bg-muted text-muted-foreground border-border';
  if (s.includes('out of service') || s.includes('inactive')) return 'bg-rose-500/10 text-rose-600 border-rose-500/20 dark:text-rose-400';
  if (s.includes('in shop') || s.includes('breakdown') || s.includes('not ready')) return 'bg-amber-500/10 text-amber-600 border-amber-500/20 dark:text-amber-400';
  if (s.startsWith('active')) return 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:text-emerald-400';
  return 'bg-muted text-muted-foreground border-border';
}

export default function Fleet() {
  const { state, deleteVehicle } = useFleet();
  const { branding } = useBranding();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('trucks');
  const [searchInput, setSearchInput] = useState('');
  const search = useDebounce(searchInput, 150);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [companyFilter, setCompanyFilter] = useState<string>('all');
  const [editVehicle, setEditVehicle] = useState<Vehicle | null>(null);
  const [showAdd, setShowAdd] = useState<{ defaultType: 'Truck' | 'Trailer' } | null>(null);

  const companyById = useMemo(() => new Map(state.companies.map(c => [c.id, c])), [state.companies]);
  const casesByVehicle = useMemo(() => {
    const m = new Map<string, string[]>();
    state.cases.forEach(c => {
      const arr = m.get(c.vehicleId) || [];
      arr.push(c.id);
      m.set(c.vehicleId, arr);
    });
    return m;
  }, [state.cases]);
  const paymentsByCase = useMemo(() => {
    const m = new Map<string, number>();
    state.payments.forEach(p => m.set(p.caseId, (m.get(p.caseId) || 0) + Number(p.amount || 0)));
    return m;
  }, [state.payments]);

  const trucks = state.vehicles.filter(v => v.type === 'Truck' || v.type === 'Truck&Trailer');
  const trailers = state.vehicles.filter(v => v.type === 'Trailer');

  const totals = {
    trucks: trucks.length,
    trailers: trailers.length,
  };
  const statusTotals = useMemo(() => {
    const m = new Map<string, number>();
    state.vehicles.forEach(v => { if (v.status) m.set(v.status, (m.get(v.status) || 0) + 1); });
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [state.vehicles]);
  const ownershipTotals = useMemo(() => {
    const m = new Map<string, number>();
    state.vehicles.forEach(v => { if (v.ownershipType) m.set(v.ownershipType, (m.get(v.ownershipType) || 0) + 1); });
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [state.vehicles]);

  const baseList = tab === 'trucks' ? trucks : trailers;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseList.filter(v => {
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      if (companyFilter !== 'all' && v.companyId !== companyFilter) return false;
      if (!q) return true;
      const company = companyById.get(v.companyId);
      const caseIds = casesByVehicle.get(v.id) || [];
      const totalPayments = caseIds.reduce((sum, id) => sum + (paymentsByCase.get(id) || 0), 0);
      const hay = [
        v.unitNumber, v.vin, v.model, v.year ? String(v.year) : '', v.assignedDriver, v.notes,
        v.ownershipType, v.leaseProvider, v.ownerName, v.stateRegistered, v.status,
        company?.name,
        totalPayments ? totalPayments.toFixed(2) : '',
        totalPayments ? `$${totalPayments.toFixed(2)}` : '',
      ].filter(Boolean).join(' ').toLowerCase();
      // strip $ for fuzzy "$250" → matches "250"
      const qNorm = q.replace(/^\$/, '');
      return hay.includes(q) || hay.includes(qNorm);
    });
  }, [baseList, search, statusFilter, companyFilter, companyById, casesByVehicle, paymentsByCase]);

  return (
    <div className="max-w-[1400px] mx-auto animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Fleet</h1>
          <p className="text-sm text-muted-foreground mt-1">All trucks and trailers across companies</p>
        </div>
        <Button onClick={() => setShowAdd({ defaultType: tab === 'trucks' ? 'Truck' : 'Trailer' })} size="sm" disabled={state.companies.length === 0} className="shrink-0 whitespace-nowrap">
          <Plus className="h-4 w-4 mr-1" />
          Add Vehicle
        </Button>
      </div>

      <JsonLd data={collectionPage('Fleet trucks and trailers', `All trucks and trailers across every company managed in ${branding.name}.`, '/fleet')} />

      {/* Summary cards */}
      <h2 className="sr-only">Fleet summary</h2>
      <div className="grid grid-cols-2 gap-3 mb-5 xl:grid-cols-12">
        <SummaryCard className="xl:col-span-2" label="Trucks" value={totals.trucks} icon={<TruckIcon className="h-4 w-4" />} tone="primary" />
        <SummaryCard className="xl:col-span-2" label="Trailers" value={totals.trailers} icon={<Container className="h-4 w-4" />} tone="primary" />
        <MultiSummary className="col-span-2 xl:col-span-4" label="Status" items={statusTotals} />
        <MultiSummary className="col-span-2 xl:col-span-4" label="Ownership" items={ownershipTotals} />
      </div>

      {/* Sticky controls */}
      <div className="sticky top-0 z-20 -mx-3 sm:-mx-1 px-3 sm:px-1 py-2 sm:py-3 bg-background/85 backdrop-blur border-b border-border mb-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-none lg:flex-nowrap lg:overflow-visible lg:pb-0 sm:mx-0 sm:px-0">
          <div className="inline-flex h-9 shrink-0 items-center bg-muted/40 rounded-md p-0.5 border border-border">
            <TabButton active={tab === 'trucks'} onClick={() => setTab('trucks')}>
              <TruckIcon className="h-3.5 w-3.5 mr-1.5" /> Trucks <span className="ml-1.5 opacity-60">{totals.trucks}</span>
            </TabButton>
            <TabButton active={tab === 'trailers'} onClick={() => setTab('trailers')}>
              <Container className="h-3.5 w-3.5 mr-1.5" /> Trailers <span className="ml-1.5 opacity-60">{totals.trailers}</span>
            </TabButton>
          </div>
          <div className="relative flex-1 min-w-[180px] sm:min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search fleet vehicles"
              placeholder="Search unit, VIN, model, driver, company, notes, ownership, status, payment…"
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              className="pl-9 h-9"
            />
          </div>
          <Select value={companyFilter} onValueChange={setCompanyFilter}>
            <SelectTrigger className="w-[150px] shrink-0 sm:w-[160px] h-9"><SelectValue placeholder="Company" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All companies</SelectItem>
              {state.companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[140px] shrink-0 sm:w-[140px] h-9"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {state.dropdowns.vehicleStatuses.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table */}
      <h2 className="sr-only">Vehicle list</h2>
      <div className="surface-1 rounded-lg border border-border overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <TruckIcon className="h-8 w-8 text-muted-foreground/40 mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">
              {baseList.length === 0 ? `No ${tab} yet.` : 'No vehicles match your filters.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto -mx-3 sm:mx-0">
            <table className="w-full min-w-[800px]">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <Th>Unit</Th>
                  <Th>Company</Th>
                  <Th>Driver</Th>
                  <Th>Model • Year</Th>
                  <Th>VIN</Th>
                  <Th>Ownership</Th>
                  <Th>State</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Cases</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map(v => {
                  const company = companyById.get(v.companyId);
                  const caseIds = casesByVehicle.get(v.id) || [];
                  return (
                    <tr key={v.id} className="group hover:bg-accent/30 transition-colors">
                      <td className="px-3 py-2.5 font-mono text-sm font-semibold whitespace-nowrap">{v.unitNumber}</td>
                      <td className="px-3 py-2.5 text-sm">
                        <button
                          onClick={() => company && navigate(`/companies?company=${company.id}`)}
                          className="text-primary hover:underline"
                        >
                          {company?.name || '—'}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-sm">{v.assignedDriver || '—'}</td>
                      <td className="px-3 py-2.5 text-sm text-muted-foreground">{formatModelYear(v) || '—'}</td>
                      <td className="px-3 py-2.5 group"><VinDisplay vin={v.vin} /></td>
                      <td className="px-3 py-2.5 text-xs">
                        <div className="flex flex-col">
                          <span className="text-foreground">{v.ownershipType || '—'}</span>
                          {v.leaseProvider && <span className="text-muted-foreground">{v.leaseProvider}</span>}
                          {v.ownerName && <span className="text-muted-foreground">{v.ownerName}</span>}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground">{v.stateRegistered || '—'}</td>
                      <td className="px-3 py-2.5">
                        {v.status ? (
                          <span className={cn('text-[11px] px-2 py-0.5 rounded-md border', statusToneClass(v.status))}>{v.status}</span>
                        ) : <span className="text-muted-foreground text-xs">—</span>}
                      </td>
                      <td className="px-3 py-2.5 text-right text-xs text-muted-foreground">{caseIds.length || '—'}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-0.5">
                          <button
                            onClick={() => setEditVehicle(v)}
                            className="text-muted-foreground/60 hover:text-foreground p-1 transition-colors"
                            title="Edit"
                            aria-label={`Edit ${v.type} ${v.unitNumber}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={async () => { if (await confirm({ title: `Delete ${v.type} ${v.unitNumber}?`, description: 'This action cannot be undone.', confirmText: 'Delete', destructive: true })) deleteVehicle(v.id); }}
                            className="text-muted-foreground/60 hover:text-destructive p-1 transition-colors"
                            title="Delete"
                            aria-label={`Delete ${v.type} ${v.unitNumber}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showAdd && state.companies.length > 0 && (
        <VehicleFormDialog
          open
          onOpenChange={(o) => !o && setShowAdd(null)}
          companyId=""
          defaultType={showAdd.defaultType}
        />
      )}
      {editVehicle && (
        <VehicleFormDialog
          open
          onOpenChange={(o) => !o && setEditVehicle(null)}
          companyId={editVehicle.companyId}
          vehicle={editVehicle}
        />
      )}
    </div>
  );
}

function Th({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <th className={cn('text-left text-[11px] font-medium text-muted-foreground px-3 py-2.5', className)}>
      {children}
    </th>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'inline-flex h-full items-center whitespace-nowrap px-3 text-xs font-medium rounded transition-colors',
        active ? 'bg-background text-foreground shadow-sm border border-border' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}

function SummaryCard({ label, value, icon, tone, className }: { label: string; value: number; icon: React.ReactNode; tone: 'primary'; className?: string }) {
  return (
    <div className={cn('surface-1 border border-border rounded-lg px-4 py-3 flex items-start justify-between gap-2 min-w-0 hover:border-primary/30 transition-colors', className)}>
      <div className="min-w-0">
        <div className="text-[11px] text-muted-foreground font-medium">{label}</div>
        <div className="text-2xl font-semibold leading-tight mt-1">{value}</div>
      </div>
      <div className="h-8 w-8 shrink-0 rounded-md bg-primary/10 text-primary flex items-center justify-center">{icon}</div>
    </div>
  );
}

function MultiSummary({ label, items, className }: { label: string; items: [string, number][]; className?: string }) {
  return (
    <div className={cn('surface-1 border border-border rounded-lg px-4 py-3 min-w-0', className)}>
      <div className="text-[11px] text-muted-foreground font-medium mb-1.5">{label}</div>
      {items.length === 0 ? (
        <div className="text-sm text-muted-foreground">—</div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {items.slice(0, 4).map(([k, n]) => (
            <span key={k} className="inline-flex items-center gap-1 max-w-full text-[11px] px-1.5 py-0.5 rounded bg-muted/60 border border-border">
              <span className="text-muted-foreground break-words">{k}</span>
              <span className="font-semibold text-foreground shrink-0">{n}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
