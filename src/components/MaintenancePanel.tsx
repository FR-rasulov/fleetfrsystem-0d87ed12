import { useEffect, useState } from 'react';
import { Wrench, Droplet, Gauge, RotateCcw, Power, Calendar as CalendarIcon } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import type { Vehicle } from '@/types';
import { toast } from '@/hooks/use-toast';
import { Trash2 } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  useFleetExtras,
  PM_SERVICE_TYPES,
  pmItemRemaining,
  type PmItem,
} from '@/lib/fleetExtras';

interface Props {
  vehicle: Vehicle;
  onUpdate: (patch: Partial<Vehicle>) => void;
}

/** Color tier for "remaining miles" until next oil change. */
export function remainingTone(remaining: number): { label: string; cls: string; bar: string } {
  if (remaining <= 1000) return { label: 'Critical', cls: 'text-rose-500 border-rose-500/30 bg-rose-500/10', bar: 'bg-rose-500' };
  if (remaining <= 5000) return { label: 'Warning',  cls: 'text-amber-500 border-amber-500/30 bg-amber-500/10', bar: 'bg-amber-500' };
  return { label: 'Healthy', cls: 'text-emerald-500 border-emerald-500/30 bg-emerald-500/10', bar: 'bg-emerald-500' };
}

/** Compute next + remaining miles (returns null when not enough data). */
export function computeMaintenance(v: Vehicle) {
  const interval = Number(v.oilChangeInterval) || 0;
  const last = Number(v.lastOilChangeMileage);
  const current = Number(v.currentMileage);
  if (!interval) return null;
  // Without a last-change baseline or a current odometer reading there is no
  // honest "next due" — treating the missing baseline as 0 marked every new
  // truck as thousands of miles overdue.
  if (!Number.isFinite(last) || !Number.isFinite(current)) return null;
  const next = last + interval;
  const remaining = next - current;
  const pct = Math.max(0, Math.min(1, (current - last) / interval));
  return { next, remaining, pct };
}

