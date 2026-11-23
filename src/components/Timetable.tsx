import { useState, useMemo } from 'react';
import { useFleet } from '@/store/FleetContext';
import type { WeekDay, Shift } from '@/types';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Trash2, ChevronUp, ChevronDown } from 'lucide-react';
import { activationFocus, activationProps, cn } from '@/lib/utils';
import { CompanyAvatar } from '@/components/profile/CompanyAvatar';

const DAYS: { key: WeekDay; label: string; full: string; idx: number }[] = [
  { key: 'mon', label: 'Mon', full: 'Monday', idx: 0 },
  { key: 'tue', label: 'Tue', full: 'Tuesday', idx: 1 },
  { key: 'wed', label: 'Wed', full: 'Wednesday', idx: 2 },
  { key: 'thu', label: 'Thu', full: 'Thursday', idx: 3 },
  { key: 'fri', label: 'Fri', full: 'Friday', idx: 4 },
  { key: 'sat', label: 'Sat', full: 'Saturday', idx: 5 },
  { key: 'sun', label: 'Sun', full: 'Sunday', idx: 6 },
];

/** One accent for every shift — the times carry the meaning, not the colour. */
const SHIFT_TONE = 'border border-primary/20 bg-primary/10 text-primary';

/** Company shifts are stored as wall-clock times in the operating timezone. */
const BASE_TZ = 'America/New_York';
/** Second grid converts the same shifts into the viewer's own timezone. */
const VIEWER_TZ = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
})();

/** Compute timezone offset (minutes east of UTC) for a tz on a given UTC instant. DST-aware. */
function tzOffsetMinutes(tz: string, date: Date): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
  const parts = dtf.formatToParts(date).reduce<Record<string, string>>((acc, p) => {
    if (p.type !== 'literal') acc[p.type] = p.value;
    return acc;
  }, {});
  const asUTC = Date.UTC(
    +parts.year, +parts.month - 1, +parts.day,
    +parts.hour === 24 ? 0 : +parts.hour, +parts.minute, +parts.second,
  );
  return Math.round((asUTC - date.getTime()) / 60000);
}

/** Convert a shift in BASE_TZ on a given week-day to TARGET_TZ shifts (handles day rollover). */
function convertShift(shift: Shift): Array<{ day: WeekDay; start: string; end: string }> {
  // Anchor the week on the most recent Monday in UTC; offsets are recomputed per instant.
  const base = new Date();
  const day = base.getUTCDay() || 7; // 1..7 with Mon=1
  base.setUTCDate(base.getUTCDate() - (day - 1));
  base.setUTCHours(0, 0, 0, 0);

  const dayIdx = DAYS.find(d => d.key === shift.day)!.idx;
  const [sh, sm] = shift.start.split(':').map(Number);
  const [eh, em] = shift.end.split(':').map(Number);

  const buildInstant = (h: number, m: number) => {
    // Treat h:m as local time in BASE_TZ on (monday + dayIdx).
    const naiveUTC = Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + dayIdx, h, m);
    const tmp = new Date(naiveUTC);
    const off = tzOffsetMinutes(BASE_TZ, tmp);
    return new Date(naiveUTC - off * 60000);
  };

  const startInstant = buildInstant(sh, sm);
  const endInstant = buildInstant(eh, em);

  const fmt = (instant: Date) => {
    const off = tzOffsetMinutes(VIEWER_TZ, instant);
    const local = new Date(instant.getTime() + off * 60000);
    return {
      day: local.getUTCDay(), // 0=Sun..6=Sat
      hh: local.getUTCHours(),
      mm: local.getUTCMinutes(),
    };
  };

  const s = fmt(startInstant);
  const e = fmt(endInstant);

  const dayKey = (jsDay: number): WeekDay => {
    const map: WeekDay[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    return map[jsDay];
  };

  const pad = (n: number) => String(n).padStart(2, '0');
  const startStr = `${pad(s.hh)}:${pad(s.mm)}`;
  const endStr = `${pad(e.hh)}:${pad(e.mm)}`;

  if (s.day === e.day) {
    return [{ day: dayKey(s.day), start: startStr, end: endStr }];
  }
  // Day rollover: split into two segments
  return [
    { day: dayKey(s.day), start: startStr, end: '23:59' },
    { day: dayKey(e.day), start: '00:00', end: endStr },
  ];
}

