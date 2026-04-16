import { useState } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Plus, Building2, Search, ArrowLeft, Trash2, Pencil, Truck, ChevronRight, FolderOpen, Paperclip, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CompanyFormDialog } from '@/components/CompanyFormDialog';
import { VehicleFormDialog } from '@/components/VehicleFormDialog';
import { StatusBadge } from '@/components/StatusBadge';
import { useNavigate } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { format } from 'date-fns';
import type { Company, Vehicle } from '@/types';

export default function Companies() {
  const { state, deleteCompany, deleteVehicle } = useFleet();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editCompany, setEditCompany] = useState<Company | null>(null);
  const [showVehicle, setShowVehicle] = useState<string | null>(null);
  const [editVehicle, setEditVehicle] = useState<Vehicle | null>(null);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);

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

    return (
      <div className="max-w-5xl mx-auto animate-fade-in">
        <button onClick={() => setSelectedCompanyId(null)} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors">
          <ArrowLeft className="h-4 w-4" /> Back to Companies
        </button>

        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{selectedCompany.name}</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {selectedCompany.state}
              {selectedCompany.mc && ` · MC: ${selectedCompany.mc}`}
              {selectedCompany.dot && ` · DOT: ${selectedCompany.dot}`}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setEditCompany(selectedCompany)}>
            <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
          </Button>
        </div>

        <Tabs defaultValue="overview" className="w-full">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="trucks">Trucks ({trucks.length})</TabsTrigger>
            <TabsTrigger value="trailers">Trailers ({trailers.length})</TabsTrigger>
            <TabsTrigger value="cases">Cases ({cases.length})</TabsTrigger>
          </TabsList>

          {/* OVERVIEW TAB */}
          <TabsContent value="overview">
            <div className="surface-1 rounded-lg border border-border p-5 space-y-4">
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
                  <p className="text-sm mt-0.5">{selectedCompany.notes}</p>
                </div>
              )}
              {selectedCompany.supportedPaymentMethods.length > 0 && (
                <div>
                  <span className="text-xs text-muted-foreground">Payment Methods</span>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {selectedCompany.supportedPaymentMethods.map(m => (
                      <span key={m} className="text-[10px] px-2 py-0.5 rounded-full bg-accent text-accent-foreground">{m}</span>
                    ))}
                  </div>
                </div>
              )}
              {(selectedCompany.attachments || []).length > 0 && (
                <div>
                  <span className="text-xs text-muted-foreground">Attachments</span>
                  <div className="grid grid-cols-4 gap-2 mt-2">
                    {selectedCompany.attachments!.map(att => (
                      <div key={att.id} className="rounded border border-border overflow-hidden">
                        {att.type === 'image' ? (
                          <img src={att.url} alt={att.name} className="w-full h-20 object-cover" />
                        ) : (
                          <div className="w-full h-20 flex items-center justify-center bg-accent text-xs text-muted-foreground">{att.name}</div>
                        )}
                        {att.description && <p className="text-[10px] text-muted-foreground px-1.5 py-1 truncate">{att.description}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </TabsContent>

          {/* TRUCKS TAB */}
          <TabsContent value="trucks">
            <div className="space-y-3">
              <div className="flex justify-end">
                <Button size="sm" onClick={() => { setEditVehicle(null); setShowVehicle(selectedCompany.id); }}>
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Truck
                </Button>
              </div>
              {trucks.length === 0 ? (
                <div className="surface-1 rounded-lg border border-border p-8 text-center">
                  <Truck className="h-6 w-6 text-muted-foreground/40 mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">No trucks</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {trucks.map(v => (
                    <div key={v.id} className="surface-1 rounded-lg border border-border p-4">
                      <div className="flex items-start justify-between">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <Truck className="h-4 w-4 text-muted-foreground" />
                            <span className="font-semibold">{v.unitNumber}</span>
                            {v.leaseType && <span className="text-[10px] px-1.5 py-0.5 rounded bg-accent text-accent-foreground">{v.leaseType}</span>}
                          </div>
                          <div className="text-xs text-muted-foreground space-y-0.5 ml-6">
                            {v.vin && <p>VIN: {v.vin}</p>}
                            {v.assignedDriver && <p>Driver: {v.assignedDriver}</p>}
                            {v.stateRegistered && <p>State: {v.stateRegistered}</p>}
                            {v.leaseCompanyName && <p>Lease Company: {v.leaseCompanyName}</p>}
                            {v.domicileAddress && <p>Domicile: {v.domicileAddress}</p>}
                          </div>
                          {(v.attachments || []).length > 0 && (
                            <div className="flex gap-1.5 mt-2 ml-6">
                              {v.attachments!.map(att => (
                                <div key={att.id} className="rounded border border-border overflow-hidden w-16 h-12">
                                  {att.type === 'image' ? (
                                    <img src={att.url} alt={att.name} className="w-full h-full object-cover" />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center bg-accent text-[8px] text-muted-foreground">{att.name.slice(-4)}</div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <button onClick={() => { setEditVehicle(v); setShowVehicle(selectedCompany.id); }} className="text-muted-foreground hover:text-foreground p-1"><Pencil className="h-3.5 w-3.5" /></button>
                          <button onClick={() => deleteVehicle(v.id)} className="text-muted-foreground hover:text-destructive p-1"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      </div>
                    </div>
                  ))}
                  <p className="text-xs text-muted-foreground text-right">{trucks.length} truck{trucks.length !== 1 ? 's' : ''} total</p>
                </div>
              )}
            </div>
          </TabsContent>

          {/* TRAILERS TAB */}
          <TabsContent value="trailers">
            <div className="space-y-3">
              <div className="flex justify-end">
                <Button size="sm" onClick={() => { setEditVehicle(null); setShowVehicle(selectedCompany.id); }}>
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Trailer
                </Button>
              </div>
              {trailers.length === 0 ? (
                <div className="surface-1 rounded-lg border border-border p-8 text-center">
                  <p className="text-sm text-muted-foreground">No trailers</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {trailers.map(v => {
                    const linkedTruck = v.linkedTruckId ? state.vehicles.find(t => t.id === v.linkedTruckId) : null;
                    return (
                      <div key={v.id} className="surface-1 rounded-lg border border-border p-4">
                        <div className="flex items-start justify-between">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="font-semibold">{v.unitNumber}</span>
                              {linkedTruck && <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary">→ {linkedTruck.unitNumber}</span>}
                            </div>
                            <div className="text-xs text-muted-foreground space-y-0.5 ml-0">
                              {v.vin && <p>VIN: {v.vin}</p>}
                            </div>
                            {(v.attachments || []).length > 0 && (
                              <div className="flex gap-1.5 mt-2">
                                {v.attachments!.map(att => (
                                  <div key={att.id} className="rounded border border-border overflow-hidden w-16 h-12">
                                    {att.type === 'image' ? (
                                      <img src={att.url} alt={att.name} className="w-full h-full object-cover" />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center bg-accent text-[8px] text-muted-foreground">{att.name.slice(-4)}</div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex gap-1 shrink-0">
                            <button onClick={() => { setEditVehicle(v); setShowVehicle(selectedCompany.id); }} className="text-muted-foreground hover:text-foreground p-1"><Pencil className="h-3.5 w-3.5" /></button>
                            <button onClick={() => deleteVehicle(v.id)} className="text-muted-foreground hover:text-destructive p-1"><Trash2 className="h-3.5 w-3.5" /></button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  <p className="text-xs text-muted-foreground text-right">{trailers.length} trailer{trailers.length !== 1 ? 's' : ''} total</p>
                </div>
              )}
            </div>
          </TabsContent>

          {/* CASES TAB */}
          <TabsContent value="cases">
            {cases.length === 0 ? (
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
                          <td className="px-4 py-2.5 text-sm truncate max-w-[250px] text-muted-foreground">{c.issueDescription}</td>
                          <td className="px-4 py-2.5">{st && <StatusBadge name={st.name} color={st.color} />}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </TabsContent>
        </Tabs>

        <CompanyFormDialog open={!!editCompany} onOpenChange={(v) => { if (!v) setEditCompany(null); }} company={editCompany} />
        <VehicleFormDialog open={!!showVehicle} onOpenChange={(v) => { if (!v) { setShowVehicle(null); setEditVehicle(null); } }} companyId={showVehicle || selectedCompany.id} vehicle={editVehicle} />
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
        <div className="space-y-2">
          {filtered.map(company => {
            const vehicles = state.vehicles.filter(v => v.companyId === company.id);
            const cases = state.cases.filter(c => c.companyId === company.id);

            return (
              <div key={company.id} className="surface-1 rounded-lg border border-border overflow-hidden">
                <button
                  onClick={() => setSelectedCompanyId(company.id)}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors text-left"
                >
                  <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{company.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {company.state} · {vehicles.length} vehicles · {cases.length} cases
                      {company.mc && ` · MC: ${company.mc}`}
                    </p>
                  </div>
                  <div className="flex gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                    <Button variant="ghost" size="sm" onClick={() => setEditCompany(company)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => deleteCompany(company.id)}>
                      <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                    </Button>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <CompanyFormDialog open={showCreate || !!editCompany} onOpenChange={(v) => { setShowCreate(false); if (!v) setEditCompany(null); }} company={editCompany} />
    </div>
  );
}
