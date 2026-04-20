import { useMemo, useState } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Calendar as CalendarIcon, BarChart3, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { format, subMonths, startOfMonth, endOfMonth, isWithinInterval, differenceInDays } from 'date-fns';
import { cn } from '@/lib/utils';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis, ResponsiveContainer } from 'recharts';
import { PullToRefresh } from '@/components/PullToRefresh';

type RangeKey = 'this-month' | 'last-month' | 'last-3-months' | 'custom';
type Scope = 'combined' | 'trucks' | 'trailers';

interface DateRange { from: Date; to: Date; }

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

/** True if range covers exactly one full calendar month (boundary days inclusive). */
function isFullMonth(r: DateRange): boolean {
  const s = startOfMonth(r.from);
  const e = endOfMonth(r.from);
  return r.from.getTime() === s.getTime() && r.to.getTime() === e.getTime();
}

export default function Reports() {
  const { state } = useFleet();
  const [rangeKey, setRangeKey] = useState<RangeKey>('this-month');
  const [scope, setScope] = useState<Scope>('combined');
  const [custom, setCustom] = useState<DateRange>({ from: startOfMonth(new Date()), to: endOfMonth(new Date()) });

  const range = useMemo(() => computeRange(rangeKey, custom), [rangeKey, custom]);

  // Filter cases by completion date in range
  const completedInRange = useMemo(() => {
    const finalIds = new Set(state.statuses.filter(s => s.isFinal).map(s => s.id));
    return state.cases.filter(c => {
      if (!finalIds.has(c.statusId)) return false;
      const d = c.doneDate ? new Date(c.doneDate) : new Date(c.createdAt);
      return isWithinInterval(d, { start: range.from, end: range.to });
    });
  }, [state.cases, state.statuses, range]);

  // Vehicle scope filter
  const scopedCases = useMemo(() => {
    if (scope === 'combined') return completedInRange;
    return completedInRange.filter(c => {
      const v = state.vehicles.find(x => x.id === c.vehicleId);
      if (!v) return false;
      if (scope === 'trucks') return v.type === 'Truck' || v.type === 'Truck&Trailer';
      return v.type === 'Trailer';
    });
  }, [completedInRange, state.vehicles, scope]);

  // Cost = sum of payments per case
  const paymentsByCase = useMemo(() => {
    const m: Record<string, number> = {};
    state.payments.forEach(p => { m[p.caseId] = (m[p.caseId] || 0) + p.amount; });
    return m;
  }, [state.payments]);

  const costByCategory = useMemo(() => {
    const m: Record<string, number> = {};
    scopedCases.forEach(c => {
      const cost = paymentsByCase[c.id] || 0;
      const cat = c.category || 'Uncategorized';
      m[cat] = (m[cat] || 0) + cost;
    });
    return Object.entries(m)
      .map(([category, cost]) => ({ category, cost }))
      .sort((a, b) => b.cost - a.cost);
  }, [scopedCases, paymentsByCase]);

  const totalSpend = costByCategory.reduce((n, x) => n + x.cost, 0);

  const issueCounts = useMemo(() => {
    const m: Record<string, number> = {};
    scopedCases.forEach(c => { const k = c.category || 'Uncategorized'; m[k] = (m[k] || 0) + 1; });
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [scopedCases]);

  const mostCommonIssue = issueCounts[0];
  const highestCostCategory = costByCategory[0];

  // Comparison vs previous month — only when full month is selected
  const showComparison = isFullMonth(range);
  const prevSpend = useMemo(() => {
    if (!showComparison) return null;
    const prev = subMonths(range.from, 1);
    const prevRange = { from: startOfMonth(prev), to: endOfMonth(prev) };
    const finalIds = new Set(state.statuses.filter(s => s.isFinal).map(s => s.id));
    const prevCases = state.cases.filter(c => {
      if (!finalIds.has(c.statusId)) return false;
      const d = c.doneDate ? new Date(c.doneDate) : new Date(c.createdAt);
      return isWithinInterval(d, { start: prevRange.from, end: prevRange.to });
    }).filter(c => {
      if (scope === 'combined') return true;
      const v = state.vehicles.find(x => x.id === c.vehicleId);
      if (!v) return false;
      if (scope === 'trucks') return v.type === 'Truck' || v.type === 'Truck&Trailer';
      return v.type === 'Trailer';
    });
    return prevCases.reduce((n, c) => n + (paymentsByCase[c.id] || 0), 0);
  }, [showComparison, range, state, paymentsByCase, scope]);

  const diff = prevSpend !== null ? totalSpend - prevSpend : null;
  const pct = prevSpend !== null && prevSpend > 0 ? (diff! / prevSpend) * 100 : null;

  const chartConfig = { cost: { label: 'Total Cost', color: 'hsl(var(--primary))' } };

  const onRefresh = async () => { await new Promise(r => setTimeout(r, 250)); };

  return (
    <PullToRefresh onRefresh={onRefresh}>
    <div className="max-w-6xl mx-auto animate-fade-in">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
        <p className="text-sm text-muted-foreground mt-1">Total cost by category — completed cases only</p>
      </div>

      {/* Controls */}
      <div className="surface-1 rounded-lg border border-border p-4 mb-6 flex flex-wrap items-center gap-3">
        <div className="flex gap-1.5">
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
                'text-xs px-3 py-1.5 rounded-md border transition-colors',
                rangeKey === k
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'border-border text-muted-foreground hover:text-foreground hover:bg-accent/50'
              )}
            >{label}</button>
          ))}
        </div>

        {rangeKey === 'custom' && (
          <div className="flex gap-2 items-center">
            <DateBtn date={custom.from} onChange={(d) => setCustom({ ...custom, from: d })} />
            <span className="text-xs text-muted-foreground">to</span>
            <DateBtn date={custom.to} onChange={(d) => setCustom({ ...custom, to: d })} />
          </div>
        )}

        <div className="ml-auto text-xs text-muted-foreground tabular-nums">
          {format(range.from, 'MMM d, yyyy')} — {format(range.to, 'MMM d, yyyy')}
          <span className="ml-2 text-muted-foreground/60">({differenceInDays(range.to, range.from) + 1}d)</span>
        </div>
      </div>

      {/* Scope tabs + Chart */}
      <Tabs value={scope} onValueChange={(v) => setScope(v as Scope)} className="mb-6">
        <TabsList>
          <TabsTrigger value="combined">Combined</TabsTrigger>
          <TabsTrigger value="trucks">Trucks only</TabsTrigger>
          <TabsTrigger value="trailers">Trailers only</TabsTrigger>
        </TabsList>

        {(['combined', 'trucks', 'trailers'] as Scope[]).map(s => (
          <TabsContent key={s} value={s} className="mt-4">
            <div className="surface-1 rounded-lg border border-border">
              <div className="px-5 py-3.5 border-b border-border flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-muted-foreground" />
                <h2 className="text-sm font-semibold">Total Cost by Category</h2>
              </div>
              {costByCategory.length === 0 ? (
                <div className="p-12 text-center text-sm text-muted-foreground">
                  No completed cases with cost data in this range.
                </div>
              ) : (
                <div className="p-4">
                  <ChartContainer config={chartConfig} className="h-[320px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={costByCategory} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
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
      <div className="surface-1 rounded-lg border border-border p-5">
        <h2 className="text-sm font-semibold mb-4">Insights</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
          <Stat label="Total spend" value={`$${totalSpend.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} />
          <Stat label="Most common issue" value={mostCommonIssue ? `${mostCommonIssue[0]} (${mostCommonIssue[1]})` : '—'} />
          <Stat label="Highest cost category" value={highestCostCategory ? `${highestCostCategory.category} ($${highestCostCategory.cost.toLocaleString()})` : '—'} />
        </div>

        {showComparison && prevSpend !== null && (
          <ComparisonLine totalSpend={totalSpend} prevSpend={prevSpend} diff={diff!} pct={pct} />
        )}
        {!showComparison && (
          <p className="text-xs text-muted-foreground italic">
            Comparison is only shown when a full calendar month is selected.
          </p>
        )}
      </div>
    </div>
    </PullToRefresh>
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

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">{label}</div>
      <div className="text-base font-semibold tabular-nums">{value}</div>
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
  const absTxt = `$${Math.abs(diff).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  let sentence: string;
  if (isFlat) {
    sentence = `Total spend matched the previous month exactly at $${totalSpend.toLocaleString()}.`;
  } else if (prevSpend === 0) {
    sentence = `Total spend ${verb} from $0 the previous month to $${totalSpend.toLocaleString()} (${absTxt} added).`;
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
