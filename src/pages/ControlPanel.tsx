import { useMemo, useState } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { Timetable } from '@/components/Timetable';
import { cn } from '@/lib/utils';

const ymKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}`;

export default function ControlPanel() {
  const { state } = useFleet();
  const [tab, setTab] = useState('overview');

  const finalIds = useMemo(() => new Set(state.statuses.filter(s => s.isFinal).map(s => s.id)), [state.statuses]);
  const doneStatus = state.statuses.find(s => s.isFinal && /done|complete/i.test(s.name));
  const cancelledStatus = state.statuses.find(s => s.isFinal && /cancel/i.test(s.name));

  // Overview metrics
  const metrics = useMemo(() => {
    const total = state.cases.length;
    const done = doneStatus ? state.cases.filter(c => c.statusId === doneStatus.id).length : 0;
    const cancelled = cancelledStatus ? state.cases.filter(c => c.statusId === cancelledStatus.id).length : 0;
    const active = state.cases.filter(c => !finalIds.has(c.statusId)).length;

    const now = new Date();
    const thisMonth = ymKey(now);
    const last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonth = ymKey(last);

    const inMonth = (key: string) => state.cases.filter(c => ymKey(new Date(c.createdAt)) === key);
    const thisCount = inMonth(thisMonth).length;
    const lastCount = inMonth(lastMonth).length;
    const hasPrev = lastCount > 0;
    const change = hasPrev ? ((thisCount - lastCount) / lastCount) * 100 : null;

    return { total, done, cancelled, active, change, hasPrev };
  }, [state.cases, finalIds, doneStatus, cancelledStatus]);

  // Status analytics — only with count > 0, sorted DESC
  const statusBreakdown = useMemo(() => {
    const total = state.cases.length || 1;
    return state.statuses
      .map(s => ({ status: s, count: state.cases.filter(c => c.statusId === s.id).length }))
      .filter(x => x.count > 0)
      .sort((a, b) => b.count - a.count)
      .map(x => ({ ...x, pct: (x.count / total) * 100 }));
  }, [state.cases, state.statuses]);

  // Agent performance
  const agentRows = useMemo(() => {
    return state.agents.map(a => {
      const cases = state.cases.filter(c => c.agentId === a.id);
      const total = cases.length;
      const done = doneStatus ? cases.filter(c => c.statusId === doneStatus.id).length : 0;
      const active = cases.filter(c => !finalIds.has(c.statusId)).length;
      const efficiency = total > 0 ? (done / total) * 100 : 0;
      return { agent: a, total, done, active, efficiency };
    });
  }, [state.agents, state.cases, doneStatus, finalIds]);

  return (
    <div className="max-w-6xl mx-auto animate-fade-in">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Control Panel</h1>
        <p className="text-sm text-muted-foreground mt-1">Operations analytics, performance and scheduling.</p>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="statuses">Status Analytics</TabsTrigger>
          <TabsTrigger value="agents">Agent Performance</TabsTrigger>
          <TabsTrigger value="timetable">Timetable</TabsTrigger>
        </TabsList>

        {/* OVERVIEW */}
        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <MetricCard label="Total Cases" value={metrics.total} />
            <MetricCard label="Done" value={metrics.done} accent="#22c55e" />
            <MetricCard label="Cancelled" value={metrics.cancelled} accent="#ef4444" />
            <MetricCard label="Active" value={metrics.active} accent="#3b82f6" />
          </div>

          {metrics.hasPrev && metrics.change !== null && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">vs. last month</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2">
                  {metrics.change > 0 ? (
                    <TrendingUp className="h-5 w-5 text-emerald-500" />
                  ) : metrics.change < 0 ? (
                    <TrendingDown className="h-5 w-5 text-destructive" />
                  ) : (
                    <Minus className="h-5 w-5 text-muted-foreground" />
                  )}
                  <span className={cn(
                    'text-xl font-semibold',
                    metrics.change > 0 ? 'text-emerald-500' : metrics.change < 0 ? 'text-destructive' : 'text-muted-foreground'
                  )}>
                    {metrics.change > 0 ? '+' : ''}{metrics.change.toFixed(1)}%
                  </span>
                  <span className="text-xs text-muted-foreground">case volume change</span>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* STATUS ANALYTICS */}
        <TabsContent value="statuses">
          {statusBreakdown.length === 0 ? (
            <p className="text-sm text-muted-foreground">No cases to analyze yet.</p>
          ) : (
            <div className="surface-1 rounded-lg border border-border p-4 space-y-3">
              {statusBreakdown.map(({ status, count, pct }) => (
                <div key={status.id}>
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: status.color }} />
                      <span className="text-sm font-medium">{status.name}</span>
                    </div>
                    <div className="text-sm text-muted-foreground">
                      <span className="font-semibold text-foreground">{count}</span>
                      <span className="ml-2">{pct.toFixed(1)}%</span>
                    </div>
                  </div>
                  <div className="h-1.5 rounded-full bg-accent overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: status.color }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* AGENT PERFORMANCE */}
        <TabsContent value="agents">
          {agentRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No agents added.</p>
          ) : (
            <div className="surface-1 rounded-lg border border-border overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-4 py-2.5">Agent</th>
                    <th className="text-right text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-4 py-2.5">Total</th>
                    <th className="text-right text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-4 py-2.5">Done</th>
                    <th className="text-right text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-4 py-2.5">Active</th>
                    <th className="text-right text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-4 py-2.5">Efficiency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {agentRows.map(r => (
                    <tr key={r.agent.id}>
                      <td className="px-4 py-2.5 text-sm font-medium">{r.agent.name}</td>
                      <td className="px-4 py-2.5 text-sm text-right">{r.total}</td>
                      <td className="px-4 py-2.5 text-sm text-right text-emerald-500">{r.done}</td>
                      <td className="px-4 py-2.5 text-sm text-right text-primary">{r.active}</td>
                      <td className="px-4 py-2.5 text-sm text-right font-semibold">{r.efficiency.toFixed(0)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        {/* TIMETABLE */}
        <TabsContent value="timetable">
          <Timetable />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function MetricCard({ label, value, accent }: { label: string; value: number; accent?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">{label}</div>
        <div className="text-2xl font-semibold mt-1" style={accent ? { color: accent } : undefined}>{value}</div>
      </CardContent>
    </Card>
  );
}
