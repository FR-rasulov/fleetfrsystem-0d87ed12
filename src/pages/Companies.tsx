import { useState } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Plus, Building2, Search, ChevronRight, Trash2, Pencil, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CompanyFormDialog } from '@/components/CompanyFormDialog';
import { VehicleFormDialog } from '@/components/VehicleFormDialog';
import { useNavigate } from 'react-router-dom';
import type { Company, Vehicle } from '@/types';

export default function Companies() {
  const { state, deleteCompany, deleteVehicle } = useFleet();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editCompany, setEditCompany] = useState<Company | null>(null);
  const [showVehicle, setShowVehicle] = useState<string | null>(null);
  const [editVehicle, setEditVehicle] = useState<Vehicle | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = state.companies.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase())
  );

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
            const trucks = vehicles.filter(v => v.type === 'Truck' || v.type === 'Truck&Trailer');
            const trailers = vehicles.filter(v => v.type === 'Trailer');
            const cases = state.cases.filter(c => c.companyId === company.id);
            const expanded = expandedId === company.id;

            return (
              <div key={company.id} className="surface-1 rounded-lg border border-border overflow-hidden">
                <button
                  onClick={() => setExpandedId(expanded ? null : company.id)}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors text-left"
                >
                  <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${expanded ? 'rotate-90' : ''}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{company.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {company.state} · {vehicles.length} vehicles · {cases.length} cases
                      {company.mc && ` · MC: ${company.mc}`}
                      {company.dot && ` · DOT: ${company.dot}`}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); setEditCompany(company); }}>
                      Edit
                    </Button>
                    <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); deleteCompany(company.id); }}>
                      <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                    </Button>
                  </div>
                </button>

                {expanded && (
                  <div className="border-t border-border px-4 py-4 bg-accent/20 space-y-5">
                    {/* Company Info */}
                    {(company.notes || company.supportedPaymentMethods.length > 0) && (
                      <div className="space-y-2">
                        {company.notes && <p className="text-xs text-muted-foreground">{company.notes}</p>}
                        {company.supportedPaymentMethods.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {company.supportedPaymentMethods.map(m => (
                              <span key={m} className="text-[10px] px-2 py-0.5 rounded-full bg-accent text-accent-foreground">{m}</span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Trucks */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Trucks</h4>
                        <Button variant="ghost" size="sm" onClick={() => { setEditVehicle(null); setShowVehicle(company.id); }}>
                          <Plus className="h-3.5 w-3.5 mr-1" /> Add
                        </Button>
                      </div>
                      {trucks.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No trucks</p>
                      ) : (
                        <div className="space-y-1">
                          {trucks.map(v => (
                            <div key={v.id} className="flex items-center justify-between text-sm py-1.5 px-2 rounded bg-background/50">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <Truck className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                  <span className="font-medium">{v.unitNumber}</span>
                                  {v.leaseType && <span className="text-[10px] px-1.5 py-0.5 rounded bg-accent text-accent-foreground">{v.leaseType}</span>}
                                </div>
                                <div className="text-[11px] text-muted-foreground ml-5.5 mt-0.5 flex flex-wrap gap-x-3">
                                  {v.vin && <span>VIN: {v.vin}</span>}
                                  {v.assignedDriver && <span>Driver: {v.assignedDriver}</span>}
                                  {v.stateRegistered && <span>State: {v.stateRegistered}</span>}
                                </div>
                              </div>
                              <div className="flex gap-1 shrink-0">
                                <button onClick={() => { setEditVehicle(v); setShowVehicle(company.id); }} className="text-muted-foreground hover:text-foreground p-1">
                                  <Pencil className="h-3 w-3" />
                                </button>
                                <button onClick={() => deleteVehicle(v.id)} className="text-muted-foreground hover:text-destructive p-1">
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Trailers */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Trailers</h4>
                      </div>
                      {trailers.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No trailers</p>
                      ) : (
                        <div className="space-y-1">
                          {trailers.map(v => {
                            const linkedTruck = v.linkedTruckId ? state.vehicles.find(t => t.id === v.linkedTruckId) : null;
                            return (
                              <div key={v.id} className="flex items-center justify-between text-sm py-1.5 px-2 rounded bg-background/50">
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-medium">{v.unitNumber}</span>
                                    {linkedTruck && <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary">→ {linkedTruck.unitNumber}</span>}
                                  </div>
                                  <div className="text-[11px] text-muted-foreground mt-0.5 flex flex-wrap gap-x-3">
                                    {v.vin && <span>VIN: {v.vin}</span>}
                                  </div>
                                </div>
                                <div className="flex gap-1 shrink-0">
                                  <button onClick={() => { setEditVehicle(v); setShowVehicle(company.id); }} className="text-muted-foreground hover:text-foreground p-1">
                                    <Pencil className="h-3 w-3" />
                                  </button>
                                  <button onClick={() => deleteVehicle(v.id)} className="text-muted-foreground hover:text-destructive p-1">
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Cases */}
                    {cases.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Cases ({cases.length})</h4>
                        <div className="space-y-1">
                          {cases.slice(0, 5).map(c => {
                            const st = state.statuses.find(s => s.id === c.statusId);
                            return (
                              <button key={c.id} onClick={() => navigate(`/cases/${c.id}`)} className="w-full text-left flex items-center justify-between py-1.5 px-2 rounded bg-background/50 hover:bg-accent/50 transition-colors">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-xs font-mono text-muted-foreground shrink-0">{c.caseNumber}</span>
                                  <span className="text-sm truncate">{c.issueDescription}</span>
                                </div>
                                {st && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0" style={{ backgroundColor: `${st.color}18`, color: st.color }}>
                                    {st.name}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                          {cases.length > 5 && <p className="text-xs text-muted-foreground text-center">+ {cases.length - 5} more</p>}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <CompanyFormDialog open={showCreate || !!editCompany} onOpenChange={(v) => { setShowCreate(false); if (!v) setEditCompany(null); }} company={editCompany} />
      <VehicleFormDialog open={!!showVehicle} onOpenChange={(v) => { if (!v) { setShowVehicle(null); setEditVehicle(null); } }} companyId={showVehicle || ''} vehicle={editVehicle} />
    </div>
  );
}
