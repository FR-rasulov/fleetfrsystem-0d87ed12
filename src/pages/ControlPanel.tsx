import { useMemo, useState } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { TrendingUp, TrendingDown, Minus, Trophy, Circle, Loader2, Pin, PinOff, Trash2, Send } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { getCurrentActor } from '@/lib/activity';
import { useShiftHandovers } from '@/hooks/useShiftHandovers';
import { Timetable } from '@/components/Timetable';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type { WeekDay } from '@/types';
import { useCompanyUsers } from '@/hooks/useCompanyUsers';
import { CompanyAvatar } from '@/components/profile/CompanyAvatar';
import { RelativeTime } from '@/components/common/RelativeTime';

const ymKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}`;
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const WEEKDAYS: WeekDay[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export default function ControlPanel() {
  const { state } = useFleet();
  const { users, loading: usersLoading } = useCompanyUsers();
  const [tab, setTab] = useState('overview');
  const [heatmapDays, setHeatmapDays] = useState<7 | 30>(7);
  const [handoverText, setHandoverText] = useState('');

  /** Shared, pinnable handovers so the next shift starts with the same context. */
  const {
    handovers,
    loading: handoversLoading,
    add: addHandover,
    togglePin: toggleHandoverPin,
    remove: removeHandover,
  } = useShiftHandovers(getCurrentActor()?.snapshot.displayName || 'Dispatcher');

  /** Real registered users, oldest account first (RPC already orders by created_at). */
  const roster = useMemo(() => users.map(u => ({ id: u.id, name: u.name })), [users]);


  const finalIds = useMemo(() => new Set(state.statuses.filter(s => s.isFinal).map(s => s.id)), [state.statuses]);
  const doneStatus = state.statuses.find(s => s.isFinal && /done|complete/i.test(s.name));
  const cancelledStatus = state.statuses.find(s => s.isFinal && /cancel/i.test(s.name));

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

  const statusBreakdown = useMemo(() => {
    const total = state.cases.length || 1;
    return state.statuses
      .map(s => ({ status: s, count: state.cases.filter(c => c.statusId === s.id).length }))
      .filter(x => x.count > 0)
      .sort((a, b) => b.count - a.count)
      .map(x => ({ ...x, pct: (x.count / total) * 100 }));
  }, [state.cases, state.statuses]);

  const agentRows = useMemo(() => {
    return roster.map(a => {
      const cases = state.cases.filter(c => c.agentId === a.id);
      const total = cases.length;
      const done = doneStatus ? cases.filter(c => c.statusId === doneStatus.id).length : 0;
      const active = cases.filter(c => !finalIds.has(c.statusId)).length;
      const efficiency = total > 0 ? (done / total) * 100 : 0;
      return { agent: a, total, done, active, efficiency };
    });
  }, [roster, state.cases, doneStatus, finalIds]);

  // ==== Heatmap: users × last N days ====
  const heatmap = useMemo(() => {
    const days: { key: string; label: string }[] = [];
    const now = new Date();
    for (let i = heatmapDays - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      days.push({ key: dayKey(d), label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) });
    }
    const rows = roster.map(a => {
      const cells = days.map(day => {
        const count = state.cases.filter(c =>
          c.agentId === a.id && dayKey(new Date(c.createdAt)) === day.key
        ).length;
        return { day: day.key, count };
      });
      const max = Math.max(0, ...cells.map(c => c.count));
      return { agent: a, cells, max };
    });
    const globalMax = Math.max(0, ...rows.flatMap(r => r.cells.map(c => c.count)));
    return { days, rows, globalMax };
  }, [roster, state.cases, heatmapDays]);

  // ==== Top 3 busiest users (period = heatmapDays) ====
  const topAgents = useMemo(() => {
    const cutoff = Date.now() - heatmapDays * 86400000;
    return roster
      .map(a => {
        const cases = state.cases.filter(c => c.agentId === a.id && new Date(c.createdAt).getTime() >= cutoff);
        const total = cases.length;
        const done = doneStatus ? cases.filter(c => c.statusId === doneStatus.id).length : 0;
        const donePct = total > 0 ? (done / total) * 100 : 0;
        return { agent: a, total, donePct };
      })
      .filter(x => x.total > 0)
      .sort((a, b) => b.total - a.total)
      .slice(0, 3);
  }, [roster, state.cases, doneStatus, heatmapDays]);

  /** Open (non-final) incidents each agent currently owns. */
  const activeLoadByAgent = useMemo(
    () => new Map(agentRows.map(r => [r.agent.id, r.active])),
    [agentRows],
  );

  /** Open incidents nobody owns yet — the real triage queue for a shift. */
  const unassignedActive = useMemo(
    () => state.cases.filter(c => !c.agentId && !finalIds.has(c.statusId)).length,
    [state.cases, finalIds],
  );

  const sortedHandovers = useMemo(
    () => [...handovers].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }),
    [handovers],
  );

  const submitHandover = () => {
    if (!handoverText.trim()) return;
    addHandover(handoverText);
    setHandoverText('');
  };

  // ==== Who's online now (real presence from user_last_seen, shift context) ====
  const onlineAgents = useMemo(() => {
    const now = new Date();
    const dow = WEEKDAYS[now.getDay()];
    const cur = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    return users.map(u => {
      const sched = state.schedules.find(s => s.agentId === u.id);
      const todayShifts = sched?.shifts.filter(s => s.day === dow) || [];
      const currentShift = todayShifts.find(s => cur >= s.start && cur < s.end);
      const next = todayShifts
        .filter(s => s.start > cur)
        .sort((x, y) => x.start.localeCompare(y.start))[0];
      return { user: u, online: u.online, currentShift, nextShift: next };
    });
  }, [users, state.schedules]);


  const heatColor = (count: number, max: number) => {
    if (count === 0 || max === 0) return 'hsl(var(--accent))';
    const intensity = Math.min(1, count / max);
    // primary blue with intensity
    return `hsl(var(--primary) / ${0.15 + intensity * 0.75})`;
  };

  return (
    <div className="max-w-6xl mx-auto animate-fade-in px-3 sm:px-0">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Control Panel</h1>
        <p className="text-sm text-muted-foreground mt-1">Operations analytics, performance and scheduling.</p>
      </div>

      {usersLoading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground mb-4">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading roster…
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <div className="relative mb-4">
          <TabsList className="h-auto min-h-10 overflow-x-auto w-full justify-start p-1 gap-1.5 scrollbar-none">
            <TabsTrigger value="overview" className="shrink-0">Overview</TabsTrigger>
            <TabsTrigger value="statuses" className="shrink-0">Status Analytics</TabsTrigger>
            <TabsTrigger value="agents" className="shrink-0">Agent Performance</TabsTrigger>
            <TabsTrigger value="timetable" className="shrink-0">Timetable</TabsTrigger>
          </TabsList>
          {/* Edge fade — signals more tabs are scrollable on narrow screens */}
          <div className="pointer-events-none absolute inset-y-0 right-0 w-8 rounded-r-md bg-gradient-to-l from-muted to-transparent sm:hidden" />
        </div>

        {/* OVERVIEW */}
        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <MetricCard label="Total Cases" value={metrics.total} />
            <MetricCard label="Done" value={metrics.done} accent="#22c55e" />
            <MetricCard label="Cancelled" value={metrics.cancelled} accent="#ef4444" />
            <MetricCard label="Active" value={metrics.active} accent="#3b82f6" />
            <MetricCard
              label="Unassigned"
              value={unassignedActive}
              accent={unassignedActive > 0 ? '#f59e0b' : undefined}
            />
          </div>

          {metrics.hasPrev && metrics.change !== null && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">vs. last month</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2">
                  {metrics.change > 0 ? <TrendingUp className="h-5 w-5 text-emerald-500" /> :
                    metrics.change < 0 ? <TrendingDown className="h-5 w-5 text-destructive" /> :
                    <Minus className="h-5 w-5 text-muted-foreground" />}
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

          {/* Who's Online */}
          {onlineAgents.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Who's online now</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {onlineAgents.map(({ user, online, currentShift, nextShift }) => {
                    const load = activeLoadByAgent.get(user.id) || 0;
                    return (
                      <div key={user.id} className="flex items-center gap-2 p-2 rounded-md border border-border bg-card">
                        <Circle className={cn('h-2.5 w-2.5 shrink-0', online ? 'fill-emerald-500 text-emerald-500' : 'fill-muted-foreground/30 text-muted-foreground/30')} />
                        <CompanyAvatar name={user.name} size="xs" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-medium truncate">{user.name}</span>
                            <span
                              className={cn(
                                'shrink-0 text-[11px] font-semibold px-1.5 py-0.5 rounded-full tabular-nums border',
                                load > 0
                                  ? 'border-primary/20 bg-primary/10 text-primary'
                                  : 'border-border bg-muted/40 text-muted-foreground',
                              )}
                              title={`${load} active incident${load === 1 ? '' : 's'}`}
                            >
                              {load} active
                            </span>
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {online && currentShift ? `Online · until ${currentShift.end}` :
                              nextShift ? `Offline · next ${nextShift.start}` : 'Offline'}
                            {user.lastSeenAt && (
                              <span className="ml-1.5 text-muted-foreground/60">· <RelativeTime date={user.lastSeenAt} /></span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Shift handovers */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <Pin className="h-4 w-4 text-primary" /> Shift handovers
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex gap-2">
                <Input
                  value={handoverText}
                  onChange={(e) => setHandoverText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      submitHandover();
                    }
                  }}
                  placeholder="Add a note for the next shift…"
                  className="h-8 text-xs"
                  aria-label="New shift handover note"
                />
                <Button
                  size="sm"
                  className="h-8 shrink-0 gap-1"
                  onClick={submitHandover}
                  disabled={!handoverText.trim()}
                >
                  <Send className="h-3.5 w-3.5" /> Add
                </Button>
              </div>

              {handoversLoading ? (
                <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading handovers…
                </div>
              ) : sortedHandovers.length === 0 ? (
                <p className="text-xs text-muted-foreground italic py-1">
                  No handovers yet — pin anything the next dispatcher must know.
                </p>
              ) : (
                <div className="divide-y divide-border rounded-md border border-border">
                  {sortedHandovers.map((note) => (
                    <div key={note.id} className="group flex items-start gap-2 px-2.5 py-2">
                      <button
                        onClick={() => toggleHandoverPin(note.id)}
                        className={cn(
                          'mt-0.5 shrink-0 transition-colors',
                          note.pinned
                            ? 'text-primary'
                            : 'text-muted-foreground/40 hover:text-foreground',
                        )}
                        title={note.pinned ? 'Unpin handover' : 'Pin handover'}
                        aria-label={note.pinned ? 'Unpin handover' : 'Pin handover'}
                      >
                        {note.pinned ? (
                          <Pin className="h-3.5 w-3.5 fill-primary/40" />
                        ) : (
                          <PinOff className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs leading-relaxed whitespace-pre-wrap break-words">{note.text}</p>
                        <p className="text-[11px] text-muted-foreground/60 mt-0.5">
                          {note.author} · <RelativeTime date={note.createdAt} />
                        </p>
                      </div>
                      <button
                        onClick={() => removeHandover(note.id)}
                        className="shrink-0 text-muted-foreground/40 hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                        title="Delete handover"
                        aria-label="Delete handover"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Period selector + Heatmap + Top agents */}
          {roster.length > 0 && (
            <>
              <div className="flex items-center justify-between gap-2 pt-2">
                <h2 className="text-sm font-semibold">Workload</h2>
                <Select value={String(heatmapDays)} onValueChange={(v) => setHeatmapDays(Number(v) as 7 | 30)}>
                  <SelectTrigger className="h-8 w-[140px] text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7">Last 7 days</SelectItem>
                    <SelectItem value="30">Last 30 days</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Heatmap */}
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">Agent workload heatmap</CardTitle></CardHeader>
                <CardContent>
                  {heatmap.globalMax === 0 ? (
                    <p className="text-xs text-muted-foreground italic">No case activity in this period.</p>
                  ) : (
                    <div className="overflow-x-auto -mx-1 px-1">
                      <table className="border-separate border-spacing-0.5">
                        <thead>
                          <tr>
                            <th className="text-[11px] font-medium text-muted-foreground text-left pr-2 sticky left-0 bg-background">Agent</th>
                            {heatmap.days.map(d => (
                              <th key={d.key} className="text-[11px] font-normal text-muted-foreground px-1 [writing-mode:vertical-rl] rotate-180 h-12 align-bottom">
                                {d.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {heatmap.rows.map(row => (
                            <tr key={row.agent.id}>
                              <td className="text-xs pr-2 py-0.5 sticky left-0 bg-background whitespace-nowrap">{row.agent.name}</td>
                              {row.cells.map(c => (
                                <td key={c.day} className="p-0">
                                  <div
                                    className="h-6 w-6 rounded text-[11px] flex items-center justify-center font-medium"
                                    style={{ backgroundColor: heatColor(c.count, heatmap.globalMax) }}
                                    title={`${c.count} case${c.count === 1 ? '' : 's'} on ${c.day}`}
                                  >
                                    {c.count > 0 ? c.count : ''}
                                  </div>
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Top 3 */}
              {topAgents.length > 0 && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium flex items-center gap-2">
                      <Trophy className="h-4 w-4 text-amber-500" /> Top busiest agents
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {topAgents.map((t, i) => (
                      <div key={t.agent.id} className="flex items-center gap-3">
                        <div className={cn(
                          'h-7 w-7 shrink-0 rounded-full flex items-center justify-center text-xs font-bold',
                          i === 0 ? 'bg-amber-500/20 text-amber-500' : i === 1 ? 'bg-slate-400/20 text-slate-300' : 'bg-orange-700/20 text-orange-500'
                        )}>{i + 1}</div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-sm font-medium truncate">{t.agent.name}</span>
                            <span className="text-xs text-muted-foreground">{t.total} cases · {t.donePct.toFixed(0)}% done</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-accent overflow-hidden">
                            <div className="h-full bg-primary rounded-full" style={{ width: `${(t.total / topAgents[0].total) * 100}%` }} />
                          </div>
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}
            </>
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
            <div className="surface-1 rounded-lg border border-border overflow-x-auto">
              <table className="w-full min-w-[500px]">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left text-[11px] font-medium text-muted-foreground px-4 py-2.5">Agent</th>
                    <th className="text-right text-[11px] font-medium text-muted-foreground px-4 py-2.5">Total</th>
                    <th className="text-right text-[11px] font-medium text-muted-foreground px-4 py-2.5">Done</th>
                    <th className="text-right text-[11px] font-medium text-muted-foreground px-4 py-2.5">Active</th>
                    <th className="text-right text-[11px] font-medium text-muted-foreground px-4 py-2.5">Efficiency</th>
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

        <TabsContent value="timetable"><Timetable agents={roster} /></TabsContent>
      </Tabs>
    </div>
  );
}

function MetricCard({ label, value, accent }: { label: string; value: number; accent?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-[11px] text-muted-foreground font-medium">{label}</div>
        <div className="text-2xl font-semibold mt-1" style={accent ? { color: accent } : undefined}>{value}</div>
      </CardContent>
    </Card>
  );
}
