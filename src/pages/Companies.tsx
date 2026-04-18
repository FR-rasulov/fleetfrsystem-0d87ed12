import { useState, useEffect } from 'react';
import { useFleet } from '@/store/FleetContext';
import { useSearchParams } from 'react-router-dom';
import { Plus, Building2, Search, ArrowLeft, Trash2, Pencil, FolderOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CompanyFormDialog } from '@/components/CompanyFormDialog';
import { VehicleFormDialog } from '@/components/VehicleFormDialog';
import { StatusBadge } from '@/components/StatusBadge';
import { Lightbox } from '@/components/Lightbox';
import { AttachmentTile } from '@/components/AttachmentTile';
import { InlineNotes } from '@/components/InlineNotes';
import { FileStrip } from '@/components/FileStrip';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useNavigate } from 'react-router-dom';
import type { Company, Vehicle, OwnershipType } from '@/types';
import { OWNERSHIP_TYPES } from '@/types';

type TabKey = 'overview' | 'trucks' | 'trailers' | 'cases';

// Subtle, professional color mapping for vehicle status (HSL semantic).
function statusToneClass(status?: string): string {
  if (!status) return 'bg-muted text-muted-foreground border-border';
  const s = status.toLowerCase();
  if (s.startsWith('active')) return 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20';
  if (s.includes('not active')) return 'bg-muted text-muted-foreground border-border';
  if (s.includes('not ready')) return 'bg-amber-500/10 text-amber-500 border-amber-500/20';
  if (s.includes('ready')) return 'bg-sky-500/10 text-sky-500 border-sky-500/20';
  if (s.includes('yard')) return 'bg-violet-500/10 text-violet-500 border-violet-500/20';
  if (s.includes('parking')) return 'bg-slate-500/10 text-slate-400 border-slate-500/20';
  return 'bg-primary/10 text-primary border-primary/20';
}

function ownershipToneClass(o?: string): string {
  if (!o) return 'text-muted-foreground';
  if (o.startsWith('Lease')) return 'text-amber-500';
  if (o.startsWith('Owner Operator')) return 'text-sky-500';
  if (o.startsWith('External')) return 'text-violet-400';
  return 'text-foreground';
}

function PaymentBadge({ method }: { method: string }) {
  return (
    <span className="text-[11px] px-2 py-0.5 rounded-md border border-border bg-muted/60 text-foreground">
      {method}
    </span>
  );
}

