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
import { useNavigate } from 'react-router-dom';
import type { Company, Vehicle } from '@/types';

type TabKey = 'overview' | 'trucks' | 'trailers' | 'cases';

function PaymentBadge({ method }: { method: string }) {
  return (
    <span className="text-[11px] px-2 py-0.5 rounded-md border border-border bg-muted/60 text-foreground">
      {method}
    </span>
  );
}

function VehicleRow({ v, onEdit, onDelete, linkedTruck }: { v: Vehicle; onEdit: () => void; onDelete: () => void; linkedTruck?: Vehicle | null }) {
  const ownership = v.ownershipType
    ? v.ownershipType === 'Lease' && v.leaseProvider
      ? `Lease (${v.leaseProvider})`
      : v.ownershipType === 'External Owner' && v.ownerName
        ? `External (${v.ownerName})`
        : v.ownershipType
    : '—';

  const filesCount = (v.attachments || []).length;
  const notesPreview = (v.notes || '').split('\n').filter(Boolean)[0] || '';

  return (
    <div className="group flex items-center gap-3 px-4 py-2.5 border-b border-border last:border-b-0 hover:bg-accent/40 transition-colors text-sm">
      <span className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground w-14 shrink-0">
        {v.type === 'Trailer' ? 'Trailer' : 'Truck'}
      </span>
      <span className="font-mono font-semibold w-20 shrink-0">{v.unitNumber}</span>
      <span className="text-muted-foreground w-40 shrink-0 truncate">
        {v.type === 'Trailer'
          ? linkedTruck ? <>Linked: <span className="text-foreground font-medium">{linkedTruck.unitNumber}</span></> : '—'
          : v.assignedDriver ? <>Driver: <span className="text-foreground font-medium">{v.assignedDriver}</span></> : '—'}
      </span>
      <span className="text-muted-foreground w-44 shrink-0 truncate font-mono text-xs" title={v.vin}>
        {v.vin ? `VIN: ${v.vin}` : '—'}
      </span>
      <span className="text-muted-foreground w-40 shrink-0 truncate" title={ownership}>{ownership}</span>
      <span className="text-muted-foreground w-12 shrink-0">{v.stateRegistered || '—'}</span>
      <span className="w-32 shrink-0">
        {v.status ? (
          <span className="text-[11px] px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/20">{v.status}</span>
        ) : <span className="text-muted-foreground">—</span>}
      </span>
      <span className="flex-1 min-w-0 text-xs text-muted-foreground truncate" title={v.notes}>
        {notesPreview || '—'}
      </span>
      <span className="text-[11px] text-muted-foreground w-14 shrink-0 text-right">{filesCount} file{filesCount !== 1 ? 's' : ''}</span>
      <div className="flex gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
        <button onClick={onEdit} className="text-muted-foreground hover:text-foreground p-1" title="Edit"><Pencil className="h-3.5 w-3.5" /></button>
        <button onClick={onDelete} className="text-muted-foreground hover:text-destructive p-1" title="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
      </div>
    </div>
  );
}

export default function Companies() {
  const { state, deleteCompany, deleteVehicle, updateCompany } = useFleet();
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
