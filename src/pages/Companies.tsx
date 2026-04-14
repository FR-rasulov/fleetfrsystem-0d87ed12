import { useState } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Plus, Building2, Search, ChevronRight, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CompanyFormDialog } from '@/components/CompanyFormDialog';
import { VehicleFormDialog } from '@/components/VehicleFormDialog';
import { useNavigate } from 'react-router-dom';
import type { Company } from '@/types';

export default function Companies() {
  const { state, deleteCompany, deleteVehicle } = useFleet();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editCompany, setEditCompany] = useState<Company | null>(null);
  const [showVehicle, setShowVehicle] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = state.companies.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="max-w-4xl mx-auto animate-fade-in">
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
                  <div className="border-t border-border px-4 py-3 bg-accent/20">
                    {company.notes && <p className="text-xs text-muted-foreground mb-3">{company.notes}</p>}
                    {company.supportedPaymentMethods.length > 0 && (
                      <div className="flex flex-wrap gap-1 mb-3">
                        {company.supportedPaymentMethods.map(m => (
                          <span key={m} className="text-[10px] px-2 py-0.5 rounded-full bg-accent text-accent-foreground">{m}</span>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Vehicles</h4>
                      <Button variant="ghost" size="sm" onClick={() => setShowVehicle(company.id)}>
                        <Plus className="h-3.5 w-3.5 mr-1" /> Add
                      </Button>
                    </div>
                    {vehicles.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No vehicles</p>
                    ) : (
                      <div className="space-y-1">
                        {vehicles.map(v => (
                          <div key={v.id} className="flex items-center justify-between text-sm py-1">
                            <span>{v.type} — {v.unitNumber}</span>
                            <button onClick={() => deleteVehicle(v.id)} className="text-muted-foreground hover:text-destructive">
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {cases.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-border">
                        <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Recent Cases</h4>
                        {cases.slice(0, 3).map(c => (
                          <button key={c.id} onClick={() => navigate(`/cases/${c.id}`)} className="block text-sm text-primary hover:underline">
                            {c.caseNumber} — {c.issueDescription}
                          </button>
                        ))}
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
      <VehicleFormDialog open={!!showVehicle} onOpenChange={() => setShowVehicle(null)} companyId={showVehicle || ''} />
    </div>
  );
}