function VehicleRow({
  v, onEdit, onDelete, linkedTruck, statusOptions, leaseProviders, onUpdate,
}: {
  v: Vehicle;
  onEdit: () => void;
  onDelete: () => void;
  linkedTruck?: Vehicle | null;
  statusOptions: string[];
  leaseProviders: string[];
  onUpdate: (patch: Partial<Vehicle>) => void;
}) {
  const ownershipLabel = v.ownershipType
    ? v.ownershipType === 'Lease' && v.leaseProvider
      ? `Lease · ${v.leaseProvider}`
      : v.ownershipType === 'External Owner' && v.ownerName
        ? `External · ${v.ownerName}`
        : v.ownershipType
    : 'Set ownership';

  const filesCount = (v.attachments || []).length;
  const typeLabel = v.type === 'Trailer' ? 'Trailer' : 'Truck';

  return (
    <div className="group px-4 py-3 border-b border-border last:border-b-0 hover:bg-accent/30 transition-colors">
      {/* LINE 1 — Primary data, single dense row */}
      <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-sm">
        <span className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground bg-muted/60 px-1.5 py-0.5 rounded">
          {typeLabel}
        </span>
        <span className="font-mono font-semibold text-foreground">{v.unitNumber}</span>

        <span className="text-border">|</span>
        {v.type === 'Trailer' ? (
          <span className="text-xs text-muted-foreground">
            Linked: <span className="text-foreground font-medium">{linkedTruck?.unitNumber || '—'}</span>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">
            Driver: <span className="text-foreground font-medium">{v.assignedDriver || '—'}</span>
          </span>
        )}

        <span className="text-border">|</span>
        <span className="text-xs text-muted-foreground font-mono truncate max-w-[140px]" title={v.vin}>
          VIN: <span className="text-foreground">{v.vin || '—'}</span>
        </span>

        <span className="text-border">|</span>
        {/* Inline ownership editor */}
        <div onClick={e => e.stopPropagation()} className="text-xs">
          <Select
            value={v.ownershipType || ''}
            onValueChange={(val) => {
              const next: Partial<Vehicle> = { ownershipType: val as OwnershipType };
              if (val !== 'Lease') { next.leaseProvider = undefined; next.domicileAddress = undefined; }
              if (val !== 'External Owner') { next.ownerName = undefined; }
              onUpdate(next);
            }}
          >
            <SelectTrigger className={`h-6 px-2 text-[11px] rounded-md border w-auto gap-1 [&>svg]:h-3 [&>svg]:w-3 ${ownershipToneClass(v.ownershipType)} bg-muted/40 border-border`}>
              <span>Ownership: <span className="font-medium">{ownershipLabel}</span></span>
            </SelectTrigger>
            <SelectContent>
              {OWNERSHIP_TYPES.map(o => <SelectItem key={o} value={o}>{o}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        {/* Lease provider sub-selector (only when Lease) */}
        {v.ownershipType === 'Lease' && (
          <div onClick={e => e.stopPropagation()} className="text-xs">
            <Select value={v.leaseProvider || ''} onValueChange={(val) => onUpdate({ leaseProvider: val })}>
              <SelectTrigger className="h-6 px-2 text-[11px] rounded-md border w-auto gap-1 [&>svg]:h-3 [&>svg]:w-3 bg-amber-500/5 border-amber-500/20 text-amber-500">
                <SelectValue placeholder="Provider" />
              </SelectTrigger>
              <SelectContent>
                {leaseProviders.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}

        <span className="text-border">|</span>
        <span className="text-xs text-muted-foreground">
          State: <span className="text-foreground font-medium">{v.stateRegistered || '—'}</span>
        </span>

        <span className="text-border">|</span>
        {/* Inline status editor */}
        <div onClick={e => e.stopPropagation()}>
          <Select value={v.status || ''} onValueChange={(s) => onUpdate({ status: s })}>
            <SelectTrigger className={`h-6 px-2 text-[11px] rounded-md border w-auto gap-1 [&>svg]:h-3 [&>svg]:w-3 ${statusToneClass(v.status)}`}>
              <SelectValue placeholder="Set status" />
            </SelectTrigger>
            <SelectContent>
              {statusOptions.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        {/* Spacer + actions */}
        <div className="ml-auto flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
          <button onClick={onEdit} className="text-muted-foreground hover:text-foreground p-1" title="Edit"><Pencil className="h-3.5 w-3.5" /></button>
          <button onClick={onDelete} className="text-muted-foreground hover:text-destructive p-1" title="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      </div>

      {/* LINE 2 — Notes preview (muted) */}
      <div className="mt-1.5 pl-1">
        <VehicleNotesPreview notes={v.notes} maxLines={2} />
      </div>

      {/* LINE 3 — Files indicator (minimal) */}
      <div className="mt-1 pl-1 text-[11px] text-muted-foreground/70">
        Files: <span className={filesCount > 0 ? 'text-foreground font-medium' : ''}>{filesCount}</span>
      </div>
    </div>
  );
}

export default function Companies() {
  const { state, deleteCompany, deleteVehicle, updateCompany, updateVehicle } = useFleet();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editCompany, setEditCompany] = useState<Company | null>(null);
  const [showVehicle, setShowVehicle] = useState<{ companyId: string; defaultType?: 'Truck' | 'Trailer' } | null>(null);
  const [editVehicle, setEditVehicle] = useState<Vehicle | null>(null);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [lightbox, setLightbox] = useState<{ url: string; type: 'image' | 'video'; name?: string } | null>(null);

  // Sync ?company=ID with selection
  useEffect(() => {
    const cid = searchParams.get('company');
    if (cid && cid !== selectedCompanyId) setSelectedCompanyId(cid);
  }, [searchParams]);

  const filtered = state.companies.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase())
  );

  const selectedCompany = selectedCompanyId ? state.companies.find(c => c.id === selectedCompanyId) : null;

  // Company Detail View
  if (selectedCompany) {
    const vehicles = state.vehicles.filter(v => v.companyId === selectedCompany.id);
    const trucks = vehicles.filter(v => v.type === 'Truck' || v.type === 'Truck&Trailer');
    const trailers = vehicles.filter(v => v.type === 'Trailer');
    const cases = state.cases.filter(c => c.companyId === selectedCompany.id);

    const tabs: { key: TabKey; label: string; count?: number }[] = [
      { key: 'overview', label: 'Overview' },
      { key: 'trucks', label: 'Trucks', count: trucks.length },
      { key: 'trailers', label: 'Trailers', count: trailers.length },
      { key: 'cases', label: 'Cases', count: cases.length },
    ];

    const renameCompanyAttachment = (id: string, name: string) => {
      updateCompany({
        ...selectedCompany,
        attachments: (selectedCompany.attachments || []).map(a => a.id === id ? { ...a, name } : a),
      });
    };
    const deleteCompanyAttachment = (id: string) => {
      updateCompany({
        ...selectedCompany,
        attachments: (selectedCompany.attachments || []).filter(a => a.id !== id),
      });
    };
    const replaceCompanyAttachment = (id: string, f: { name: string; url: string; type: 'image' | 'video' | 'file' }) => {
      updateCompany({
        ...selectedCompany,
        attachments: (selectedCompany.attachments || []).map(a => a.id === id ? { ...a, name: f.name, url: f.url, type: f.type } : a),
      });
    };

    return (
      <div className="max-w-6xl mx-auto animate-fade-in">
        {lightbox && <Lightbox url={lightbox.url} type={lightbox.type} name={lightbox.name} onClose={() => setLightbox(null)} />}

        {/* Top bar */}
        <div className="flex items-center justify-between mb-5">
          <button onClick={() => { setSelectedCompanyId(null); setSearchParams({}); }} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="h-4 w-4" /> Back to Companies
          </button>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditCompany(selectedCompany)}>
              <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
            </Button>
          </div>
        </div>

        {/* Dense Company Header */}
        <div className="surface-1 rounded-lg border border-border px-5 py-4 mb-5">
          <h1 className="text-xl font-semibold tracking-tight mb-2">{selectedCompany.name}</h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>State: <span className="text-foreground font-medium">{selectedCompany.state}</span></span>
            <span className="text-border">|</span>
            <span>MC: <span className="text-foreground font-medium">{selectedCompany.mc || '—'}</span></span>
            <span className="text-border">|</span>
            <span>DOT: <span className="text-foreground font-medium">{selectedCompany.dot || '—'}</span></span>
            <span className="text-border">|</span>
            <span>Trucks: <span className="text-foreground font-semibold">{trucks.length}</span></span>
            <span className="text-border">|</span>
            <span>Trailers: <span className="text-foreground font-semibold">{trailers.length}</span></span>
            <span className="text-border">|</span>
            <span>Cases: <span className="text-foreground font-semibold">{cases.length}</span></span>
          </div>
        </div>

        {/* Heavy Tabs */}
        <div className="border-b border-border mb-5 flex items-center gap-1">
          {tabs.map(t => (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key)}
              className={`relative px-4 py-2.5 text-sm font-medium transition-colors ${
                activeTab === t.key
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t.label}
              {typeof t.count === 'number' && (
                <span className={`ml-1.5 text-[11px] ${activeTab === t.key ? 'text-primary' : 'text-muted-foreground/70'}`}>({t.count})</span>
              )}
              {activeTab === t.key && (
                <span className="absolute bottom-[-1px] left-0 right-0 h-0.5 bg-primary rounded-t" />
              )}
            </button>
          ))}
        </div>

        {/* OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="surface-1 rounded-lg border border-border p-5 space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <span className="text-xs text-muted-foreground">Address</span>
                <p className="text-sm font-medium mt-0.5">{selectedCompany.address || '—'}</p>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">State</span>
                <p className="text-sm font-medium mt-0.5">{selectedCompany.state}</p>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">MC #</span>
                <p className="text-sm font-medium mt-0.5">{selectedCompany.mc || '—'}</p>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">DOT #</span>
                <p className="text-sm font-medium mt-0.5">{selectedCompany.dot || '—'}</p>
              </div>
            </div>
            {selectedCompany.description && (
              <div>
                <span className="text-xs text-muted-foreground">Description</span>
                <p className="text-sm mt-0.5">{selectedCompany.description}</p>
              </div>
            )}
            {selectedCompany.notes && (
              <div>
                <span className="text-xs text-muted-foreground">Notes</span>
                <p className="text-sm mt-0.5 whitespace-pre-wrap">{selectedCompany.notes}</p>
              </div>
            )}
            {selectedCompany.supportedPaymentMethods.length > 0 && (
              <div>
                <span className="text-xs text-muted-foreground">Payment Methods</span>
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {selectedCompany.supportedPaymentMethods.map(m => <PaymentBadge key={m} method={m} />)}
                </div>
              </div>
            )}
            {(selectedCompany.attachments || []).length > 0 && (
              <div>
                <span className="text-xs text-muted-foreground">Attachments</span>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 mt-2">
                  {selectedCompany.attachments!.map(att => (
                    <AttachmentTile
                      key={att.id}
                      attachment={att}
                      onOpenLightbox={(url, type, name) => setLightbox({ url, type, name })}
                      onRename={renameCompanyAttachment}
                      onDelete={deleteCompanyAttachment}
                      onReplace={replaceCompanyAttachment}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TRUCKS */}
        {activeTab === 'trucks' && (
          <div className="space-y-3">
            <div className="flex justify-end">
              <Button size="sm" onClick={() => { setEditVehicle(null); setShowVehicle({ companyId: selectedCompany.id, defaultType: 'Truck' }); }}>
                <Plus className="h-3.5 w-3.5 mr-1" /> Add Truck
              </Button>
            </div>
            {trucks.length === 0 ? (
              <div className="surface-1 rounded-lg border border-border p-8 text-center">
                <p className="text-sm text-muted-foreground">No trucks</p>
              </div>
            ) : (
              <div className="surface-1 rounded-lg border border-border overflow-x-auto">
                {trucks.map(v => (
                  <VehicleRow
                    key={v.id}
                    v={v}
                    statusOptions={state.dropdowns.vehicleStatuses}
                    leaseProviders={state.dropdowns.leaseProviders}
                    onUpdate={(patch) => updateVehicle({ ...v, ...patch })}
                    onEdit={() => { setEditVehicle(v); setShowVehicle({ companyId: selectedCompany.id }); }}
                    onDelete={() => deleteVehicle(v.id)}
                  />
                ))}
                <div className="px-4 py-2 text-[11px] text-muted-foreground border-t border-border">
                  {trucks.length} truck{trucks.length !== 1 ? 's' : ''} total
                </div>
              </div>
            )}
          </div>
        )}

        {/* TRAILERS */}
        {activeTab === 'trailers' && (
          <div className="space-y-3">
            <div className="flex justify-end">
              <Button size="sm" onClick={() => { setEditVehicle(null); setShowVehicle({ companyId: selectedCompany.id, defaultType: 'Trailer' }); }}>
                <Plus className="h-3.5 w-3.5 mr-1" /> Add Trailer
              </Button>
            </div>
            {trailers.length === 0 ? (
              <div className="surface-1 rounded-lg border border-border p-8 text-center">
                <p className="text-sm text-muted-foreground">No trailers</p>
              </div>
            ) : (
              <div className="surface-1 rounded-lg border border-border overflow-x-auto">
                {trailers.map(v => {
                  const linkedTruck = v.linkedTruckId ? state.vehicles.find(t => t.id === v.linkedTruckId) : null;
                  return (
                    <VehicleRow
                      key={v.id}
                      v={v}
                      linkedTruck={linkedTruck}
                      statusOptions={state.dropdowns.vehicleStatuses}
                      leaseProviders={state.dropdowns.leaseProviders}
                      onUpdate={(patch) => updateVehicle({ ...v, ...patch })}
                      onEdit={() => { setEditVehicle(v); setShowVehicle({ companyId: selectedCompany.id }); }}
                      onDelete={() => deleteVehicle(v.id)}
                    />
                  );
                })}
                <div className="px-4 py-2 text-[11px] text-muted-foreground border-t border-border">
                  {trailers.length} trailer{trailers.length !== 1 ? 's' : ''} total
                </div>
              </div>
            )}
          </div>
        )}

        {/* CASES */}
        {activeTab === 'cases' && (
          cases.length === 0 ? (
            <div className="surface-1 rounded-lg border border-border p-8 text-center">
              <FolderOpen className="h-6 w-6 text-muted-foreground/40 mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">No cases for this company</p>
            </div>
          ) : (
            <div className="surface-1 rounded-lg border border-border overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-4 py-2.5">Case #</th>
                    <th className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-4 py-2.5">Vehicle</th>
                    <th className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-4 py-2.5">Issue</th>
                    <th className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {cases.map(c => {
                    const st = state.statuses.find(s => s.id === c.statusId);
                    const v = state.vehicles.find(v => v.id === c.vehicleId);
                    return (
                      <tr key={c.id} onClick={() => navigate(`/cases/${c.id}`)} className="hover:bg-accent/50 cursor-pointer transition-colors">
                        <td className="px-4 py-2.5 text-xs font-mono">{c.caseNumber}</td>
                        <td className="px-4 py-2.5 text-sm">{v ? `${v.type} ${v.unitNumber}` : '—'}</td>
                        <td className="px-4 py-2.5 text-sm truncate max-w-[300px] text-muted-foreground">{c.issueDescription}</td>
                        <td className="px-4 py-2.5">{st && <StatusBadge name={st.name} color={st.color} />}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        <CompanyFormDialog open={!!editCompany} onOpenChange={(v) => { if (!v) setEditCompany(null); }} company={editCompany} />
        <VehicleFormDialog
          open={!!showVehicle}
          onOpenChange={(v) => { if (!v) { setShowVehicle(null); setEditVehicle(null); } }}
          companyId={showVehicle?.companyId || selectedCompany.id}
          vehicle={editVehicle}
          defaultType={showVehicle?.defaultType}
        />
      </div>
    );
  }

  // Company List View
  return (
    <div className="max-w-5xl mx-auto animate-fade-in">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Companies</h1>
          <p className="text-sm text-muted-foreground mt-1">{state.companies.length} companies</p>
        </div>
        <Button onClick={() => setShowCreate(true)} size="sm">
          <Plus className="h-4 w-4 mr-1" /> Add Company
        </Button>
      </div>

      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder="Search companies..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
      </div>

      {filtered.length === 0 ? (
        <div className="surface-1 rounded-lg border border-border p-12 text-center">
          <Building2 className="h-8 w-8 text-muted-foreground/40 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">No companies yet</p>
        </div>
      ) : (
        <div className="surface-1 rounded-lg border border-border overflow-hidden">
          {filtered.map(company => {
            const vehicles = state.vehicles.filter(v => v.companyId === company.id);
            const cases = state.cases.filter(c => c.companyId === company.id);
            return (
              <div key={company.id} className="group flex items-center gap-3 px-4 py-3 border-b border-border last:border-b-0 hover:bg-accent/40 transition-colors">
                <button
                  onClick={() => { setSelectedCompanyId(company.id); setActiveTab('overview'); setSearchParams({ company: company.id }); }}
                  className="flex-1 min-w-0 text-left"
                >
                  <p className="text-sm font-medium">{company.name}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {company.state} · {vehicles.length} vehicle{vehicles.length !== 1 ? 's' : ''} · {cases.length} case{cases.length !== 1 ? 's' : ''}
                    {company.mc && ` · MC ${company.mc}`}
                  </p>
                </button>
                <div className="flex gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Button variant="ghost" size="sm" onClick={() => setEditCompany(company)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => deleteCompany(company.id)}>
                    <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CompanyFormDialog open={showCreate || !!editCompany} onOpenChange={(v) => { setShowCreate(false); if (!v) setEditCompany(null); }} company={editCompany} />
    </div>
  );
}
