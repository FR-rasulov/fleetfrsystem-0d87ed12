import { useEffect, useMemo, useState, useRef } from 'react';
import { v4 as uuid } from 'uuid';
import { useFleet } from '@/store/FleetContext';
import { uploadFile } from '@/lib/storage';
import { usePremiumUploads } from '@/hooks/usePremiumUploads';
import {
  useFleetExtras,
  DEFAULT_INSPECTION_POINTS,
  inspectionCheckKey,
  type InspectionCheckItem,
} from '@/lib/fleetExtras';
import { UploadingRows } from '@/components/uploads/UploadingRows';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Paperclip, Flame, AlertTriangle, Clock, Plus, Trash2, X, Pencil } from 'lucide-react';
import type { Vehicle, WeeklyInspection, InspectionAttachment, InspectionStatus } from '@/types';
import { detectFileType, attachmentAlt } from '@/lib/fileUtils';
import { toast } from 'sonner';

const MS_DAY = 86400000;
const MS_WEEK = 7 * MS_DAY;

/** Get the Monday of the week containing the given date (local time). */
function mondayOf(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = x.getDay(); // 0 Sun .. 6 Sat
  const diff = (dow + 6) % 7; // days since Monday
  x.setDate(x.getDate() - diff);
  return x;
}

/** Normalize any date string to YYYY-MM-DD for consistent key matching. */
function toYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Parse a YYYY-MM-DD key as a LOCAL date (new Date('YYYY-MM-DD') is parsed as UTC
 *  and renders as the previous day for US timezones). */