export function MaintenancePanel({ vehicle, onUpdate }: Props) {
  const [oilType, setOilType] = useState(vehicle.oilType || '');
  const [currentMileage, setCurrentMileage] = useState(vehicle.currentMileage?.toString() || '');
  const [interval, setInterval] = useState(vehicle.oilChangeInterval?.toString() || '25000');
  const [lastMileage, setLastMileage] = useState(vehicle.lastOilChangeMileage?.toString() || '');

  // The panel can be reused for another unit while staying mounted; without
  // this reset it kept showing the previous truck's mileage and interval.
  useEffect(() => {
    setOilType(vehicle.oilType || '');
    setCurrentMileage(vehicle.currentMileage?.toString() || '');
    setInterval(vehicle.oilChangeInterval?.toString() || '25000');
    setLastMileage(vehicle.lastOilChangeMileage?.toString() || '');
  }, [
    vehicle.id,
    vehicle.oilType,
    vehicle.currentMileage,
    vehicle.oilChangeInterval,
    vehicle.lastOilChangeMileage,
  ]);

  const enabled = !!vehicle.maintenanceEnabled;
  const m = computeMaintenance(vehicle);
  const tone = m ? remainingTone(m.remaining) : null;

  const persist = (patch: Partial<Vehicle>) => onUpdate(patch);

  return (
    <div className="surface-1 rounded-lg border border-border">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-border">
        <div className="flex items-center gap-2">
          <Wrench className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold">Maintenance Tracking</h3>
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
          <Power className="h-3.5 w-3.5" />
          Enable
          <Switch checked={enabled} onCheckedChange={(c) => persist({ maintenanceEnabled: c })} />
        </label>
      </div>

      {!enabled ? (
        <div className="p-8 text-center">
          <p className="text-xs text-muted-foreground">Enable maintenance tracking to monitor oil change intervals for this vehicle.</p>
        </div>
      ) : (
        <div className="p-5 space-y-5">
          {/* Oil type — bold standout */}
          <div>
            <label className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium flex items-center gap-1.5">
              <Droplet className="h-3 w-3" /> Oil Type
            </label>
            <Input
              value={oilType}
              onChange={(e) => setOilType(e.target.value)}
              onBlur={() => { if (oilType !== (vehicle.oilType || '')) persist({ oilType: oilType || undefined }); }}
              placeholder="e.g. 15W-40 Diesel"
              className="mt-1 h-10 text-base font-semibold tracking-tight"
            />
          </div>

          {/* Mileage grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <NumField
              icon={<Gauge className="h-3 w-3" />}
              label="Current Mileage"
              value={currentMileage}
              onChange={setCurrentMileage}
              onBlur={() => persist({ currentMileage: Number(currentMileage) || undefined, currentMileageDate: new Date().toISOString() })}
            />
            <NumField
              icon={<RotateCcw className="h-3 w-3" />}
              label="Oil Change Interval"
              value={interval}
              onChange={setInterval}
              onBlur={() => persist({ oilChangeInterval: Number(interval) || undefined })}
              suffix="mi"
            />
            <NumField
              icon={<Droplet className="h-3 w-3" />}
              label="Last Oil Change"
              value={lastMileage}
              onChange={setLastMileage}
              onBlur={() => persist({ lastOilChangeMileage: Number(lastMileage) || undefined })}
              suffix="mi"
            />
          </div>

          {/* Date pickers */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <DateField
              label="Current Mileage Recorded"
              value={vehicle.currentMileageDate}
              onChange={(d) => persist({ currentMileageDate: d })}
            />
            <DateField
              label="Last Oil Change Date"
              value={vehicle.lastOilChangeDate}
              onChange={(d) => persist({ lastOilChangeDate: d })}
            />
          </div>

          {/* Computed: Next + Remaining */}
          {m && tone ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-lg border border-border bg-muted/30 p-4">
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Next Oil Change</div>
                <div className="text-2xl font-mono font-semibold mt-1 tabular-nums">{m.next.toLocaleString()} <span className="text-xs text-muted-foreground font-normal">mi</span></div>
              </div>
              <div className={`rounded-lg border p-4 ${tone.cls}`}>
                <div className="text-[10px] uppercase tracking-wider opacity-80 font-medium">Remaining</div>
                <div className="text-2xl font-mono font-semibold mt-1 tabular-nums">
                  {m.remaining.toLocaleString()} <span className="text-xs opacity-80 font-normal">mi</span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-background/60 overflow-hidden">
                  <div className={`h-full ${tone.bar} transition-all`} style={{ width: `${m.pct * 100}%` }} />
                </div>
                <div className="text-[10px] mt-1 opacity-80">{tone.label}</div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Enter the current mileage, interval and last-change mileage to see the next due reading.</p>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              const cm = Number(currentMileage) || vehicle.currentMileage || 0;
              if (!cm) {
                toast({
                  title: 'Current mileage required',
                  description: 'Enter the odometer reading first so the next oil change can be scheduled.',
                  variant: 'destructive',
                });
                return;
              }
              const now = new Date().toISOString();
              persist({
                lastOilChangeMileage: cm,
                lastOilChangeDate: now,
                // Keep the odometer in sync with the service reading.
                ...(vehicle.currentMileage === cm
                  ? {}
                  : { currentMileage: cm, currentMileageDate: now }),
              });
              setLastMileage(String(cm));
              setCurrentMileage(String(cm));
            }}
            className="w-full sm:w-auto"
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
            Mark Oil Changed (set to current mileage)
          </Button>

          <PmSchedule vehicle={vehicle} />
        </div>
      )}
    </div>
  );
}

/**
 * Scheduled non-oil service: brake checks, fluids and other PM items with
 * their own mileage and/or day intervals.
 */
