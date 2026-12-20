import { useMemo, useState } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Calendar as CalendarIcon, BarChart3, TrendingUp, TrendingDown, Minus, Building2, Truck, Container, PiggyBank } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { format, subMonths, startOfMonth, endOfMonth, isWithinInterval, differenceInDays } from 'date-fns';
import { cn } from '@/lib/utils';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis, ResponsiveContainer } from 'recharts';
import { PullToRefresh } from '@/components/PullToRefresh';

type RangeKey = 'this-month' | 'last-month' | 'last-3-months' | 'custom';
type Scope = 'combined' | 'trucks' | 'trailers';

interface DateRange { from: Date; to: Date; }

function aggregateCategory(
  cases: ReadonlyArray<{ id: string; category?: string }>,
  paymentsByCase: Record<string, number>,
) {
  const map: Record<string, { count: number; cost: number }> = {};
  cases.forEach(c => {
    const cat = c.category || 'Uncategorized';
    if (!map[cat]) map[cat] = { count: 0, cost: 0 };
    map[cat].count += 1;
    map[cat].cost += paymentsByCase[c.id] || 0;
  });
  return Object.entries(map)
    .map(([category, v]) => ({ category, ...v }))
    .sort((a, b) => b.count - a.count);
}

function computeRange(key: RangeKey, custom: DateRange): DateRange {
  const now = new Date();
  if (key === 'this-month') return { from: startOfMonth(now), to: endOfMonth(now) };
  if (key === 'last-month') {
    const m = subMonths(now, 1);
    return { from: startOfMonth(m), to: endOfMonth(m) };
  }
  if (key === 'last-3-months') return { from: startOfMonth(subMonths(now, 2)), to: endOfMonth(now) };
  return custom;
}

function isFullMonth(r: DateRange): boolean {
  const s = startOfMonth(r.from);
  const e = endOfMonth(r.from);
  return r.from.getTime() === s.getTime() && r.to.getTime() === e.getTime();
}