export function Timetable({ agents: agentsProp }: { agents?: { id: string; name: string }[] } = {}) {
  const { state, addShift, updateShift, deleteShift } = useFleet();
  const [modal, setModal] = useState<{ agentId: string; day: WeekDay } | null>(null);

  // Real registered users are passed in by the Control Panel.
  const agents = useMemo(() => agentsProp ?? [], [agentsProp]);

  // Build viewer-timezone-converted shifts per agent/day.
  // NOTE: hooks must be called unconditionally, before any early return
  const convertedShifts = useMemo(() => {
    const map = new Map<string, Map<WeekDay, Array<{ start: string; end: string }>>>();
    for (const sched of state.schedules) {
      const dayMap = new Map<WeekDay, Array<{ start: string; end: string }>>();
      for (const sh of sched.shifts) {
        const converted = convertShift(sh);
        for (const c of converted) {
          if (!dayMap.has(c.day)) dayMap.set(c.day, []);
          dayMap.get(c.day)!.push({ start: c.start, end: c.end });
        }
      }
      for (const arr of dayMap.values()) arr.sort((a, b) => a.start.localeCompare(b.start));
      map.set(sched.agentId, dayMap);
    }
    return map;
  }, [state.schedules]);

  if (agents.length === 0) {
    return <p className="text-sm text-muted-foreground">No registered users yet.</p>;
  }

  const shiftsFor = (agentId: string, day: WeekDay): Shift[] => {
    const sched = state.schedules.find(s => s.agentId === agentId);
    if (!sched) return [];
    return sched.shifts.filter(s => s.day === day).sort((a, b) => a.start.localeCompare(b.start));
  };

  return (
    <>
      <div className="space-y-6">
        <ScheduleTable
          title="Company schedule"
          subtitle={`${BASE_TZ} · DST-aware`}
          editable
          agents={agents}
          getShifts={(aid, d) => shiftsFor(aid, d).map((s, i) => ({ id: s.id, start: s.start, end: s.end, idx: i }))}
          onCellClick={(aid, d) => setModal({ agentId: aid, day: d })}
        />

        <ScheduleTable
          title="Your local time"
          subtitle={`${VIEWER_TZ} · auto-converted, read-only`}
          editable={false}
          agents={agents}
          getShifts={(aid, d) => {
            const arr = convertedShifts.get(aid)?.get(d) || [];
            return arr.map((s, i) => ({ id: `${aid}-${d}-${i}`, start: s.start, end: s.end, idx: i }));
          }}
        />
      </div>

      {modal && (
        <ShiftModal
          day={modal.day}
          agentId={modal.agentId}
          agents={agents}
          onAgentChange={(agentId) => setModal(m => (m ? { ...m, agentId } : m))}
          shifts={shiftsFor(modal.agentId, modal.day)}
          onClose={() => setModal(null)}
          onAdd={(shift) => addShift(modal.agentId, shift)}
          onUpdate={(shift) => updateShift(modal.agentId, shift)}
          onDelete={(id) => deleteShift(modal.agentId, id)}
        />
      )}
    </>
  );
}


/* ─────────────── Schedule Table ─────────────── */

