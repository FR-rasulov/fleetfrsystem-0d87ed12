import { useState } from 'react';
import { useFleet } from '@/store/FleetContext';
import type { WeekDay, Shift } from '@/types';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, Trash2, X } from 'lucide-react';

const DAYS: { key: WeekDay; label: string }[] = [
  { key: 'mon', label: 'Mon' },
  { key: 'tue', label: 'Tue' },
  { key: 'wed', label: 'Wed' },
  { key: 'thu', label: 'Thu' },
  { key: 'fri', label: 'Fri' },
  { key: 'sat', label: 'Sat' },
  { key: 'sun', label: 'Sun' },
];

const SHIFT_COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4'];

export function Timetable() {
  const { state, addShift, updateShift, deleteShift } = useFleet();
  const [modal, setModal] = useState<{ agentId: string; day: WeekDay } | null>(null);

  if (state.agents.length === 0) {
    return <p className="text-sm text-muted-foreground">Add agents in Settings to manage their schedules.</p>;
  }

  const shiftsFor = (agentId: string, day: WeekDay): Shift[] => {
    const sched = state.schedules.find(s => s.agentId === agentId);
    if (!sched) return [];
    return sched.shifts.filter(s => s.day === day).sort((a, b) => a.start.localeCompare(b.start));
  };

  return (
    <>
      <div className="surface-1 rounded-lg border border-border overflow-x-auto">
        <table className="w-full min-w-[800px]">
          <thead>
            <tr className="border-b border-border bg-accent/20">
              <th className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-3 py-2.5 w-[140px]">Agent</th>
              {DAYS.map(d => (
                <th key={d.key} className="text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-2 py-2.5">
                  {d.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {state.agents.map(agent => (
              <tr key={agent.id}>
                <td className="px-3 py-2 text-sm font-medium align-top">{agent.name}</td>
                {DAYS.map(d => {
                  const shifts = shiftsFor(agent.id, d.key);
                  return (
                    <td
                      key={d.key}
                      className="px-1.5 py-1.5 align-top cursor-pointer hover:bg-accent/30 transition-colors min-w-[100px]"
                      onClick={() => setModal({ agentId: agent.id, day: d.key })}
                    >
                      {shifts.length === 0 ? (
                        <div className="text-[11px] text-muted-foreground/50 italic">Off</div>
                      ) : (
                        <div className="space-y-1">
                          {shifts.map((s, i) => (
                            <div
                              key={s.id}
                              className="rounded px-1.5 py-0.5 text-[11px] font-medium text-white"
                              style={{ backgroundColor: SHIFT_COLORS[i % SHIFT_COLORS.length] }}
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

      {modal && (
        <ShiftModal
          agentId={modal.agentId}
          day={modal.day}
          shifts={shiftsFor(modal.agentId, modal.day)}
          agentName={state.agents.find(a => a.id === modal.agentId)?.name || ''}
          onClose={() => setModal(null)}
          onAdd={(shift) => addShift(modal.agentId, shift)}
          onUpdate={(shift) => updateShift(modal.agentId, shift)}
          onDelete={(id) => deleteShift(modal.agentId, id)}
        />
      )}
    </>
  );
}

function ShiftModal({
  agentId, day, shifts, agentName, onClose, onAdd, onUpdate, onDelete,
}: {
  agentId: string;
  day: WeekDay;
  shifts: Shift[];
  agentName: string;
  onClose: () => void;
  onAdd: (s: Omit<Shift, 'id'>) => void;
  onUpdate: (s: Shift) => void;
  onDelete: (id: string) => void;
}) {
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('17:00');

  const dayLabel = DAYS.find(d => d.key === day)?.label || day;

  const handleAdd = () => {
    if (!start || !end || start >= end) return;
    onAdd({ day, start, end });
    setStart('09:00'); setEnd('17:00');
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{agentName} — {dayLabel}</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium mb-2">Existing shifts</div>
            {shifts.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">Off (no shifts)</p>
            ) : (
              <div className="space-y-2">
                {shifts.map(s => (
                  <ShiftRow key={s.id} shift={s} onUpdate={onUpdate} onDelete={() => onDelete(s.id)} />
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-border pt-3">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium mb-2">Add shift</div>
            <div className="flex items-center gap-2">
              <Input type="time" value={start} onChange={e => setStart(e.target.value)} className="h-8 text-sm" />
              <span className="text-muted-foreground">–</span>
              <Input type="time" value={end} onChange={e => setEnd(e.target.value)} className="h-8 text-sm" />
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

  const save = () => {
    if (start && end && start < end && (start !== shift.start || end !== shift.end)) {
      onUpdate({ ...shift, start, end });
    }
  };

  return (
    <div className="flex items-center gap-2 px-2 py-1.5 rounded bg-accent/30">
      <Input type="time" value={start} onChange={e => setStart(e.target.value)} onBlur={save} className="h-7 text-xs flex-1" />
      <span className="text-muted-foreground text-xs">–</span>
      <Input type="time" value={end} onChange={e => setEnd(e.target.value)} onBlur={save} className="h-7 text-xs flex-1" />
      <button onClick={onDelete} className="text-muted-foreground hover:text-destructive">
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