const fmtMoney = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function Reports() {
  const { state } = useFleet();
  const [rangeKey, setRangeKey] = useState<RangeKey>('this-month');
  const [scope, setScope] = useState<Scope>('combined');
  const [companyId, setCompanyId] = useState<string>('all');
  const [custom, setCustom] = useState<DateRange>({ from: startOfMonth(new Date()), to: endOfMonth(new Date()) });

  const range = useMemo(() => computeRange(rangeKey, custom), [rangeKey, custom]);

  // Completed cases in range, scoped by company
  const completedInRange = useMemo(() => {
    const finalIds = new Set(state.statuses.filter(s => s.isFinal).map(s => s.id));
    return state.cases.filter(c => {
      if (!finalIds.has(c.statusId)) return false;
      if (companyId !== 'all' && c.companyId !== companyId) return false;
      const d = c.doneDate ? new Date(c.doneDate) : new Date(c.createdAt);
      return isWithinInterval(d, { start: range.from, end: range.to });
    });
  }, [state.cases, state.statuses, range, companyId]);

  // Scope helpers — keyed by vehicle id so every derived list recomputes when
  // vehicles load/change instead of holding a stale scope mid-render.
  const vehicleTypeById = useMemo(
    () => new Map(state.vehicles.map(v => [v.id, v.type])),
    [state.vehicles],
  );
  const scopedCases = useMemo(() => {
    if (scope === 'combined') return completedInRange;
    return completedInRange.filter(c => {
      const t = c.vehicleId ? vehicleTypeById.get(c.vehicleId) : undefined;
      return scope === 'trucks' ? t === 'Truck' || t === 'Truck&Trailer' : t === 'Trailer';
    });
  }, [completedInRange, scope, vehicleTypeById]);

  const truckCases = useMemo(
    () => completedInRange.filter(c => {
      const t = c.vehicleId ? vehicleTypeById.get(c.vehicleId) : undefined;
      return t === 'Truck' || t === 'Truck&Trailer';
    }),
    [completedInRange, vehicleTypeById],
  );
  const trailerCases = useMemo(
    () => completedInRange.filter(c =>
      (c.vehicleId ? vehicleTypeById.get(c.vehicleId) : undefined) === 'Trailer',
    ),
    [completedInRange, vehicleTypeById],
  );

  // Payments: use paidAmount (operational actuals) when available, fallback to amount
  const paymentsByCase = useMemo(() => {
    const m: Record<string, number> = {};
    state.payments.forEach(p => { m[p.caseId] = (m[p.caseId] || 0) + (p.paidAmount ?? p.amount); });
    return m;
  }, [state.payments]);

  // Savings per case
  const savingsByCase = useMemo(() => {
    const m: Record<string, number> = {};
    state.payments.forEach(p => {
      if (p.savingsAmount && p.savingsAmount > 0) {
        m[p.caseId] = (m[p.caseId] || 0) + p.savingsAmount;
      }
    });
    return m;
  }, [state.payments]);

  // Category aggregation (count + cost) — payment totals are an explicit input so
  // rapid range switches can never render costs against the previous range.
  const catCombined = useMemo(
    () => aggregateCategory(completedInRange, paymentsByCase),
    [completedInRange, paymentsByCase],
  );
  const catTrucks = useMemo(
    () => aggregateCategory(truckCases, paymentsByCase),
    [truckCases, paymentsByCase],
  );
  const catTrailers = useMemo(
    () => aggregateCategory(trailerCases, paymentsByCase),
    [trailerCases, paymentsByCase],
  );

  const activeCatList = scope === 'trucks' ? catTrucks : scope === 'trailers' ? catTrailers : catCombined;
  const costByCategoryChart = useMemo(
    () => [...activeCatList].sort((a, b) => b.cost - a.cost).map(x => ({ category: x.category, cost: x.cost })),
    [activeCatList]
  );

  const totalSpend = activeCatList.reduce((n, x) => n + x.cost, 0);
  const totalCases = scopedCases.length;
  const trucksCount = truckCases.length;
  const trailersCount = trailerCases.length;

  // Total savings across all completed cases in range
  const totalSavings = useMemo(() =>
    scopedCases.reduce((sum, c) => sum + (savingsByCase[c.id] || 0), 0),
  [scopedCases, savingsByCase]);

  const mostCommonIssue = activeCatList[0];
  const highestCostCategory = [...activeCatList].sort((a, b) => b.cost - a.cost)[0];

  // Cost per unit (vehicle)
  const costPerUnit = useMemo(() => {
    const map: Record<string, { vehicleId: string; cost: number; count: number }> = {};
    scopedCases.forEach(c => {
      if (!map[c.vehicleId]) map[c.vehicleId] = { vehicleId: c.vehicleId, cost: 0, count: 0 };
      map[c.vehicleId].cost += paymentsByCase[c.id] || 0;
      map[c.vehicleId].count += 1;
    });
    return Object.values(map)
      .map(x => {
        const v = state.vehicles.find(vh => vh.id === x.vehicleId);
        return { ...x, vehicle: v };
      })
      .filter(x => x.vehicle)
      .sort((a, b) => b.cost - a.cost);
  }, [scopedCases, paymentsByCase, state.vehicles]);

  // Comparison vs previous month — only when full month is selected AND prev exists
  const showComparison = isFullMonth(range);
  const prevSpend = useMemo(() => {
    if (!showComparison) return null;
    const prev = subMonths(range.from, 1);
    const prevRange = { from: startOfMonth(prev), to: endOfMonth(prev) };
    const finalIds = new Set(state.statuses.filter(s => s.isFinal).map(s => s.id));
    const prevCases = state.cases.filter(c => {
      if (!finalIds.has(c.statusId)) return false;
      if (companyId !== 'all' && c.companyId !== companyId) return false;
      const d = c.doneDate ? new Date(c.doneDate) : new Date(c.createdAt);
      return isWithinInterval(d, { start: prevRange.from, end: prevRange.to });
    }).filter(c => {
      if (scope === 'combined') return true;
      const v = state.vehicles.find(x => x.id === c.vehicleId);
      if (!v) return false;
      if (scope === 'trucks') return v.type === 'Truck' || v.type === 'Truck&Trailer';
      return v.type === 'Trailer';
    });
    if (prevCases.length === 0) return null;
    return prevCases.reduce((n, c) => n + (paymentsByCase[c.id] || 0), 0);
  }, [showComparison, range, state, paymentsByCase, scope, companyId]);

  const diff = prevSpend !== null ? totalSpend - prevSpend : null;
  const pct = prevSpend !== null && prevSpend > 0 ? (diff! / prevSpend) * 100 : null;

  const chartConfig = { cost: { label: 'Total Cost', color: 'hsl(var(--primary))' } };

  const onRefresh = async () => { await new Promise(r => setTimeout(r, 250)); };

  return (
    <PullToRefresh onRefresh={onRefresh}>
    <div className="max-w-6xl mx-auto animate-fade-in px-3 sm:px-0">
      <div className="mb-6 flex flex-col sm:flex-row flex-wrap items-start sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Reports</h1>
          <p className="text-sm text-muted-foreground mt-1">Operational analytics — completed cases only</p>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto sm:shrink-0">
          <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
          <Select value={companyId} onValueChange={setCompanyId}>
            <SelectTrigger className="h-9 flex-1 sm:w-[220px] text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All companies</SelectItem>
              {state.companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Date range controls */}
      <div className="surface-1 rounded-lg border border-border p-4 mb-6 flex flex-col sm:flex-row flex-wrap items-start sm:items-center gap-3">
        <div className="flex gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0 scrollbar-none">
          {([
            ['this-month', 'This month'],
            ['last-month', 'Last month'],
            ['last-3-months', 'Last 3 months'],
            ['custom', 'Custom'],
          ] as [RangeKey, string][]).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setRangeKey(k)}
              className={cn(
                'text-xs px-3 py-1.5 rounded-md border transition-colors shrink-0',
                rangeKey === k
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'border-border text-muted-foreground hover:text-foreground hover:bg-accent/50'
              )}
            >{label}</button>
          ))}
        </div>

        {rangeKey === 'custom' && (
          <div className="flex gap-2 items-center w-full sm:w-auto">
            <DateBtn date={custom.from} onChange={(d) => setCustom({ ...custom, from: d })} />
            <span className="text-xs text-muted-foreground">to</span>
            <DateBtn date={custom.to} onChange={(d) => setCustom({ ...custom, to: d })} />
          </div>
        )}

        <div className="sm:ml-auto text-xs text-muted-foreground tabular-nums whitespace-nowrap">
          {format(range.from, 'MMM d, yyyy')} — {format(range.to, 'MMM d, yyyy')}
          <span className="ml-2 text-muted-foreground/60">({differenceInDays(range.to, range.from) + 1}d)</span>
        </div>
      </div>

      {/* Summary tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
        <SummaryTile label="Total cases" value={totalCases.toString()} />
        <SummaryTile label="Truck cases" value={trucksCount.toString()} icon={<Truck className="h-3.5 w-3.5" />} />
        <SummaryTile label="Trailer cases" value={trailersCount.toString()} icon={<Container className="h-3.5 w-3.5" />} />
        <SummaryTile label="Total spend" value={fmtMoney(totalSpend)} highlight />
        <SummaryTile label="Total savings" value={fmtMoney(totalSavings)} icon={<PiggyBank className="h-3.5 w-3.5" />} savings />
      </div>

      {/* Scope tabs */}
      <Tabs value={scope} onValueChange={(v) => setScope(v as Scope)} className="mb-6">
        <TabsList className="h-auto min-h-10 grid grid-cols-3 w-full p-1 gap-1 sm:inline-flex sm:w-auto">
          <TabsTrigger value="combined" className="min-h-[40px] text-xs sm:text-sm sm:min-h-0">Combined</TabsTrigger>
          <TabsTrigger value="trucks" className="min-h-[40px] text-xs sm:text-sm sm:min-h-0">Trucks only</TabsTrigger>
          <TabsTrigger value="trailers" className="min-h-[40px] text-xs sm:text-sm sm:min-h-0">Trailers only</TabsTrigger>
        </TabsList>

        {(['combined', 'trucks', 'trailers'] as Scope[]).map(s => (
          <TabsContent key={s} value={s} className="mt-4 space-y-6">
            {/* Category Ranking */}
            <div className="surface-1 rounded-lg border border-border overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-border">
                <h2 className="text-sm font-semibold">Category Ranking</h2>
                <p className="text-[11px] text-muted-foreground mt-0.5">Sorted by case count — descending</p>
              </div>
              {activeCatList.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">No completed cases in this range.</div>
              ) : (
                <div className="divide-y divide-border">
                  {activeCatList.map((row, i) => (
                    <div key={row.category} className="px-4 sm:px-5 py-2.5 flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                        <span className="text-[11px] font-mono text-muted-foreground/60 w-5 tabular-nums shrink-0">{i + 1}.</span>
                        <span className="font-medium truncate">{row.category}</span>
                      </div>
                      <div className="flex items-center gap-3 sm:gap-6 text-xs tabular-nums shrink-0">
                        <span className="text-muted-foreground hidden sm:inline">{row.count} {row.count === 1 ? 'case' : 'cases'}</span>
                        <span className="text-muted-foreground sm:hidden">{row.count}</span>
                        <span className="font-mono font-semibold text-foreground sm:w-24 text-right">{fmtMoney(row.cost)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Cost per Unit */}
            <div className="surface-1 rounded-lg border border-border overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-border">
                <h2 className="text-sm font-semibold">Cost per Unit</h2>
                <p className="text-[11px] text-muted-foreground mt-0.5">Aggregated spend per truck / trailer</p>
              </div>
              {costPerUnit.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">No unit-level cost data.</div>
              ) : (
                <div className="divide-y divide-border max-h-[320px] overflow-y-auto">
                  {costPerUnit.map(row => {
                    const v = row.vehicle!;
                    const Icon = v.type === 'Trailer' ? Container : Truck;
                    return (
                      <div key={row.vehicleId} className="px-4 sm:px-5 py-2.5 flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                          <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          <span className="text-[11px] text-muted-foreground hidden sm:inline">{v.type}</span>
                          <span className="font-mono font-semibold">Unit {v.unitNumber}</span>
                          {v.assignedDriver && <span className="text-xs text-muted-foreground truncate hidden md:inline">— {v.assignedDriver}</span>}
                        </div>
                        <div className="flex items-center gap-3 sm:gap-6 text-xs tabular-nums shrink-0">
                          <span className="text-muted-foreground hidden sm:inline">{row.count} {row.count === 1 ? 'case' : 'cases'}</span>
                          <span className="text-muted-foreground sm:hidden">{row.count}</span>
                          <span className="font-mono font-semibold text-foreground sm:w-24 text-right">{fmtMoney(row.cost)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Chart */}
            <div className="surface-1 rounded-lg border border-border">
              <div className="px-5 py-3.5 border-b border-border flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-muted-foreground" />
                <h2 className="text-sm font-semibold">Total Cost by Category</h2>
              </div>
              {costByCategoryChart.length === 0 ? (
                <div className="p-12 text-center text-sm text-muted-foreground">No cost data in this range.</div>
              ) : (
                <div className="p-4">
                  <ChartContainer config={chartConfig} className="h-[200px] sm:h-[280px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={costByCategoryChart} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                        <XAxis dataKey="category" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                        <YAxis tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v) => `$${v.toLocaleString()}`} />
                        <ChartTooltip content={<ChartTooltipContent />} />
                        <Bar dataKey="cost" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartContainer>
                </div>
              )}
            </div>
          </TabsContent>
        ))}
      </Tabs>

      {/* Insights */}
      <div className="surface-1 rounded-lg border border-border p-4 sm:p-5">
        <h2 className="text-sm font-semibold mb-4">Insights</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-4">
          <Stat label="Most common issue" value={mostCommonIssue ? `${mostCommonIssue.category} (${mostCommonIssue.count})` : '—'} />
          <Stat label="Highest cost category" value={highestCostCategory ? `${highestCostCategory.category} (${fmtMoney(highestCostCategory.cost)})` : '—'} />
          <Stat label="Total spend" value={fmtMoney(totalSpend)} />
          <Stat label="Total savings" value={fmtMoney(totalSavings)} savingsStat />
          <Stat label="Avg savings per case" value={totalCases > 0 ? fmtMoney(totalSavings / totalCases) : '$0.00'} />
        </div>

        {showComparison && prevSpend !== null && (
          <ComparisonLine totalSpend={totalSpend} prevSpend={prevSpend} diff={diff!} pct={pct} />
        )}
      </div>
    </div>
    </PullToRefresh>
  );
}

function SummaryTile({ label, value, icon, highlight, savings }: { label: string; value: string; icon?: React.ReactNode; highlight?: boolean; savings?: boolean }) {
  return (
    <div className={cn('rounded-lg border p-4', savings ? 'border-emerald-500/30 bg-emerald-500/5' : highlight ? 'border-primary/30 bg-primary/5' : 'border-border surface-1')}>
      <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">{icon}{label}</div>
      <div className={cn('text-xl font-semibold tabular-nums mt-1', savings && 'text-emerald-500')}>{value}</div>
    </div>
  );
}

function DateBtn({ date, onChange }: { date: Date; onChange: (d: Date) => void }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="text-xs h-8">
          <CalendarIcon className="h-3 w-3 mr-1.5" />
          {format(date, 'MMM d, yyyy')}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar mode="single" selected={date} onSelect={(d) => d && onChange(d)} initialFocus className={cn('p-3 pointer-events-auto')} />
      </PopoverContent>
    </Popover>
  );
}

function Stat({ label, value, savingsStat }: { label: string; value: string; savingsStat?: boolean }) {
  return (
    <div>
      <div className="text-[11px] text-muted-foreground mb-1">{label}</div>
      <div className={cn('text-base font-semibold tabular-nums', savingsStat && 'text-emerald-500')}>{value}</div>
    </div>
  );
}

function ComparisonLine({ totalSpend, prevSpend, diff, pct }: { totalSpend: number; prevSpend: number; diff: number; pct: number | null }) {
  const isUp = diff > 0;
  const isFlat = diff === 0;
  const Icon = isFlat ? Minus : isUp ? TrendingUp : TrendingDown;
  const tone = isFlat ? 'text-muted-foreground' : isUp ? 'text-amber-500' : 'text-emerald-500';
  const verb = isFlat ? 'matched' : isUp ? 'increased' : 'decreased';
  const pctTxt = pct === null ? '' : `${Math.abs(pct).toFixed(1)}%`;
  const absTxt = fmtMoney(Math.abs(diff));

  let sentence: string;
  if (isFlat) {
    sentence = `Total spend matched the previous month exactly at ${fmtMoney(totalSpend)}.`;
  } else if (prevSpend === 0) {
    sentence = `Total spend ${verb} from $0 the previous month to ${fmtMoney(totalSpend)} (${absTxt} added).`;
  } else {
    sentence = `Total spend ${verb} by ${pctTxt}, representing ${isUp ? 'an additional' : 'a reduction of'} ${absTxt} compared to the previous month.`;
  }

  return (
    <div className={cn('flex items-start gap-2 text-sm', tone)}>
      <Icon className="h-4 w-4 mt-0.5 shrink-0" />
      <p>{sentence}</p>
    </div>
  );
}