function PmSchedule({ vehicle }: { vehicle: Vehicle }) {
  const { pmItems, setPmItems } = useFleetExtras();
  const items = pmItems[vehicle.id] || [];
  const [type, setType] = useState('Brakes');
  const [miles, setMiles] = useState('');
  const [days, setDays] = useState('');

  const add = () => {
    if (!miles && !days) return;
    const item: PmItem = {
      id: crypto.randomUUID(),
      type,
      intervalMiles: miles ? Number(miles) : undefined,
      intervalDays: days ? Number(days) : undefined,
      lastServiceMileage: vehicle.currentMileage,
      lastServiceDate: new Date().toISOString(),
    };
    setPmItems(vehicle.id, [...items, item]);
    setMiles('');
    setDays('');
  };

  const logService = (item: PmItem) => {
    setPmItems(
      vehicle.id,
      items.map((i) =>
        i.id === item.id
          ? {
              ...i,
              lastServiceMileage: vehicle.currentMileage ?? i.lastServiceMileage,
              lastServiceDate: new Date().toISOString(),
            }
          : i,
      ),
    );
  };

  const remove = (item: PmItem) => {
    setPmItems(vehicle.id, items.filter((i) => i.id !== item.id));
  };

  const itemTone = (item: PmItem) => {
    const rem = pmItemRemaining(item, vehicle.currentMileage);
    if (rem.miles !== null) {
      if (rem.miles < 0) return { cls: 'text-rose-500 border-rose-500/30 bg-rose-500/10', label: 'Overdue' };
      if (rem.miles <= 1000) return { cls: 'text-orange-500 border-orange-500/30 bg-orange-500/10', label: 'Critical' };
      if (rem.miles <= 5000) return { cls: 'text-amber-500 border-amber-500/30 bg-amber-500/10', label: 'Due Soon' };
    }
    if (rem.days !== null) {
      if (rem.days < 0) return { cls: 'text-rose-500 border-rose-500/30 bg-rose-500/10', label: 'Overdue' };
      if (rem.days <= 7) return { cls: 'text-orange-500 border-orange-500/30 bg-orange-500/10', label: 'Critical' };
      if (rem.days <= 30) return { cls: 'text-amber-500 border-amber-500/30 bg-amber-500/10', label: 'Due Soon' };
    }
    return { cls: 'text-emerald-500 border-emerald-500/30 bg-emerald-500/10', label: 'OK' };
  };

  return (
    <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
            Scheduled service
          </div>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Brake checks, fluids and other PM intervals.
          </p>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground italic">No scheduled service items yet.</p>
      ) : (
        <div className="divide-y divide-border rounded-md border border-border bg-background/40">
          {items.map((item) => {
            const rem = pmItemRemaining(item, vehicle.currentMileage);
            const tone = itemTone(item);
            return (
              <div key={item.id} className="flex items-center gap-2 px-2.5 py-2">
                <span className={`shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded border tabular-nums ${tone.cls}`}>
                  {tone.label}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium truncate">{item.type}</div>
                  <div className="text-[10px] text-muted-foreground tabular-nums">
                    {rem.miles !== null && <>{rem.miles.toLocaleString()} mi</>}
                    {rem.miles !== null && rem.days !== null && ' · '}
                    {rem.days !== null && <>{rem.days} d</>}
                    {rem.miles === null && rem.days === null && 'No interval set'}
                    {item.intervalMiles ? ` · every ${item.intervalMiles.toLocaleString()} mi` : ''}
                    {item.intervalDays ? ` · every ${item.intervalDays} d` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => logService(item)}
                  className="shrink-0 text-[10px] px-1.5 py-0.5 rounded border border-border text-muted-foreground hover:text-foreground hover:bg-accent"
                  title="Log service at current mileage"
                >
                  Log service
                </button>
                <button
                  type="button"
                  onClick={() => remove(item)}
                  className="shrink-0 text-muted-foreground/50 hover:text-destructive"
                  title="Remove item"
                  aria-label={`Remove ${item.type}`}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2">
        <Select value={type} onValueChange={setType}>
          <SelectTrigger className="h-8 text-xs sm:w-[150px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PM_SERVICE_TYPES.map((t) => (
              <SelectItem key={t} value={t}>{t}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          inputMode="numeric"
          value={miles}
          onChange={(e) => setMiles(e.target.value.replace(/[^\d]/g, ''))}
          placeholder="Every … mi"
          className="h-8 text-xs sm:w-[110px] font-mono"
        />
        <Input
          inputMode="numeric"
          value={days}
          onChange={(e) => setDays(e.target.value.replace(/[^\d]/g, ''))}
          placeholder="Every … days"
          className="h-8 text-xs sm:w-[110px] font-mono"
        />
        <Button type="button" size="sm" className="h-8" onClick={add} disabled={!miles && !days}>
          Add schedule
        </Button>
      </div>
    </div>
  );
}

function DateField({ label, value, onChange }: { label: string; value?: string; onChange: (iso: string | undefined) => void }) {
  const date = value ? new Date(value) : undefined;
  return (
    <div>
      <label className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium flex items-center gap-1.5">
        <CalendarIcon className="h-3 w-3" /> {label}
      </label>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className={cn(
              'mt-1 h-9 w-full justify-start text-left font-normal text-sm',
              !date && 'text-muted-foreground'
            )}
          >
            <CalendarIcon className="h-3.5 w-3.5 mr-2 opacity-60" />
            {date ? format(date, 'PPP') : <span>Pick a date</span>}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={date}
            onSelect={(d) => onChange(d ? d.toISOString() : undefined)}
            initialFocus
            className={cn('p-3 pointer-events-auto')}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

function NumField({
  label, value, onChange, onBlur, suffix, icon,
}: {
  label: string; value: string; onChange: (v: string) => void; onBlur: () => void; suffix?: string; icon?: React.ReactNode;
}) {
  return (
    <div>
      <label className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium flex items-center gap-1.5">
        {icon} {label}
      </label>
      <div className="relative mt-1">
        <Input
          inputMode="numeric"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ''))}
          onBlur={onBlur}
          className="h-9 font-mono tabular-nums pr-8"
        />
        {suffix && <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">{suffix}</span>}
      </div>
    </div>
  );
}
