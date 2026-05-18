import { useFleet } from '@/store/FleetContext';
import { FolderOpen, Building2, Truck, AlertCircle, BarChart3, Wrench, Briefcase, ChevronRight, Flame, DollarSign, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { StatusBadge } from '@/components/StatusBadge';
import { format, subDays } from 'date-fns';
import { useMemo } from 'react';
import { computeMaintenance, remainingTone } from '@/components/MaintenancePanel';
import { computeComplianceStatus } from '@/lib/compliance';
import { PullToRefresh } from '@/components/PullToRefresh';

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

  // Cases by status distribution (with %)
  const statusDistribution = useMemo(() => {
    const counts: Record<string, number> = {};
    state.cases.forEach(c => { counts[c.statusId] = (counts[c.statusId] || 0) + 1; });
    return state.statuses
      .filter(s => counts[s.id])
      .map(s => ({ ...s, count: counts[s.id] || 0 }))
      .sort((a, b) => b.count - a.count);
  }, [state.cases, state.statuses]);
  const totalForStatus = statusDistribution.reduce((n, s) => n + s.count, 0) || 1;

  // Fleet status distribution
  const fleetStatus = useMemo(() => {
    const map: Record<string, number> = {};
    state.vehicles.forEach(v => {
      const k = v.status || 'Unset';
      map[k] = (map[k] || 0) + 1;
    });
    return Object.entries(map).map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
  }, [state.vehicles]);

  // Ownership distribution
  const ownershipDist = useMemo(() => {
    const map: Record<string, number> = {};
    state.vehicles.forEach(v => {
      const k = v.ownershipType || 'Unset';
      map[k] = (map[k] || 0) + 1;
    });
    return Object.entries(map).map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
  }, [state.vehicles]);

  // Maintenance alerts — top 5 vehicles closest to next oil change
  const maintenanceAlerts = useMemo(() => {
    return state.vehicles
      .filter(v => v.maintenanceEnabled)
      .map(v => {
        const m = computeMaintenance(v);
        if (!m) return null;
        const tone = remainingTone(m.remaining);
        const company = state.companies.find(c => c.id === v.companyId);
        return { v, m, tone, companyName: company?.name || '—' };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.m.remaining - b.m.remaining)
      .slice(0, 5);
  }, [state.vehicles, state.companies]);

  // Compliance + PM operational alerts (deep-link into Maintenance & Compliance)
  const opsAlerts = useMemo(() => {
    const out = { complianceExpired: 0, complianceCritical: 0, complianceDueSoon: 0, pmOverdue: 0, pmCritical: 0 };
    state.vehicles.forEach((v) => {
      const c = computeComplianceStatus(v);
      if (c.kind === 'expired') out.complianceExpired++;
      else if (c.kind === 'critical') out.complianceCritical++;
      else if (c.kind === 'warning') out.complianceDueSoon++;
      if (v.maintenanceEnabled) {
        const m = computeMaintenance(v);
        if (m) {
          if (m.remaining < 0) out.pmOverdue++;
          else if (m.remaining <= 1000) out.pmCritical++;
        }
      }
    });
    return out;
  }, [state.vehicles]);

  // Analytics — last 30 days, completed cases only
  const analytics = useMemo(() => {
    const finalIds = new Set(state.statuses.filter(s => s.isFinal).map(s => s.id));
    const cutoff = subDays(new Date(), 30);
    const completed = state.cases.filter(c => {
      if (!finalIds.has(c.statusId)) return false;
      const d = c.doneDate ? new Date(c.doneDate) : new Date(c.createdAt);
      return d >= cutoff;
    });
    const issueCounts: Record<string, number> = {};
    const costByCat: Record<string, number> = {};
    const paySum: Record<string, number> = {};
    state.payments.forEach(p => { paySum[p.caseId] = (paySum[p.caseId] || 0) + p.amount; });
    completed.forEach(c => {
      const cat = c.category || 'Uncategorized';
      issueCounts[cat] = (issueCounts[cat] || 0) + 1;
      costByCat[cat] = (costByCat[cat] || 0) + (paySum[c.id] || 0);
    });
    const issueRanked = Object.entries(issueCounts).sort((a, b) => b[1] - a[1]);
    const costRanked = Object.entries(costByCat).sort((a, b) => b[1] - a[1]);
    return {
      mostCommon: issueRanked[0] || null,
      mostExpensive: costRanked[0] || null,
      completedCount: completed.length,
    };
  }, [state.cases, state.statuses, state.payments]);

  const stats = [
    { label: 'Open Cases', value: openCases, icon: AlertCircle, accent: 'text-primary' },
    { label: 'Total Cases', value: totalCases, icon: FolderOpen, accent: 'text-muted-foreground' },
    { label: 'Companies', value: totalCompanies, icon: Building2, accent: 'text-emerald-500' },
    { label: 'Vehicles', value: totalVehicles, icon: Truck, accent: 'text-muted-foreground' },
  ];

  const onRefresh = async () => { await new Promise(r => setTimeout(r, 350)); };

  return (
    <PullToRefresh onRefresh={onRefresh}>
    <div className="max-w-6xl mx-auto animate-fade-in">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Fleet operations overview</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {stats.map(s => (
          <div key={s.label} className="surface-1 rounded-lg border border-border p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-muted-foreground">{s.label}</span>
              <s.icon className={`h-4 w-4 ${s.accent}`} />
            </div>
            <p className="text-2xl font-semibold tabular-nums">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Analytics — completed cases, last 30 days */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div className="surface-1 rounded-lg border border-border p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] uppercase tracking-wider font-medium text-muted-foreground">Most Common Issue · 30d</span>
            <Flame className="h-4 w-4 text-amber-500" />
          </div>
          {analytics.mostCommon ? (
            <>
              <p className="text-lg font-semibold truncate">{analytics.mostCommon[0]}</p>
              <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">{analytics.mostCommon[1]} completed case{analytics.mostCommon[1] === 1 ? '' : 's'}</p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No completed cases yet</p>
          )}
        </div>
        <div className="surface-1 rounded-lg border border-border p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] uppercase tracking-wider font-medium text-muted-foreground">Most Expensive Category · 30d</span>
            <DollarSign className="h-4 w-4 text-emerald-500" />
          </div>
          {analytics.mostExpensive && analytics.mostExpensive[1] > 0 ? (
            <>
              <p className="text-lg font-semibold truncate">{analytics.mostExpensive[0]}</p>
              <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">${analytics.mostExpensive[1].toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No payment data yet</p>
          )}
        </div>
      </div>


      {/* Compliance & PM operational alerts (deep-link) */}
      <div className="surface-1 rounded-lg border border-border mb-6">
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">Compliance &amp; PM Alerts</h2>
          </div>
          <button onClick={() => navigate('/maintenance-compliance')} className="text-[11px] text-primary hover:underline">
            Open workspace
          </button>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 divide-x divide-border border-b border-border">
          {[
            { label: 'Compliance Expired', count: opsAlerts.complianceExpired, to: '/maintenance-compliance?compliance=expired', cls: 'text-rose-500' },
            { label: 'Compliance Critical', count: opsAlerts.complianceCritical, to: '/maintenance-compliance?compliance=critical', cls: 'text-orange-500' },
            { label: 'Compliance Due Soon', count: opsAlerts.complianceDueSoon, to: '/maintenance-compliance?compliance=warning', cls: 'text-amber-500' },
            { label: 'PM Overdue', count: opsAlerts.pmOverdue, to: '/maintenance-compliance?pm=overdue', cls: 'text-rose-500' },
            { label: 'PM Critical', count: opsAlerts.pmCritical, to: '/maintenance-compliance?pm=critical', cls: 'text-orange-500' },
          ].map((a) => (
            <button
              key={a.label}
              onClick={() => navigate(a.to)}
              className="px-4 py-3 text-left hover:bg-accent/30 transition-colors"
            >
              <div className="text-[10px] uppercase tracking-wider font-medium text-muted-foreground">{a.label}</div>
              <div className={`text-xl font-semibold tabular-nums mt-0.5 ${a.cls}`}>{a.count}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="surface-1 rounded-lg border border-border mb-6">
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-amber-500" />
            <h2 className="text-sm font-semibold">Maintenance Alerts</h2>
          </div>
          <span className="text-[11px] text-muted-foreground">Top vehicles closest to next oil change</span>
        </div>
        {maintenanceAlerts.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-xs text-muted-foreground">No vehicles with maintenance tracking enabled yet.</p>
            <button onClick={() => navigate('/companies')} className="text-xs text-primary hover:underline mt-1.5">Open a vehicle to enable</button>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {maintenanceAlerts.map(({ v, m, tone, companyName }) => (
              <button
                key={v.id}
                onClick={() => navigate(`/companies?company=${v.companyId}`)}
                className="w-full flex items-center gap-3 px-5 py-3 text-left hover:bg-accent/30 transition-colors"
              >
                <div className={`text-[10px] font-semibold px-2 py-1 rounded border tabular-nums ${tone.cls}`}>{tone.label}</div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold flex items-center gap-2">
                    <span className="font-mono">Unit {v.unitNumber}</span>
                    <span className="text-xs text-muted-foreground font-normal truncate">— {companyName}</span>
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
                    {m.remaining.toLocaleString()} mi remaining · next at {m.next.toLocaleString()} mi · {v.oilType || 'No oil type set'}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Cases by Status (left) + Fleet Status + Ownership (right column stack) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {/* Cases by Status */}
        <div className="surface-1 rounded-lg border border-border lg:col-span-1">
          <div className="px-5 py-3.5 border-b border-border flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold">Cases by Status</h2>
          </div>
          {statusDistribution.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-xs text-muted-foreground">No cases yet</p>
            </div>
          ) : (
            <div className="p-4 space-y-3">
              {statusDistribution.map(s => {
                const pct = (s.count / totalForStatus) * 100;
                return (
                  <div key={s.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                        <span className="font-medium truncate">{s.name}</span>
                      </div>
                      <span className="font-mono tabular-nums">
                        <span className="font-semibold">{s.count}</span>
                        <span className="text-muted-foreground ml-1.5">{pct.toFixed(0)}%</span>
                      </span>
                    </div>
                    <div className="h-1.5 bg-accent rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, backgroundColor: s.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Fleet Status Overview */}
        <div className="surface-1 rounded-lg border border-border">
          <div className="px-5 py-3.5 border-b border-border flex items-center gap-2">
            <Truck className="h-4 w-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold">Fleet Status</h2>
          </div>
          {fleetStatus.length === 0 ? (
            <div className="p-8 text-center"><p className="text-xs text-muted-foreground">No vehicles yet</p></div>
          ) : (
            <DistributionList items={fleetStatus} colorMap={(k) => fleetStatusColor(k)} />
          )}
        </div>

        {/* Ownership Distribution */}
        <div className="surface-1 rounded-lg border border-border">
          <div className="px-5 py-3.5 border-b border-border flex items-center gap-2">
            <Briefcase className="h-4 w-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold">Ownership</h2>
          </div>
          {ownershipDist.length === 0 ? (
            <div className="p-8 text-center"><p className="text-xs text-muted-foreground">No vehicles yet</p></div>
          ) : (
            <DistributionList items={ownershipDist} colorMap={(k) => ownershipColor(k)} />
          )}
        </div>
      </div>

      {/* Recent Cases */}
      <div className="surface-1 rounded-lg border border-border">
        <div className="px-5 py-3.5 border-b border-border">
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
    </PullToRefresh>
  );
}

function DistributionList({ items, colorMap }: { items: { key: string; count: number }[]; colorMap: (k: string) => string }) {
  const total = items.reduce((n, i) => n + i.count, 0) || 1;
  return (
    <div className="p-4 space-y-3">
      {items.map(({ key, count }) => {
        const pct = (count / total) * 100;
        const color = colorMap(key);
        return (
          <div key={key} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                <span className="font-medium truncate">{key}</span>
              </div>
              <span className="font-mono tabular-nums">
                <span className="font-semibold">{count}</span>
                <span className="text-muted-foreground ml-1.5">{pct.toFixed(0)}%</span>
              </span>
            </div>
            <div className="h-1.5 bg-accent rounded-full overflow-hidden">
              <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function fleetStatusColor(s: string): string {
  const lc = s.toLowerCase();
  if (lc.startsWith('active')) return 'hsl(160 84% 39%)';
  if (lc.includes('not active')) return 'hsl(220 9% 46%)';
  if (lc.includes('not ready')) return 'hsl(38 92% 50%)';
  if (lc.includes('ready')) return 'hsl(199 89% 48%)';
  if (lc.includes('yard')) return 'hsl(258 90% 66%)';
  if (lc.includes('parking')) return 'hsl(215 20% 55%)';
  return 'hsl(220 9% 46%)';
}

function ownershipColor(o: string): string {
  if (o.startsWith('Lease')) return 'hsl(38 92% 50%)';
  if (o.startsWith('Owner Operator')) return 'hsl(199 89% 48%)';
  if (o.startsWith('External')) return 'hsl(258 90% 66%)';
  if (o.startsWith('Company')) return 'hsl(160 84% 39%)';
  return 'hsl(220 9% 46%)';
}
