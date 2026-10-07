import { EmptyState } from '@/components/common/EmptyState';
import { FileText } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Plus, Truck, Container } from 'lucide-react';
import { FileTile } from './FileTile';
import { usePremiumUploads } from '@/hooks/usePremiumUploads';
import { UploadingRows } from '@/components/uploads/UploadingRows';
import { supabase } from '@/integrations/supabase/client';
import { getCurrentActor, logActivity } from '@/lib/activity';
import type { Vehicle, VehicleAttachment } from '@/types';

interface Props {
  vehicle: Vehicle;
  visibleFiles: VehicleAttachment[];
  onChange: (next: VehicleAttachment[]) => void;
  onOpenLightbox: (url: string, type: 'image' | 'video', name?: string) => void;
  /** Hide the unit header when embedding inside a vehicle-scoped tab. */
  compact?: boolean;
  /** Default category to apply to newly uploaded files. */
  defaultCategory?: VehicleAttachment['category'];
}

/**
 * Premium per-vehicle attachment grid with multi-upload + persistence.
 * Reused by the company Files tab and the in-row vehicle Files / Compliance tabs.
 */
export function VehicleFilesGroup({
  vehicle, visibleFiles, onChange, onOpenLightbox, compact, defaultCategory,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const allFiles = vehicle.attachments || [];
  const Icon = vehicle.type === 'Trailer' ? Container : Truck;

  // Latest committed snapshot to keep concurrent onUploaded callbacks consistent.
  const attachmentsRef = useRef<VehicleAttachment[]>(allFiles);
  useEffect(() => { attachmentsRef.current = vehicle.attachments || []; }, [vehicle.attachments]);

  const { pendingUploads, upload: runUpload, uploading } = usePremiumUploads({
    scope: 'vehicles',
    ownerId: vehicle.id,
    onUploaded: async (u) => {
      const id = crypto.randomUUID();
      const actor = getCurrentActor();
      const att: VehicleAttachment = {
        id,
        name: u.name,
        url: u.url,
        storagePath: u.path,
        type: u.type,
        createdAt: new Date().toISOString(),
        ...(defaultCategory ? { category: defaultCategory } : {}),
        ...(actor?.snapshot ? { uploadedBy: actor.snapshot } : {}),
      };
      const next = [...attachmentsRef.current, att];
      attachmentsRef.current = next;
      onChange(next);
      try {
        await supabase.from('attachments').insert({
          entity_type: 'vehicle',
          entity_id: vehicle.id,
          name: u.name,
          url: u.url,
          storage_path: u.path,
          file_type: u.type,
        });
      } catch (err) {
        console.error('attachment metadata insert failed', err);
      }
    },
  });

  const handleAdd = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files ? Array.from(e.target.files) : [];
    if (inputRef.current) inputRef.current.value = '';
    if (!list.length) return;
    await runUpload(list);
  };

  return (
    <div className="surface-1 rounded-lg border border-border">
      {!compact && (
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-border">
          <div className="flex items-center gap-2 min-w-0">
            <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{vehicle.type === 'Trailer' ? 'Trailer' : 'Truck'}</span>
            <span className="text-sm font-mono font-semibold text-foreground">Unit {vehicle.unitNumber}</span>
            {vehicle.assignedDriver && vehicle.type !== 'Trailer' && (
              <span className="text-xs text-muted-foreground truncate">— {vehicle.assignedDriver}</span>
            )}
            <span className="text-[10px] text-muted-foreground/70 ml-1">({visibleFiles.length}{visibleFiles.length !== allFiles.length ? `/${allFiles.length}` : ''})</span>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 px-2 py-1 rounded border border-border hover:bg-accent transition-colors"
          >
            <Plus className="h-3 w-3" /> {uploading ? `Uploading ${pendingUploads.length}…` : 'Add file'}
          </button>
          <input ref={inputRef} type="file" multiple className="hidden" onChange={handleAdd} accept="*/*" />
        </div>
      )}
      {compact && (
        <div className="flex items-center justify-between px-3 py-2 border-b border-border">
          <span className="text-[11px] uppercase tracking-wider text-muted-foreground">{visibleFiles.length} file{visibleFiles.length === 1 ? '' : 's'}</span>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 px-2 py-1 rounded border border-border hover:bg-accent transition-colors"
          >
            <Plus className="h-3 w-3" /> {uploading ? `Uploading ${pendingUploads.length}…` : 'Add file'}
          </button>
          <input ref={inputRef} type="file" multiple className="hidden" onChange={handleAdd} accept="*/*" />
        </div>
      )}
      <div className="p-3">
        <UploadingRows uploads={pendingUploads} className="mb-3" />
        {visibleFiles.length === 0 ? (
          <EmptyState
            compact
            icon={FileText}
            title="No files for this vehicle yet"
            description="Add photos, registration or inspection papers."
            actionLabel="Upload files"
            onAction={() => inputRef.current?.click()}
          />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
            {visibleFiles.map(f => (
              <FileTile
                key={f.id}
                file={f}
                ownerId={vehicle.id}
                scope="vehicles"
                onUpdate={(next) => onChange(allFiles.map(x => x.id === next.id ? next : x))}
                onDelete={() => {
                  logActivity({ action: "file.deleted", entityType: "vehicle", entityId: vehicle.id, metadata: { fileName: f.name, fileType: f.type } });
                  onChange(allFiles.filter(x => x.id !== f.id));
                }}
                onOpenLightbox={onOpenLightbox}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
