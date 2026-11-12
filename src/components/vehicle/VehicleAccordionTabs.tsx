import { useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import {
  Wrench, ShieldCheck, Files as FilesIcon, History as HistoryIcon, LayoutDashboard,
  Calendar as CalendarIcon, Plus, Paperclip, Archive, AlertTriangle,
} from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { useFleet } from '@/store/FleetContext';
import { MaintenancePanel, computeMaintenance, remainingTone } from '@/components/MaintenancePanel';
import { VehicleFilesGroup } from '@/components/VehicleFilesGroup';
import { usePremiumUploads } from '@/hooks/usePremiumUploads';
import { UploadingRows } from '@/components/uploads/UploadingRows';

import { supabase } from '@/integrations/supabase/client';
import {
  computeComplianceStatus, complianceTone, defaultExpirationFor, getActiveInspection,
  complianceDocLabel, COMPLIANCE_DOC_KINDS,
} from '@/lib/compliance';
import { getCurrentActor } from '@/lib/activity';
import type { ComplianceDocKind, ComplianceInspection, Vehicle, VehicleAttachment, VehicleEvent } from '@/types';

interface Props {
  vehicle: Vehicle;
  onUpdate: (patch: Partial<Vehicle>) => void;
  onOpenLightbox?: (url: string, type: 'image' | 'video', name?: string) => void;
  defaultTab?: TabKey;
}

export type TabKey = 'overview' | 'maintenance' | 'compliance' | 'files' | 'history';

export function VehicleAccordionTabs({ vehicle, onUpdate, onOpenLightbox, defaultTab = 'overview' }: Props) {
  const [tab, setTab] = useState<TabKey>(defaultTab);
  const openLb = onOpenLightbox || ((url) => window.open(url, '_blank'));

  return (
    <div className="surface-1 rounded-lg border border-border">
      <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}>
        <div className="border-b border-border px-3 pt-3">
          <TabsList className="bg-muted/40 h-9">
            <TabsTrigger value="overview" className="text-xs gap-1.5"><LayoutDashboard className="h-3.5 w-3.5" />Overview</TabsTrigger>
            <TabsTrigger value="maintenance" className="text-xs gap-1.5"><Wrench className="h-3.5 w-3.5" />Maintenance</TabsTrigger>
            <TabsTrigger value="compliance" className="text-xs gap-1.5"><ShieldCheck className="h-3.5 w-3.5" />Compliance</TabsTrigger>
            <TabsTrigger value="files" className="text-xs gap-1.5"><FilesIcon className="h-3.5 w-3.5" />Files</TabsTrigger>
            <TabsTrigger value="history" className="text-xs gap-1.5"><HistoryIcon className="h-3.5 w-3.5" />History</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="overview" className="p-4 mt-0">
          <OverviewPanel vehicle={vehicle} />
        </TabsContent>

        <TabsContent value="maintenance" className="p-4 mt-0">
          <MaintenancePanel vehicle={vehicle} onUpdate={onUpdate} />
        </TabsContent>

        <TabsContent value="compliance" className="p-4 mt-0">
          <CompliancePanel vehicle={vehicle} onUpdate={onUpdate} onOpenLightbox={openLb} />
        </TabsContent>

        <TabsContent value="files" className="p-4 mt-0">
          <FilesPanel vehicle={vehicle} onOpenLightbox={openLb} />
        </TabsContent>

        <TabsContent value="history" className="p-4 mt-0">
          <HistoryPanel vehicle={vehicle} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* -------------------- OVERVIEW -------------------- */

function OverviewPanel({ vehicle }: { vehicle: Vehicle }) {
  const m = vehicle.maintenanceEnabled ? computeMaintenance(vehicle) : null;
  const tone = m ? remainingTone(m.remaining) : null;
  const c = computeComplianceStatus(vehicle);
  const ct = complianceTone(c.kind);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      <StatCard label="Current Mileage" value={vehicle.currentMileage ? `${vehicle.currentMileage.toLocaleString()} mi` : '—'} sub={vehicle.currentMileageDate ? format(new Date(vehicle.currentMileageDate), 'PP') : 'Not recorded'} />
      <StatCard label="Oil Interval" value={vehicle.oilChangeInterval ? `${vehicle.oilChangeInterval.toLocaleString()} mi` : '—'} sub={vehicle.oilType || 'No oil type set'} />
      <div className={cn('rounded-lg border p-3', tone ? tone.cls : 'border-border bg-muted/30')}>
        <div className="text-[10px] uppercase tracking-wider opacity-80 font-medium">Miles Remaining</div>
        <div className="text-xl font-mono font-semibold mt-0.5 tabular-nums">
          {m ? `${m.remaining.toLocaleString()}` : '—'}
        </div>
        <div className="text-[10px] mt-1 opacity-80">{tone ? tone.label : vehicle.maintenanceEnabled ? 'No data' : 'Tracking off'}</div>
      </div>
      <div className={cn('rounded-lg border p-3', ct.cls)}>
        <div className="text-[10px] uppercase tracking-wider opacity-80 font-medium flex items-center gap-1">
          <ShieldCheck className="h-3 w-3" /> Compliance
        </div>
        <div className="text-xl font-semibold mt-0.5 capitalize">{c.kind}</div>
        <div className="text-[10px] mt-1 opacity-80">
          {c.active ? `Expires ${format(new Date(c.active.expirationDate), 'PP')}` : 'No active inspection'}
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">{label}</div>
      <div className="text-xl font-mono font-semibold mt-0.5 tabular-nums">{value}</div>
      {sub && <div className="text-[10px] text-muted-foreground mt-1 truncate">{sub}</div>}
    </div>
  );
}

/* -------------------- COMPLIANCE -------------------- */

function CompliancePanel({
  vehicle, onUpdate, onOpenLightbox,
}: { vehicle: Vehicle; onUpdate: (p: Partial<Vehicle>) => void; onOpenLightbox: (url: string, type: 'image' | 'video', name?: string) => void }) {
  const inspections = vehicle.complianceInspections || [];
  const status = computeComplianceStatus(vehicle);
  /** Worst document on file — shown in the detail card below. */
  const active = status.active;
  const tone = complianceTone(status.kind);
  const [renewingKind, setRenewingKind] = useState<ComplianceDocKind | null>(null);
  const { writeVehicleEvent } = useFleet();

  const activeFor = (kind: ComplianceDocKind) => getActiveInspection(vehicle, kind);

  const activeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const kind of COMPLIANCE_DOC_KINDS) {
      const rec = getActiveInspection(vehicle, kind);
      if (rec) ids.add(rec.id);
    }
    return ids;
  }, [vehicle]);

  const archived = useMemo(
    () => inspections.filter((i) => !activeIds.has(i.id)).sort(
      (a, b) => new Date(b.performedDate).getTime() - new Date(a.performedDate).getTime()
    ),
    [inspections, activeIds]
  );

  const updateActive = (patch: Partial<ComplianceInspection>) => {
    if (!active) return;
    const next = inspections.map((i) => (i.id === active.id ? { ...i, ...patch } : i));
    onUpdate({ complianceInspections: next });

    // Log vehicle events for compliance field changes
    if (patch.performedDate && patch.performedDate !== active.performedDate) {
      writeVehicleEvent({
        vehicleId: vehicle.id,
        action: 'compliance.performed_date_updated',
        field: 'performedDate',
        previousValue: active.performedDate ? format(new Date(active.performedDate), 'PP') : undefined,
        newValue: format(new Date(patch.performedDate), 'PP'),
        metadata: { unit: vehicle.unitNumber },
      });
    }
    if (patch.expirationDate && patch.expirationDate !== active.expirationDate) {
      writeVehicleEvent({
        vehicleId: vehicle.id,
        action: 'compliance.expiration_date_updated',
        field: 'expirationDate',
        previousValue: active.expirationDate ? format(new Date(active.expirationDate), 'PP') : undefined,
        newValue: format(new Date(patch.expirationDate), 'PP'),
        metadata: { unit: vehicle.unitNumber },
      });
    }
    if ('notes' in patch && patch.notes !== active.notes) {
      writeVehicleEvent({
        vehicleId: vehicle.id,
        action: 'compliance.notes_updated',
        field: 'notes',
        metadata: { unit: vehicle.unitNumber },
      });
    }
  };

  const renewSubmit = (kind: ComplianceDocKind) => (data: { performedDate: string; expirationDate: string; notes?: string; attachmentIds: string[] }) => {
    const actor = getCurrentActor();
    const previous = activeFor(kind);
    const next: ComplianceInspection[] = inspections.map((i) =>
      i.id === previous?.id ? { ...i, archived: true } : i
    );
    next.push({
      id: crypto.randomUUID(),
      kind,
      performedDate: data.performedDate,
      expirationDate: data.expirationDate,
      notes: data.notes,
      attachmentIds: data.attachmentIds,
      archived: false,
      createdAt: new Date().toISOString(),
      createdBy: actor ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl } : undefined,
    });
    onUpdate({ complianceInspections: next });

    // Log vehicle event for inspection renewal
    const actorName = actor?.snapshot.displayName || 'Unknown';
    writeVehicleEvent({
      vehicleId: vehicle.id,
      action: 'compliance.renewed',
      metadata: {
        unit: vehicle.unitNumber,
        document: complianceDocLabel(kind),
        detail: `${complianceDocLabel(kind)} · Performed ${format(new Date(data.performedDate), 'PP')} · Expires ${format(new Date(data.expirationDate), 'PP')}`,
        performedDate: data.performedDate,
        expirationDate: data.expirationDate,
        fileCount: String(data.attachmentIds.length),
        actor: actorName,
      },
    });

    setRenewingKind(null);
  };

  return (
    <div className="space-y-4">
      {/* Per-document renewal tracking (DOT / registration / insurance) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {status.documents.map((doc) => {
          const docTone = complianceTone(doc.kind);
          return (
            <div
              key={doc.docKind}
              className={cn('rounded-lg border p-3 flex flex-col gap-1.5', docTone.cls)}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold">{doc.documentLabel}</span>
                <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', docTone.dot)} />
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-base tabular-nums font-semibold">
                  {doc.daysRemaining !== null ? `${doc.daysRemaining}d` : '—'}
                </span>
                <span className="text-[10px] opacity-80">{doc.label}</span>
              </div>
              {doc.active && (
                <div className="text-[10px] opacity-70">
                  Expires {format(new Date(doc.active.expirationDate), 'PP')}
                </div>
              )}
              <Button
                size="sm"
                variant={doc.active ? 'outline' : 'default'}
                className="mt-1 h-7 text-[11px]"
                onClick={() => setRenewingKind(doc.docKind)}
              >
                <Plus className="h-3 w-3 mr-1" />
                {doc.active ? 'Renew' : 'Add record'}
              </Button>
            </div>
          );
        })}
      </div>

      {/* Active inspection card */}
      <div className={cn('rounded-lg border p-4', tone.cls)}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4" />
            <h3 className="text-sm font-semibold">Active Inspection</h3>
            <span className={cn('text-[10px] px-2 py-0.5 rounded-full border capitalize', tone.cls)}>{status.kind}</span>
          </div>
          <Button
            size="sm"
            onClick={() => setRenewingKind((active?.kind as ComplianceDocKind) || 'dot')}
          >
            <Plus className="h-3.5 w-3.5 mr-1" /> Renew {active ? complianceDocLabel(active.kind) : 'Inspection'}
          </Button>
        </div>

        {!active ? (
          <div className="mt-4 text-center py-6">
            <ShieldCheck className="h-6 w-6 mx-auto opacity-40 mb-2" />
            <p className="text-xs opacity-80">No compliance document on file yet. Add the DOT, registration or insurance record above.</p>
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-3">
            <DateField
              label="Performed"
              value={active.performedDate}
              onChange={(d) => d && updateActive({ performedDate: d })}
            />
            <DateField
              label="Expires"
              value={active.expirationDate}
              onChange={(d) => d && updateActive({ expirationDate: d })}
            />
            <div>
              <div className="text-[10px] uppercase tracking-wider opacity-80 font-medium">Days Remaining</div>
              <div className="mt-1 h-9 flex items-center font-mono text-lg tabular-nums">
                {status.daysRemaining !== null ? status.daysRemaining : '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider opacity-80 font-medium">Status</div>
              <div className="mt-1 h-9 flex items-center capitalize text-sm font-medium">{status.label}</div>
            </div>
            <div className="sm:col-span-4">
              <div className="text-[10px] uppercase tracking-wider opacity-80 font-medium">Notes</div>
              <Textarea
                defaultValue={active.notes || ''}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v !== (active.notes || '')) updateActive({ notes: v || undefined });
                }}
                className="mt-1 min-h-[60px] bg-background/50"
                placeholder="Inspector, location, findings…"
              />
            </div>
            {active.attachmentIds.length > 0 && (
              <div className="sm:col-span-4">
                <div className="text-[10px] uppercase tracking-wider opacity-80 font-medium mb-1.5 flex items-center gap-1">
                  <Paperclip className="h-3 w-3" /> Inspection Files ({active.attachmentIds.length})
                </div>
                <ComplianceFileChips vehicle={vehicle} ids={active.attachmentIds} onOpen={onOpenLightbox} />
              </div>
            )}
          </div>
        )}
      </div>

      {/* History */}
      {archived.length > 0 && (
        <div className="rounded-lg border border-border">
          <div className="px-4 py-2 border-b border-border flex items-center gap-2">
            <Archive className="h-3.5 w-3.5 text-muted-foreground" />
            <h4 className="text-xs uppercase tracking-wider text-muted-foreground font-medium">Past Inspections ({archived.length})</h4>
          </div>
          <ul className="divide-y divide-border">
            {archived.map((i) => (
              <li key={i.id} className="px-4 py-2 flex items-center justify-between text-xs">
                <div className="flex items-center gap-3">
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground/60">{complianceDocLabel(i.kind)}</span>
                  <span className="font-mono text-muted-foreground">{format(new Date(i.performedDate), 'PP')}</span>
                  <span className="text-muted-foreground">→</span>
                  <span className="font-mono text-muted-foreground">{format(new Date(i.expirationDate), 'PP')}</span>
                </div>
                <span className="text-[10px] text-muted-foreground">{i.attachmentIds.length} file{i.attachmentIds.length === 1 ? '' : 's'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {renewingKind && (
        <RenewInspectionDialog
          vehicle={vehicle}
          kind={renewingKind}
          onCancel={() => setRenewingKind(null)}
          onSubmit={renewSubmit(renewingKind)}
        />
      )}
    </div>
  );
}

function ComplianceFileChips({
  vehicle, ids, onOpen,
}: { vehicle: Vehicle; ids: string[]; onOpen: (url: string, type: 'image' | 'video', name?: string) => void }) {
  const files = (vehicle.attachments || []).filter((a) => ids.includes(a.id));
  if (!files.length) return <p className="text-[11px] opacity-70">Files no longer available.</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {files.map((f) => (
        <button
          key={f.id}
          onClick={() => (f.type === 'image' || f.type === 'video') ? onOpen(f.url, f.type, f.name) : window.open(f.url, '_blank')}
          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border bg-background/50 hover:bg-background text-[11px] max-w-[200px]"
          title={f.name}
        >
          <Paperclip className="h-3 w-3 shrink-0" />
          <span className="truncate">{f.name}</span>
        </button>
      ))}
    </div>
  );
}

function RenewInspectionDialog({
  vehicle, kind = 'dot', onCancel, onSubmit,
}: {
  vehicle: Vehicle;
  kind?: ComplianceDocKind;
  onCancel: () => void;
  onSubmit: (d: { performedDate: string; expirationDate: string; notes?: string; attachmentIds: string[] }) => void;
}) {
  const { updateVehicle, writeVehicleEvent } = useFleet();
  const today = new Date().toISOString();
  const [performed, setPerformed] = useState(today);
  const [expires, setExpires] = useState(defaultExpirationFor(today));
  const [touchedExp, setTouchedExp] = useState(false);
  const [notes, setNotes] = useState('');
  const [attachmentIds, setAttachmentIds] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const attsRef = useRef<VehicleAttachment[]>(vehicle.attachments || []);

  const { pendingUploads, upload: runUpload, uploading } = usePremiumUploads({
    scope: 'vehicles',
    ownerId: vehicle.id,
    onUploaded: async (u) => {
      const id = crypto.randomUUID();
      const att: VehicleAttachment = {
        id,
        name: u.name,
        url: u.url,
        storagePath: u.path,
        type: u.type,
        createdAt: new Date().toISOString(),
        category: 'compliance',
      };
      const next = [...attsRef.current, att];
      attsRef.current = next;
      updateVehicle({ ...vehicle, attachments: next });
      setAttachmentIds((prev) => [...prev, id]);
      try {
        await supabase.from('attachments').insert({
          entity_type: 'vehicle',
          entity_id: vehicle.id,
          name: u.name,
          url: u.url,
          storage_path: u.path,
          file_type: u.type,
        });
        // Log vehicle event for compliance file upload
        writeVehicleEvent({
          vehicleId: vehicle.id,
          action: 'compliance.file_uploaded',
          field: 'attachments',
          newValue: u.name,
          metadata: {
            unit: vehicle.unitNumber,
            fileName: u.name,
            category: 'compliance',
            attachmentId: id,
          },
        });
      } catch (err) { console.error('attachment metadata insert failed', err); }
    },
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/70 backdrop-blur-sm p-4" onClick={onCancel}>
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 mb-3">
          <ShieldCheck className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold">Renew {complianceDocLabel(kind)}</h3>
        </div>
        <p className="text-[11px] text-muted-foreground mb-4">The previous {complianceDocLabel(kind)} record will be archived automatically.</p>

        <div className="grid grid-cols-2 gap-3">
          <DateField
            label="Performed"
            value={performed}
            onChange={(d) => {
              if (!d) return;
              setPerformed(d);
              if (!touchedExp) setExpires(defaultExpirationFor(d));
            }}
          />
          <DateField
            label="Expires"
            value={expires}
            onChange={(d) => { if (d) { setExpires(d); setTouchedExp(true); } }}
          />
        </div>

        <div className="mt-3">
          <label className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Notes</label>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 min-h-[60px]" placeholder="Optional…" />
        </div>

        <div className="mt-3">
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Attachments</label>
            <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={uploading}>
              <Plus className="h-3 w-3 mr-1" />{uploading ? `Uploading ${pendingUploads.length}…` : 'Add files'}
            </Button>
            <input
              ref={fileRef}
              type="file"
              multiple
              className="hidden"
              accept="image/*,application/pdf"
              onChange={(e) => {
                const list = e.target.files ? Array.from(e.target.files) : [];
                if (fileRef.current) fileRef.current.value = '';
                if (list.length) runUpload(list);
              }}
            />
          </div>
          <UploadingRows uploads={pendingUploads} className="mb-2" />
          {attachmentIds.length > 0 && (
            <p className="text-[11px] text-muted-foreground">{attachmentIds.length} file{attachmentIds.length === 1 ? '' : 's'} attached</p>
          )}
        </div>

        <div className="flex justify-end gap-2 mt-5">
          <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
          <Button
            size="sm"
            disabled={uploading}
            onClick={() => onSubmit({ performedDate: performed, expirationDate: expires, notes: notes.trim() || undefined, attachmentIds })}
          >
            Save Inspection
          </Button>
        </div>
      </div>
    </div>
  );
}

/* -------------------- FILES -------------------- */

function FilesPanel({ vehicle, onOpenLightbox }: { vehicle: Vehicle; onOpenLightbox: (url: string, type: 'image' | 'video', name?: string) => void }) {
  const { updateVehicle } = useFleet();
  const files = vehicle.attachments || [];
  return (
    <VehicleFilesGroup
      vehicle={vehicle}
      visibleFiles={files}
      onChange={(next) => updateVehicle({ ...vehicle, attachments: next })}
      onOpenLightbox={onOpenLightbox}
      compact
    />
  );
}

/* -------------------- HISTORY -------------------- */

interface HistoryEvent {
  ts: number;
  icon: React.ReactNode;
  title: string;
  detail?: string;
  actor?: string;
}

function HistoryPanel({ vehicle }: { vehicle: Vehicle }) {
  const { state } = useFleet();
  const vehicleEvents = useMemo(
    () => state.vehicleEvents.filter((e) => e.vehicleId === vehicle.id).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [state.vehicleEvents, vehicle.id]
  );

  const actionMeta: Record<string, { icon: React.ReactNode; label: (e: VehicleEvent) => string; detail?: (e: VehicleEvent) => string | undefined }> = {
    'mileage.updated': {
      icon: <Wrench className="h-3.5 w-3.5 text-sky-500" />,
      label: () => 'Mileage updated',
      detail: (e) => [e.previousValue ? `${e.previousValue} mi` : '', e.newValue ? `${e.newValue} mi` : ''].filter(Boolean).join(' → ') || undefined,
    },
    'mileage.date_updated': {
      icon: <Wrench className="h-3.5 w-3.5 text-sky-500" />,
      label: () => 'Mileage date updated',
      detail: (e) => [e.previousValue, e.newValue].filter(Boolean).join(' → ') || undefined,
    },
    'maintenance.oil_change_logged': {
      icon: <Wrench className="h-3.5 w-3.5 text-amber-500" />,
      label: () => 'Oil change logged',
      detail: (e) => [e.previousValue, e.newValue].filter(Boolean).join(' → ') || undefined,
    },
    'maintenance.oil_type_updated': {
      icon: <Wrench className="h-3.5 w-3.5 text-amber-500" />,
      label: () => 'Oil type changed',
      detail: (e) => [e.previousValue, e.newValue].filter(Boolean).join(' → ') || undefined,
    },
    'maintenance.interval_updated': {
      icon: <Wrench className="h-3.5 w-3.5 text-amber-500" />,
      label: () => 'Oil change interval changed',
      detail: (e) => [e.previousValue ? `${e.previousValue} mi` : '', e.newValue ? `${e.newValue} mi` : ''].filter(Boolean).join(' → ') || undefined,
    },
    'maintenance.enabled': {
      icon: <Wrench className="h-3.5 w-3.5 text-emerald-500" />,
      label: () => 'Maintenance tracking enabled',
    },
    'maintenance.disabled': {
      icon: <Wrench className="h-3.5 w-3.5 text-muted-foreground" />,
      label: () => 'Maintenance tracking disabled',
    },
    'compliance.performed_date_updated': {
      icon: <ShieldCheck className="h-3.5 w-3.5 text-primary" />,
      label: () => 'Inspection performed date updated',
      detail: (e) => [e.previousValue, e.newValue].filter(Boolean).join(' → '),
    },
    'compliance.expiration_date_updated': {
      icon: <ShieldCheck className="h-3.5 w-3.5 text-primary" />,
      label: () => 'Inspection expiration date updated',
      detail: (e) => [e.previousValue, e.newValue].filter(Boolean).join(' → '),
    },
    'compliance.renewed': {
      icon: <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />,
      label: () => 'Inspection renewed',
      detail: (e) => e.metadata?.detail ? String(e.metadata.detail) : undefined,
    },
    'compliance.notes_updated': {
      icon: <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground" />,
      label: () => 'Inspection notes updated',
    },
    'compliance.file_uploaded': {
      icon: <Paperclip className="h-3.5 w-3.5 text-primary" />,
      label: (e) => `Compliance file uploaded: ${e.metadata?.fileName || e.newValue || ''}`,
      detail: (e) => e.metadata?.fileName ? String(e.metadata.fileName) : undefined,
    },
    'compliance.file_removed': {
      icon: <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />,
      label: (e) => `Compliance file removed: ${e.metadata?.fileName || e.newValue || ''}`,
    },
    'compliance.status_changed': {
      icon: <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />,
      label: (e) => `Compliance status: ${e.newValue || 'changed'}`,
      detail: (e) => [e.previousValue ? `Was: ${e.previousValue}` : '', e.newValue ? `Now: ${e.newValue}` : ''].filter(Boolean).join(', ') || undefined,
    },
  };

  const events = useMemo<HistoryEvent[]>(() => {
    const out: HistoryEvent[] = [];

    // Vehicle creation event (from vehicle data)
    if (vehicle.createdBy && vehicle.createdAt) {
      out.push({
        ts: new Date(vehicle.createdAt).getTime(),
        icon: <LayoutDashboard className="h-3.5 w-3.5 text-muted-foreground" />,
        title: 'Vehicle created',
        detail: `Created by ${vehicle.createdBy.displayName}`,
        actor: vehicle.createdBy.displayName,
      });
    }

    // Vehicle events from DB (authoritative audit trail)
    vehicleEvents.forEach((ev) => {
      const meta = actionMeta[ev.action];
      const actorName = ev.actorSnapshot?.displayName;
      out.push({
        ts: new Date(ev.createdAt).getTime(),
        icon: meta?.icon || <LayoutDashboard className="h-3.5 w-3.5 text-muted-foreground" />,
        title: meta?.label(ev) || ev.action.replace(/\./g, ' ').replace(/_/g, ' '),
        detail: meta?.detail ? meta.detail(ev) : [ev.field, ev.newValue ? `${ev.newValue}` : '', ev.previousValue ? `(was: ${ev.previousValue})` : ''].filter(Boolean).join(' ') || undefined,
        actor: actorName,
      });
    });

    // Compliance inspection history (from vehicle data)
    (vehicle.complianceInspections || []).forEach((i) => {
      // Skip if already covered by vehicle_events
      const hasEvent = vehicleEvents.some(
        (ev) => ev.action === 'compliance.renewed' && ev.createdAt === (i.createdAt || i.performedDate)
      );
      if (!hasEvent) {
        out.push({
          ts: new Date(i.createdAt || i.performedDate).getTime(),
          icon: <ShieldCheck className="h-3.5 w-3.5 text-primary" />,
          title: i.archived ? 'Inspection archived (renewed)' : 'Inspection recorded',
          detail: `Performed ${format(new Date(i.performedDate), 'PP')} · Expires ${format(new Date(i.expirationDate), 'PP')}`,
          actor: i.createdBy?.displayName,
        });
      }
    });

    // Plus derived events from vehicle fields (backward compat)
    if (vehicle.lastOilChangeDate && !vehicleEvents.some((ev) => ev.action === 'maintenance.oil_change_logged')) {
      out.push({
        ts: new Date(vehicle.lastOilChangeDate).getTime(),
        icon: <Wrench className="h-3.5 w-3.5 text-amber-500" />,
        title: 'Oil change logged',
        detail: vehicle.lastOilChangeMileage ? `performed at ${vehicle.lastOilChangeMileage.toLocaleString()} mi` : undefined,
        actor: vehicle.lastOilChangePerformedBy?.displayName,
      });
    }
    if (vehicle.currentMileageDate && !vehicleEvents.some((ev) => ev.action === 'mileage.updated' || ev.action === 'mileage.date_updated')) {
      out.push({
        ts: new Date(vehicle.currentMileageDate).getTime(),
        icon: <Wrench className="h-3.5 w-3.5 text-muted-foreground" />,
        title: 'Mileage updated',
        detail: vehicle.currentMileage ? `${vehicle.currentMileage.toLocaleString()} mi` : undefined,
        actor: vehicle.currentMileageUpdatedBy?.displayName,
      });
    }

    (vehicle.attachments || []).forEach((a) => {
      out.push({
        ts: new Date(a.createdAt).getTime(),
        icon: <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />,
        title: `File uploaded${a.category ? ` (${a.category})` : ''}`,
        detail: a.name,
        actor: a.uploadedBy?.displayName,
      });
    });

    const status = computeComplianceStatus(vehicle);
    if (status.kind === 'expired') {
      out.push({
        ts: status.active ? new Date(status.active.expirationDate).getTime() : Date.now(),
        icon: <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />,
        title: 'Compliance expired',
        detail: 'Renew inspection to restore compliance.',
      });
    }

    return out.sort((a, b) => b.ts - a.ts).slice(0, 50);
  }, [vehicle, vehicleEvents]);

  if (!events.length) {
    return <p className="text-xs text-muted-foreground text-center py-6">No activity yet.</p>;
  }

  return (
    <ol className="relative border-l border-border ml-2 space-y-3">
      {events.map((e, i) => (
        <li key={i} className="ml-4">
          <span className="absolute -left-[7px] flex h-3.5 w-3.5 items-center justify-center rounded-full bg-card border border-border">
            {e.icon}
          </span>
          <div className="text-xs font-medium text-foreground">{e.title}</div>
          {e.detail && <div className="text-[11px] text-muted-foreground">{e.detail}</div>}
          <div className="flex items-center gap-2 mt-0.5">
            {e.actor && (
              <span className="text-[10px] text-muted-foreground/70">by {e.actor}</span>
            )}
            <span className="text-[10px] text-muted-foreground/70">{format(new Date(e.ts), 'PP p')}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

/* -------------------- shared -------------------- */

function DateField({ label, value, onChange }: { label: string; value?: string; onChange: (iso: string | undefined) => void }) {
  const date = value ? new Date(value) : undefined;
  return (
    <div>
      <label className="text-[10px] uppercase tracking-wider opacity-80 font-medium flex items-center gap-1.5">
        <CalendarIcon className="h-3 w-3" /> {label}
      </label>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className={cn('mt-1 h-9 w-full justify-start text-left font-normal text-sm bg-background/50', !date && 'text-muted-foreground')}
          >
            <CalendarIcon className="h-3.5 w-3.5 mr-2 opacity-60" />
            {date ? format(date, 'PP') : <span>Pick a date</span>}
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