function parseYMD(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function normalizeWeekStart(raw: string): string {
  // If already YYYY-MM-DD (10 chars), return as-is
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  // Otherwise parse and normalize
  return toYMD(new Date(raw));
}

function fmtWeekShort(iso: string): string {
  const d = parseYMD(iso);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function rangeWeeks(count: number): string[] {
  const start = mondayOf(new Date());
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(start.getTime() - i * MS_WEEK);
    out.push(toYMD(d));
  }
  return out;
}

type RangeKey = '6w' | '3m' | 'all';

export function WeeklyInspections({ companyId }: { companyId: string }) {
  const { state, upsertInspection, deleteInspection, setInspectionStatuses } = useFleet();
  const { inspectionChecks } = useFleetExtras();
  const [range, setRange] = useState<RangeKey>('6w');
  const [editorCell, setEditorCell] = useState<{ vehicleId: string; weekStart: string } | null>(null);
  const [showStatusMgr, setShowStatusMgr] = useState(false);

  const vehicles = useMemo(
    () => state.vehicles.filter(v => v.companyId === companyId),
    [state.vehicles, companyId]
  );

  const weeks = useMemo(() => {
    if (range === '6w') return rangeWeeks(6);
    if (range === '3m') return rangeWeeks(13);
    // all-time: from earliest inspection or 6w back, whichever earlier
    const earliest = state.inspections
      .filter(i => vehicles.some(v => v.id === i.vehicleId))
      .reduce<number | null>((min, i) => {
        const t = parseYMD(normalizeWeekStart(i.weekStart)).getTime();
        return min === null || t < min ? t : min;
      }, null);
    const start = earliest ? mondayOf(new Date(earliest)) : mondayOf(new Date(Date.now() - 6 * MS_WEEK));
    const endMonday = mondayOf(new Date());
    const out: string[] = [];
    for (let t = start.getTime(); t <= endMonday.getTime(); t += MS_WEEK) {
      out.push(toYMD(new Date(t)));
    }
    return out;
  }, [range, state.inspections, vehicles]);

  const pendingStatus = state.inspectionStatuses.find(s => /pending/i.test(s.name)) || state.inspectionStatuses[0];
  const missedStatus = state.inspectionStatuses.find(s => /miss/i.test(s.name));
  const doneStatus = state.inspectionStatuses.find(s => /done/i.test(s.name));

  // Lookup map — normalize weekStart to YYYY-MM-DD for consistent keys
  const inspMap = useMemo(() => {
    const m = new Map<string, WeeklyInspection>();
    state.inspections.forEach(i => {
      const key = `${i.vehicleId}::${normalizeWeekStart(i.weekStart)}`;
      // Keep the earliest record if duplicates exist due to format mismatch
      if (!m.has(key)) m.set(key, { ...i, weekStart: normalizeWeekStart(i.weekStart) });
    });
    return m;
  }, [state.inspections]);

  const getCell = (vehicleId: string, weekStart: string): { insp: WeeklyInspection; effectiveStatusId: string } => {
    const normalizedWeek = normalizeWeekStart(weekStart);
    const existing = inspMap.get(`${vehicleId}::${normalizedWeek}`);
    const now = Date.now();
    const weekEnd = parseYMD(normalizedWeek).getTime() + MS_WEEK;
    if (existing) {
      // Auto-promote to Missed if pending and week passed
      if (
        missedStatus &&
        existing.statusId === pendingStatus?.id &&
        now > weekEnd
      ) {
        return { insp: existing, effectiveStatusId: missedStatus.id };
      }
      return { insp: existing, effectiveStatusId: existing.statusId };
    }
    // Synthetic pending; missed if past
    const synthetic: WeeklyInspection = {
      id: `synthetic-${vehicleId}-${normalizedWeek}`,
      vehicleId,
      weekStart: normalizedWeek,
      statusId: pendingStatus?.id || '',
      attachments: [],
      updatedAt: new Date().toISOString(),
    };
    if (missedStatus && now > weekEnd) {
      return { insp: synthetic, effectiveStatusId: missedStatus.id };
    }
    return { insp: synthetic, effectiveStatusId: synthetic.statusId };
  };

  // Streak per vehicle (consecutive Done from latest backward)
  const streakFor = (vehicleId: string): number => {
    let s = 0;
    const reversed = [...weeks].reverse();
    for (const w of reversed) {
      const { effectiveStatusId } = getCell(vehicleId, w);
      if (doneStatus && effectiveStatusId === doneStatus.id) s++;
      else break;
    }
    return s;
  };

  // Warnings on vehicle row
  const vehicleWarn = (vehicleId: string): { kind: 'missed' | 'due'; label: string } | null => {
    const currentWeek = weeks[weeks.length - 1];
    if (!currentWeek) return null;
    // missed previous week?
    const prev = weeks[weeks.length - 2];
    if (prev && missedStatus) {
      const { effectiveStatusId } = getCell(vehicleId, prev);
      if (effectiveStatusId === missedStatus.id) return { kind: 'missed', label: 'Missed last week' };
    }
    // due soon — current week not done and within 2 days of week end
    const { effectiveStatusId } = getCell(vehicleId, currentWeek);
    if (doneStatus && effectiveStatusId !== doneStatus.id) {
      const weekEnd = new Date(currentWeek).getTime() + MS_WEEK;
      const remaining = weekEnd - Date.now();
      if (remaining > 0 && remaining < 2 * MS_DAY) return { kind: 'due', label: 'Due soon' };
    }
    return null;
  };

  const quickComplete = (vehicleId: string, weekStart: string) => {
    if (!doneStatus) return;
    const normalizedWeek = normalizeWeekStart(weekStart);
    const existing = inspMap.get(`${vehicleId}::${normalizedWeek}`);
    const now = new Date().toISOString();
    upsertInspection({
      id: existing?.id || uuid(),
      vehicleId,
      weekStart: normalizedWeek,
      statusId: doneStatus.id,
      notes: existing?.notes,
      attachments: existing?.attachments || [],
      completedAt: now,
      updatedAt: now,
    });
  };

  if (vehicles.length === 0) {
    return <p className="text-sm text-muted-foreground">No vehicles in this company yet.</p>;
  }

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-muted-foreground font-medium">Range</span>
          <Select value={range} onValueChange={(v) => setRange(v as RangeKey)}>
            <SelectTrigger className="h-8 w-[140px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="6w">Last 6 weeks</SelectItem>
              <SelectItem value="3m">Last 3 months</SelectItem>
              <SelectItem value="all">All time</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" size="sm" onClick={() => setShowStatusMgr(true)}>
          <Pencil className="h-3.5 w-3.5 mr-1" /> Manage statuses
        </Button>
      </div>

      {/* Mobile card breakdown — one card per vehicle, newest weeks first */}
      <div className="space-y-2 md:hidden">
        {vehicles.map(v => {
          const streak = streakFor(v.id);
          const warn = vehicleWarn(v.id);
          return (
            <div key={v.id} className="surface-1 rounded-lg border border-border p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                  <span className="text-sm font-mono font-semibold">{v.unitNumber}</span>
                  <span className="text-[11px] text-muted-foreground">{v.type}</span>
                  {streak >= 2 && (
                    <span className="text-[11px] inline-flex items-center gap-0.5 text-orange-500 font-medium" title={`${streak} week streak`}>
                      <Flame className="h-3 w-3" />{streak}
                    </span>
                  )}
                  {warn && (
                    <span
                      className={`text-[11px] inline-flex items-center gap-0.5 ${warn.kind === 'missed' ? 'text-destructive' : 'text-amber-500'}`}
                      title={warn.label}
                    >
                      {warn.kind === 'missed' ? <AlertTriangle className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-muted-foreground shrink-0">{weeks.length} wk</span>
              </div>

              <div className="space-y-1.5">
                {weeks.map(w => {
                  const { insp, effectiveStatusId } = getCell(v.id, w);
                  const status = state.inspectionStatuses.find(s => s.id === effectiveStatusId);
                  const hasAttach = insp.attachments.length > 0;
                  const cellChecks = inspectionChecks[inspectionCheckKey(v.id, w)];
                  const issueCount = cellChecks?.filter(c => c.result === 'issue').length ?? 0;
                  return (
                    <button
                      key={w}
                      onClick={() => setEditorCell({ vehicleId: v.id, weekStart: w })}
                      className="flex min-h-[44px] w-full items-center gap-2 rounded-md border px-2.5 py-2 text-left transition-colors"
                      style={{
                        backgroundColor: status ? `${status.color}1a` : undefined,
                        borderColor: status ? `${status.color}55` : undefined,
                      }}
                      title={status?.name}
                    >
                      <span className="w-[68px] shrink-0 text-[11px] font-medium text-muted-foreground tabular-nums">
                        {fmtWeekShort(w)}
                      </span>
                      <span className="flex-1 min-w-0 text-[11px] font-medium truncate" style={{ color: status?.color }}>
                        {status?.name || '—'}
                      </span>
                      {issueCount > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-rose-500 shrink-0">
                          <AlertTriangle className="h-2.5 w-2.5" />{issueCount}
                        </span>
                      )}
                      {hasAttach && <Paperclip className="h-3 w-3 shrink-0 opacity-70" />}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop grid */}
      <div className="surface-1 hidden md:block rounded-lg border border-border overflow-x-auto">
        <table className="w-full min-w-[700px]">
          <thead>
            <tr className="border-b border-border bg-accent/20">
              <th className="text-left text-[11px] font-medium text-muted-foreground px-3 py-2.5 sticky left-0 bg-accent/20 z-10 w-[180px]">Vehicle</th>
              {weeks.map(w => (
                <th key={w} className="text-center text-[11px] font-medium text-muted-foreground px-2 py-2.5 min-w-[90px]">
                  {fmtWeekShort(w)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {vehicles.map(v => {
              const streak = streakFor(v.id);
              const warn = vehicleWarn(v.id);
              return (
                <tr key={v.id} className="hover:bg-accent/10">
                  <td className="px-3 py-2 align-middle sticky left-0 bg-card z-10">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-mono font-semibold">{v.unitNumber}</span>
                      <span className="text-[11px] text-muted-foreground">{v.type}</span>
                      {streak >= 2 && (
                        <span className="text-[11px] inline-flex items-center gap-0.5 text-orange-500 font-medium" title={`${streak} week streak`}>
                          <Flame className="h-3 w-3" />{streak}
                        </span>
                      )}
                      {warn && (
                        <span
                          className={`text-[11px] inline-flex items-center gap-0.5 ${warn.kind === 'missed' ? 'text-destructive' : 'text-amber-500'}`}
                          title={warn.label}
                        >
                          {warn.kind === 'missed' ? <AlertTriangle className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                        </span>
                      )}
                    </div>
                  </td>
                  {weeks.map(w => {
                    const { insp, effectiveStatusId } = getCell(v.id, w);
                    const status = state.inspectionStatuses.find(s => s.id === effectiveStatusId);
                    const hasAttach = insp.attachments.length > 0;
                    const isReal = !insp.id.startsWith('synthetic-');
                    const cellChecks = inspectionChecks[inspectionCheckKey(v.id, w)];
                    const issueCount = cellChecks?.filter(c => c.result === 'issue').length ?? 0;
                    return (
                      <td key={w} className="px-1.5 py-1.5 text-center align-middle">
                        <button
                          onClick={() => setEditorCell({ vehicleId: v.id, weekStart: w })}
                          className="w-full rounded-md border px-2 py-1 text-[11px] font-medium transition-colors"
                          style={{
                            backgroundColor: status ? `${status.color}1a` : undefined,
                            borderColor: status ? `${status.color}55` : undefined,
                            color: status?.color,
                          }}
                          title={status?.name}
                        >
                          <div className="flex items-center justify-center gap-1">
                            <span>{status?.name || '—'}</span>
                            {hasAttach && <Paperclip className="h-2.5 w-2.5 opacity-70" />}
                          </div>
                          {issueCount > 0 && (
                            <div className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-semibold text-rose-500">
                              <AlertTriangle className="h-2.5 w-2.5" />{issueCount} issue{issueCount === 1 ? '' : 's'}
                            </div>
                          )}
                          {isReal && insp.createdBy && (
                            <div className="text-[11px] text-muted-foreground/50 mt-0.5 truncate max-w-full leading-tight">
                              by {insp.createdBy.displayName}
                            </div>
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editorCell && (
        <InspectionEditor
          companyId={companyId}
          vehicle={vehicles.find(x => x.id === editorCell.vehicleId)!}
          weekStart={editorCell.weekStart}
          existing={inspMap.get(`${editorCell.vehicleId}::${normalizeWeekStart(editorCell.weekStart)}`)}
          statuses={state.inspectionStatuses}
          defaultStatusId={pendingStatus?.id || ''}
          onClose={() => setEditorCell(null)}
          onSave={(insp) => { upsertInspection({ ...insp, weekStart: normalizeWeekStart(insp.weekStart) }); setEditorCell(null); }}
          onDelete={() => {
            const ex = inspMap.get(`${editorCell.vehicleId}::${normalizeWeekStart(editorCell.weekStart)}`);
            if (ex) deleteInspection(ex.id);
            setEditorCell(null);
          }}
          onQuickComplete={() => { quickComplete(editorCell.vehicleId, normalizeWeekStart(editorCell.weekStart)); setEditorCell(null); }}
        />
      )}

      {showStatusMgr && (
        <StatusManager
          statuses={state.inspectionStatuses}
          onClose={() => setShowStatusMgr(false)}
          onSave={(s) => { setInspectionStatuses(s); setShowStatusMgr(false); }}
        />
      )}
    </div>
  );
}

function InspectionEditor({
  companyId, vehicle, weekStart, existing, statuses, defaultStatusId,
  onClose, onSave, onDelete, onQuickComplete,
}: {
  companyId: string;
  vehicle: Vehicle;
  weekStart: string;
  existing?: WeeklyInspection;
  statuses: InspectionStatus[];
  defaultStatusId: string;
  onClose: () => void;
  onSave: (i: WeeklyInspection) => void;
  onDelete: () => void;
  onQuickComplete: () => void;
}) {
  const [statusId, setStatusId] = useState(existing?.statusId || defaultStatusId);
  const [notes, setNotes] = useState(existing?.notes || '');
  const [atts, setAtts] = useState<InspectionAttachment[]>(existing?.attachments || []);
  const fileRef = useRef<HTMLInputElement>(null);

  // Multi-point DOT walk-around. Defaults to the standard template until the
  // inspector records results.
  const { inspectionChecks, setInspectionChecks } = useFleetExtras();
  const checkKey = inspectionCheckKey(vehicle.id, weekStart);
  const [checks, setChecks] = useState<InspectionCheckItem[]>(() => {
    const stored = inspectionChecks[checkKey];
    if (stored?.length) return stored;
    return DEFAULT_INSPECTION_POINTS.map((label, i) => ({
      id: `pt-${i}`,
      label,
      result: 'na' as const,
    }));
  });
  useEffect(() => {
    const stored = inspectionChecks[checkKey];
    if (stored?.length) setChecks(stored);
  }, [inspectionChecks, checkKey]);

  const setResult = (idx: number, result: InspectionCheckItem['result']) => {
    setChecks(prev => prev.map((c, i) => (i === idx ? { ...c, result } : c)));
  };
  const okCount = checks.filter(c => c.result === 'ok').length;
  const issueCount = checks.filter(c => c.result === 'issue').length;

  const { pendingUploads, upload: runUpload, uploading } = usePremiumUploads({
    scope: 'companies',
    ownerId: companyId,
    onUploaded: (u) => {
      setAtts(prev => [...prev, {
        id: uuid(),
        name: u.name,
        url: u.url,
        storagePath: u.path,
        type: u.type === 'image' || u.type === 'video' ? u.type : detectFileType({ type: u.mimeType } as File),
        mimeType: u.mimeType,
        createdAt: new Date().toISOString(),
      }]);
    },
  });

  const handleFiles = async (files: File[] | FileList | null) => {
    await runUpload(files);
  };

  const save = () => {
    const finalStatus = statuses.find(s => s.id === statusId);
    const now = new Date().toISOString();
    setInspectionChecks(vehicle.id, weekStart, checks);
    onSave({
      id: existing?.id || uuid(),
      vehicleId: vehicle.id,
      weekStart,
      statusId,
      notes: notes.trim() || undefined,
      attachments: atts,
      completedAt: finalStatus?.isFinal ? (existing?.completedAt || now) : undefined,
      updatedAt: now,
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {vehicle.type} {vehicle.unitNumber} · Week of {fmtWeekShort(weekStart)}
          </DialogTitle>
          {existing?.createdBy && (
            <p className="text-[11px] text-muted-foreground/60 mt-0.5">
              Created by {existing.createdBy.displayName}
            </p>
          )}
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <label className="text-[11px] text-muted-foreground font-medium">Status</label>
            <Select value={statusId} onValueChange={setStatusId}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                {statuses.map(s => (
                  <SelectItem key={s.id} value={s.id}>
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                      {s.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="text-[11px] text-muted-foreground font-medium">Notes</label>
            <Textarea value={notes} onChange={e => setNotes(e.target.value)} className="mt-1 min-h-[80px]" spellCheck />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-[11px] text-muted-foreground font-medium">
                Multi-point checklist
              </label>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {okCount} ok · <span className={issueCount ? 'text-rose-500 font-semibold' : ''}>{issueCount} issue{issueCount === 1 ? '' : 's'}</span>
              </span>
            </div>
            <div className="max-h-56 overflow-y-auto rounded-md border border-border divide-y divide-border">
              {checks.map((c, idx) => (
                <div key={c.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                  <span className="text-[11px] min-w-0 truncate" title={c.label}>{c.label}</span>
                  <div className="flex gap-1 shrink-0">
                    {(['ok', 'issue', 'na'] as const).map((r) => {
                      const active = c.result === r;
                      const label = r === 'ok' ? 'OK' : r === 'issue' ? 'Issue' : 'N/A';
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setResult(idx, r)}
                          className={`text-[11px] px-1.5 py-0.5 rounded border transition-colors ${
                            active
                              ? r === 'ok'
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-500 font-semibold'
                                : r === 'issue'
                                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-500 font-semibold'
                                  : 'border-border bg-muted text-muted-foreground font-semibold'
                              : 'border-border text-muted-foreground hover:bg-accent'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-[11px] text-muted-foreground font-medium">Attachments</label>
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
                <Plus className="h-3.5 w-3.5 mr-1" /> {uploading ? `Uploading ${pendingUploads.length}…` : 'Add files'}
              </Button>
              <input ref={fileRef} type="file" multiple className="hidden" onChange={e => {
                const f = e.target.files ? Array.from(e.target.files) : [];
                if (fileRef.current) fileRef.current.value = '';
                if (f.length) handleFiles(f);
              }} />
            </div>
            <UploadingRows uploads={pendingUploads} className="mb-2" />
            {atts.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No attachments</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {atts.map(a => (
                  <div key={a.id} className="relative group rounded border border-border overflow-hidden bg-card">
                    {a.type === 'image' ? (
                      <a href={a.url} target="_blank" rel="noopener"><img src={a.url} alt={attachmentAlt(a.name)} className="w-full h-20 object-cover" /></a>
                    ) : a.type === 'video' ? (
                      <video src={a.url} className="w-full h-20 object-cover" />
                    ) : (
                      <a href={a.url} target="_blank" rel="noopener" className="flex items-center justify-center h-20 text-[11px] p-1 text-center break-all">{a.name}</a>
                    )}
                    <button
                      onClick={() => setAtts(prev => prev.filter(x => x.id !== a.id))}
                      className="absolute top-0.5 right-0.5 p-0.5 rounded border border-border bg-background/90 text-muted-foreground/60 transition-colors hover:text-destructive"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <div className="flex-1 flex gap-2">
            {existing && (
              <Button variant="ghost" size="sm" onClick={onDelete} className="text-destructive">
                <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={onQuickComplete}>Mark as Done</Button>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
            <Button size="sm" onClick={save} disabled={uploading}>Save</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StatusManager({
  statuses, onClose, onSave,
}: {
  statuses: InspectionStatus[];
  onClose: () => void;
  onSave: (s: InspectionStatus[]) => void;
}) {
  const [list, setList] = useState<InspectionStatus[]>(statuses);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#3b82f6');

  const add = () => {
    if (!name.trim()) return;
    setList([...list, { id: uuid(), name: name.trim(), color, isFinal: false }]);
    setName('');
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Inspection Statuses</DialogTitle></DialogHeader>
        <div className="space-y-2">
          {list.map((s, i) => (
            <div key={s.id} className="flex items-center gap-2 p-2 border border-border rounded">
              <input type="color" value={s.color} onChange={e => {
                const next = [...list]; next[i] = { ...s, color: e.target.value }; setList(next);
              }} className="h-7 w-8 rounded border border-border" />
              <Input value={s.name} onChange={e => {
                const next = [...list]; next[i] = { ...s, name: e.target.value }; setList(next);
              }} className="h-7 text-sm flex-1" />
              <label className="text-[11px] text-muted-foreground flex items-center gap-1">
                <input type="checkbox" checked={!!s.isFinal} onChange={e => {
                  const next = [...list]; next[i] = { ...s, isFinal: e.target.checked }; setList(next);
                }} />
                Final
              </label>
              <button onClick={() => setList(list.filter(x => x.id !== s.id))} className="text-muted-foreground hover:text-destructive">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          <div className="flex items-center gap-2 pt-2 border-t border-border">
            <input type="color" value={color} onChange={e => setColor(e.target.value)} className="h-7 w-8 rounded border border-border" />
            <Input value={name} onChange={e => setName(e.target.value)} placeholder="New status name" className="h-7 text-sm flex-1" />
            <Button size="sm" onClick={add}><Plus className="h-3.5 w-3.5" /></Button>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" onClick={() => onSave(list)}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
