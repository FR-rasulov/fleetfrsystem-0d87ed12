import { useFleet } from '@/store/FleetContext';
import { FolderOpen, Building2, Truck, AlertCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { StatusBadge } from '@/components/StatusBadge';
import { format } from 'date-fns';

export default function Dashboard() {
  const { state } = useFleet();
  const navigate = useNavigate();

  const totalCases = state.cases.length;
  const openCases = state.cases.filter(c => {
    const s = state.statuses.find(st => st.id === c.statusId);
    return s && !s.isFinal;
  }).length;
  const totalCompanies = state.companies.length;
  const totalVehicles = state.vehicles.length;

  const recentCases = [...state.cases]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5);

  const stats = [
    { label: 'Total Cases', value: totalCases, icon: FolderOpen, accent: 'text-primary' },
    { label: 'Open Cases', value: openCases, icon: AlertCircle, accent: 'text-status-progress' },
    { label: 'Companies', value: totalCompanies, icon: Building2, accent: 'text-status-done' },
    { label: 'Vehicles', value: totalVehicles, icon: Truck, accent: 'text-muted-foreground' },
  ];

  return (
    <div className="max-w-6xl mx-auto animate-fade-in">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Fleet operations overview</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {stats.map(s => (
          <div key={s.label} className="surface-1 rounded-lg border border-border p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-muted-foreground">{s.label}</span>
              <s.icon className={`h-4 w-4 ${s.accent}`} />
            </div>
            <p className="text-2xl font-semibold">{s.value}</p>
          </div>
        ))}
      </div>

      <div className="surface-1 rounded-lg border border-border">
        <div className="px-5 py-4 border-b border-border">
          <h2 className="text-sm font-semibold">Recent Cases</h2>
        </div>
        {recentCases.length === 0 ? (
          <div className="p-12 text-center">
            <FolderOpen className="h-8 w-8 text-muted-foreground/40 mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">No cases yet</p>
            <button onClick={() => navigate('/cases')} className="text-sm text-primary hover:underline mt-1">
              Create your first case
            </button>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {recentCases.map(c => {
              const status = state.statuses.find(s => s.id === c.statusId);
              const company = state.companies.find(co => co.id === c.companyId);
              return (
                <button
                  key={c.id}
                  onClick={() => navigate(`/cases/${c.id}`)}
                  className="w-full flex items-center gap-4 px-5 py-3 text-left hover:bg-accent/50 transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-muted-foreground">{c.caseNumber}</span>
                      {status && <StatusBadge name={status.name} color={status.color} />}
                    </div>
                    <p className="text-sm font-medium mt-0.5 truncate">{c.issueDescription}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{company?.name || 'Unknown'}</p>
                  </div>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {format(new Date(c.createdAt), 'MMM d, yyyy')}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
