import { useState } from 'react';
import { Wrench, Droplet, Gauge, RotateCcw, Power, Calendar as CalendarIcon } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import type { Vehicle } from '@/types';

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
  const last = Number(v.lastOilChangeMileage) || 0;
  const current = Number(v.currentMileage) || 0;
  if (!interval) return null;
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
            <p className="text-xs text-muted-foreground">Enter interval and last-change mileage to see next due.</p>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              const cm = Number(currentMileage) || vehicle.currentMileage || 0;
              persist({ lastOilChangeMileage: cm, lastOilChangeDate: new Date().toISOString() });
              setLastMileage(String(cm));
            }}
            className="w-full sm:w-auto"
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
            Mark Oil Changed (set to current mileage)
          </Button>
        </div>
      )}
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
            }}
            className="w-full sm:w-auto"
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
            Mark Oil Changed (set to current mileage)
          </Button>
        </div>
      )}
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