function ScheduleTable({
  title, subtitle, editable, agents, getShifts, onCellClick,
}: {
  title: string;
  subtitle: string;
  editable: boolean;
  agents: { id: string; name: string }[];
  getShifts: (agentId: string, day: WeekDay) => Array<{ id: string; start: string; end: string; idx: number }>;
  onCellClick?: (agentId: string, day: WeekDay) => void;
}) {
  return (
    <div className="surface-1 rounded-xl border border-border/60 overflow-hidden shadow-sm transition-colors duration-200">
      <div className="px-5 py-3 border-b border-border/50 flex items-baseline justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          <p className="text-[11px] text-muted-foreground/70 mt-0.5">{subtitle}</p>
        </div>
        {!editable && (
          <span className="text-[11px] text-muted-foreground/60 shrink-0">Read-only</span>
        )}
      </div>

      {/* Mobile: one card per day */}
      <div className="md:hidden divide-y divide-border/50">
        {DAYS.map((day) => (
          <MobileDayCard
            key={day.key}
            day={day}
            agents={agents}
            getShifts={getShifts}
            onOpen={editable && onCellClick ? (agentId) => onCellClick(agentId, day.key) : undefined}
          />
        ))}
      </div>

      <div className="hidden md:block overflow-x-auto">
        <table className="w-full min-w-[800px] border-separate border-spacing-0">
          <thead>
            <tr>
              <th className="text-left text-[11px] font-medium text-muted-foreground/70 px-4 py-3 w-[160px]">
                Agent
              </th>
              {DAYS.map(d => (
                <th key={d.key} className="text-left text-[11px] font-medium text-muted-foreground/60 px-2 py-3">
                  {d.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {agents.map((agent, rowIdx) => (
              <tr
                key={agent.id}
                className={cn(
                  'group transition-colors duration-150',
                  rowIdx !== 0 && '[&>td]:border-t [&>td]:border-border/40',
                  'hover:bg-accent/20'
                )}
              >
                <td className="px-4 py-2.5 align-top">
                  <span className="inline-flex items-center gap-2">
                    <CompanyAvatar name={agent.name} size="sm" />
                    <span className="text-sm font-semibold text-foreground">{agent.name}</span>
                  </span>
                </td>
                {DAYS.map(d => {
                  const shifts = getShifts(agent.id, d.key);
                  const clickable = editable && !!onCellClick;
                  return (
                    <td
                      key={d.key}
                      {...(clickable
                        ? activationProps<HTMLTableCellElement>(
                            () => onCellClick!(agent.id, d.key),
                            `Edit shift for ${agent.name} on ${d.full}`,
                            'button',
                          )
                        : {})}
                      className={cn(
                        'px-1.5 py-2 align-top min-w-[110px] transition-colors duration-150',
                        clickable && `cursor-pointer hover:bg-accent/40 rounded ${activationFocus}`
                      )}
                      onClick={clickable ? () => onCellClick!(agent.id, d.key) : undefined}
                    >
                      {shifts.length === 0 ? (
                        <span className="inline-flex rounded-md border border-border/60 px-2 py-0.5 text-[11px] text-muted-foreground/60">
                          Off
                        </span>
                      ) : (
                        <div className="flex flex-col gap-1">
                          {shifts.map(s => (
                            <div
                              key={s.id}
                              className={cn(
                                'rounded-md px-2.5 py-1 text-[11px] font-medium tabular-nums',
                                SHIFT_TONE,
                                'transition-colors duration-150',
                                editable && 'hover:border-primary/40'
                              )}
                            >
                              {s.start} – {s.end}
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ─────────────── Mobile day card ─────────────── */

function MobileDayCard({
  day, agents, getShifts, onOpen,
}: {
  day: { key: WeekDay; label: string; full: string };
  agents: { id: string; name: string }[];
  getShifts: (agentId: string, day: WeekDay) => Array<{ id: string; start: string; end: string; idx: number }>;
  onOpen?: (agentId: string) => void;
}) {
  const rows = agents.map(agent => ({ agent, shifts: getShifts(agent.id, day.key) }));
  const total = rows.reduce((n, row) => n + row.shifts.length, 0);
  const defaultAgentId = (rows.find(row => row.shifts.length > 0) ?? rows[0])?.agent.id;

  const content = (
    <>
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold text-foreground">{day.full}</span>
        {total === 0 ? (
          <span className="inline-flex rounded-md border border-border/60 px-2 py-0.5 text-[11px] text-muted-foreground/60">
            Off
          </span>
        ) : (
          <span className="text-[11px] tabular-nums text-muted-foreground/70">
            {total} {total === 1 ? 'shift' : 'shifts'}
          </span>
        )}
        {onOpen && (
          <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
            <Plus className="h-3 w-3" /> {total === 0 ? 'Add' : 'Edit'}
          </span>
        )}
      </div>

      {total > 0 && rows.map(({ agent, shifts }) => (
        <div key={agent.id} className="mt-2 flex items-start gap-2">
          <span className="w-24 shrink-0 truncate text-[11px] text-muted-foreground">{agent.name}</span>
          <span className="flex min-w-0 flex-1 flex-wrap gap-1">
            {shifts.length === 0 ? (
              <span className="text-[11px] text-muted-foreground/50">Off</span>
            ) : (
              shifts.map(s => (
                <span
                  key={s.id}
                  className={cn('rounded-md px-2 py-0.5 text-[11px] font-medium tabular-nums', SHIFT_TONE)}
                >
                  {s.start} – {s.end}
                </span>
              ))
            )}
          </span>
        </div>
      ))}
    </>
  );

  if (!onOpen || !defaultAgentId) {
    return <div className="px-3 py-2.5">{content}</div>;
  }

  return (
    <button
      type="button"
      onClick={() => onOpen(defaultAgentId)}
      className="block w-full px-3 py-2.5 text-left transition-colors hover:bg-accent/20 focus-visible:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      {content}
    </button>
  );
}

/* ─────────────── Modal ─────────────── */

function ShiftModal({
  day, agentId, agents, onAgentChange, shifts, onClose, onAdd, onUpdate, onDelete,
}: {
  day: WeekDay;
  agentId: string;
  agents: { id: string; name: string }[];
  onAgentChange: (agentId: string) => void;
  shifts: Shift[];
  onClose: () => void;
  onAdd: (s: Omit<Shift, 'id'>) => void;
  onUpdate: (s: Shift) => void;
  onDelete: (id: string) => void;
}) {
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('17:00');

  const dayLabel = DAYS.find(d => d.key === day)?.full || day;
  const agentName = agents.find(a => a.id === agentId)?.name || '';

  const handleAdd = () => {
    if (!start || !end || start >= end) return;
    onAdd({ day, start, end });
    setStart('09:00'); setEnd('17:00');
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{agentName} · {dayLabel}</DialogTitle>
          <DialogDescription className="sr-only">
            Review and edit shifts for this staff member on {dayLabel}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="shift-staff" className="text-[11px] font-medium text-muted-foreground">
              Staff member
            </Label>
            <Select value={agentId} onValueChange={onAgentChange}>
              <SelectTrigger id="shift-staff" className="h-9">
                <SelectValue placeholder="Select staff member" />
              </SelectTrigger>
              <SelectContent>
                {agents.map(a => (
                  <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <div className="text-[11px] font-medium text-muted-foreground mb-2">Existing shifts</div>
            {shifts.length === 0 ? (
              <p className="text-xs text-muted-foreground">Off — no shifts scheduled</p>
            ) : (
              <div className="space-y-2">
                {shifts.map(s => (
                  <ShiftRow key={s.id} shift={s} onUpdate={onUpdate} onDelete={() => onDelete(s.id)} />
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-border/60 pt-3">
            <div className="text-[11px] font-medium text-muted-foreground mb-2">Add shift</div>
            <div className="flex items-center gap-2">
              <TimePicker value={start} onChange={setStart} />
              <span className="text-muted-foreground">–</span>
              <TimePicker value={end} onChange={setEnd} />
              <Button size="sm" onClick={handleAdd} disabled={!start || !end || start >= end}>
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ShiftRow({ shift, onUpdate, onDelete }: { shift: Shift; onUpdate: (s: Shift) => void; onDelete: () => void }) {
  const [start, setStart] = useState(shift.start);
  const [end, setEnd] = useState(shift.end);

  const save = (newStart: string, newEnd: string) => {
    if (newStart && newEnd && newStart < newEnd && (newStart !== shift.start || newEnd !== shift.end)) {
      onUpdate({ ...shift, start: newStart, end: newEnd });
    }
  };

  return (
    <div className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-accent/30 border border-border/40">
      <TimePicker value={start} onChange={(v) => { setStart(v); save(v, end); }} />
      <span className="text-muted-foreground text-xs">–</span>
      <TimePicker value={end} onChange={(v) => { setEnd(v); save(start, v); }} />
      <button
        onClick={onDelete}
        aria-label="Delete shift"
        className="text-muted-foreground hover:text-destructive transition-colors ml-auto"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/* ─────────────── Custom Time Picker (HH / MM / AM-PM) ─────────────── */

function TimePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  // value is HH:MM in 24h
  const [h24, m] = value.split(':').map(Number);
  const ampm: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const h12 = ((h24 + 11) % 12) + 1;

  const set = (nh12: number, nm: number, na: 'AM' | 'PM') => {
    let nh24 = nh12 % 12;
    if (na === 'PM') nh24 += 12;
    const pad = (n: number) => String(n).padStart(2, '0');
    onChange(`${pad(nh24)}:${pad(nm)}`);
  };

  return (
    <div className="inline-flex items-center gap-0.5 rounded-md border border-input bg-background px-1.5 py-1 text-xs transition-colors focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/50">
      <NumberSpinner value={h12} min={1} max={12} onChange={(v) => set(v, m, ampm)} />
      <span className="text-muted-foreground">:</span>
      <NumberSpinner value={m} min={0} max={59} step={5} onChange={(v) => set(h12, v, ampm)} />
      <button
        onClick={() => set(h12, m, ampm === 'AM' ? 'PM' : 'AM')}
        className="ml-1 px-1.5 py-0.5 rounded text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
      >
        {ampm}
      </button>
    </div>
  );
}

function NumberSpinner({ value, min, max, step = 1, onChange }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const wrap = (v: number) => {
    const range = max - min + 1;
    return ((((v - min) % range) + range) % range) + min;
  };
  return (
    <div className="flex flex-col items-center select-none">
      <button
        type="button"
        onClick={() => onChange(wrap(value + step))}
        className="text-muted-foreground hover:text-foreground transition-colors leading-none"
      >
        <ChevronUp className="h-2.5 w-2.5" />
      </button>
      <span className="tabular-nums font-medium text-foreground min-w-[18px] text-center">
        {String(value).padStart(2, '0')}
      </span>
      <button
        type="button"
        onClick={() => onChange(wrap(value - step))}
        className="text-muted-foreground hover:text-foreground transition-colors leading-none"
      >
        <ChevronDown className="h-2.5 w-2.5" />
      </button>
    </div>
  );
}
