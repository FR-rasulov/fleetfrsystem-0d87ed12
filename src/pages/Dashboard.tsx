import { useFleet } from '@/store/FleetContext';
import { FolderOpen, Building2, Truck, AlertCircle, Activity, BarChart3 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { StatusBadge } from '@/components/StatusBadge';
import { format } from 'date-fns';
import { useMemo } from 'react';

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

  const recentCases = useMemo(() =>
    [...state.cases]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 5),
    [state.cases]
  );

  const recentActivity = useMemo(() =>
    [...state.activityLog]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 8),
    [state.activityLog]
  );

  // Cases by status distribution
  const statusDistribution = useMemo(() => {
    const counts: Record<string, number> = {};
    state.cases.forEach(c => {
      counts[c.statusId] = (counts[c.statusId] || 0) + 1;
    });
    return state.statuses
      .filter(s => counts[s.id])
      .map(s => ({ ...s, count: counts[s.id] || 0 }))
      .sort((a, b) => b.count - a.count);
  }, [state.cases, state.statuses]);

  const maxCount = Math.max(...statusDistribution.map(s => s.count), 1);

  const stats = [
    { label: 'Open Cases', value: openCases, icon: AlertCircle, accent: 'text-primary' },
    { label: 'Total Cases', value: totalCases, icon: FolderOpen, accent: 'text-muted-foreground' },
    { label: 'Companies', value: totalCompanies, icon: Building2, accent: 'hsl(var(--status-done))' },
    { label: 'Vehicles', value: totalVehicles, icon: Truck, accent: 'text-muted-foreground' },
  ];

  return (
    <div className="max-w-6xl mx-auto animate-fade-in">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Fleet operations overview</p>
      </div>

      {/* Stats */}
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        {/* Cases by Status */}
        <div className="surface-1 rounded-lg border border-border">
          <div className="px-5 py-4 border-b border-border flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold">Cases by Status</h2>
          </div>
          {statusDistribution.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-xs text-muted-foreground">No data yet</p>
            </div>
          ) : (
            <div className="p-4 space-y-3">
              {statusDistribution.map(s => (
                <div key={s.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                      <span>{s.name}</span>
                    </div>
                    <span className="font-mono font-medium">{s.count}</span>
                  </div>
                  <div className="h-1.5 bg-accent rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${(s.count / maxCount) * 100}%`, backgroundColor: s.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Activity */}
        <div className="lg:col-span-2 surface-1 rounded-lg border border-border">
          <div className="px-5 py-4 border-b border-border flex items-center gap-2">
            <Activity className="h-4 w-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold">Recent Activity</h2>
          </div>
          {recentActivity.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-xs text-muted-foreground">No activity yet</p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {recentActivity.map(log => {
                const relatedCase = state.cases.find(c => c.id === log.caseId);
                return (
                  <div
                    key={log.id}
                    onClick={() => relatedCase && navigate(`/cases/${relatedCase.id}`)}
                    className="px-5 py-2.5 flex items-start gap-3 hover:bg-accent/50 cursor-pointer transition-colors"
                  >
                    <div className={`mt-0.5 h-1.5 w-1.5 rounded-full shrink-0 ${
                      log.type === 'payment' ? 'bg-emerald-500' :
                      log.type === 'status_change' ? 'bg-primary' :
                      log.type === 'attachment' ? 'bg-violet-500' :
                      'bg-muted-foreground/40'
                    }`} />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs truncate">{log.message}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        {relatedCase?.caseNumber && <span className="font-mono">{relatedCase.caseNumber} · </span>}
                        {format(new Date(log.createdAt), 'MMM d, h:mm a')}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Recent Cases */}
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
              const vehicle = state.vehicles.find(v => v.id === c.vehicleId);
              return (
                <button
                  key={c.id}
                  onClick={() => navigate(`/cases/${c.id}`)}
                  className="w-full flex items-center gap-4 px-5 py-3 text-left hover:bg-accent/50 transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-muted-foreground">{c.caseNumber}</span>
                      {vehicle && <span className="text-xs text-muted-foreground">{vehicle.type} {vehicle.unitNumber}</span>}
                      {status && <StatusBadge name={status.name} color={status.color} />}
                    </div>
                    <p className="text-sm font-medium mt-0.5 truncate">{c.issueDescription}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{company?.name || 'Unknown'} · {c.driverName}</p>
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
