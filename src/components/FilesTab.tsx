import { useEffect, useRef } from 'react';
import { Plus, Truck, Container } from 'lucide-react';
import { useFleet } from '@/store/FleetContext';
import { FileTile } from './FileTile';
import { uploadFile } from '@/lib/storage';
import { usePremiumUploads } from '@/hooks/usePremiumUploads';
import { UploadingRows } from '@/components/uploads/UploadingRows';
import { supabase } from '@/integrations/supabase/client';
import type { Vehicle, VehicleAttachment } from '@/types';

interface FilesTabProps {
  companyId: string;
  onOpenLightbox: (url: string, type: 'image' | 'video', name?: string) => void;
  /** Optional case-insensitive search across file name/description + unit/driver. */
  search?: string;
}

/**
 * Files tab — groups every file by vehicle for the company.
 * Mirrors the row layout from the Trucks/Trailers tabs but at full size.
 */
export function FilesTab({ companyId, onOpenLightbox, search = '' }: FilesTabProps) {
  const { state, updateVehicle } = useFleet();
  const vehicles = state.vehicles.filter(v => v.companyId === companyId);

  if (vehicles.length === 0) {
    return (
      <div className="surface-1 rounded-lg border border-border p-8 text-center">
        <p className="text-sm text-muted-foreground">No vehicles yet — add a truck or trailer to attach files.</p>
      </div>
    );
  }

  // Sort: trucks first, then trailers
  const sorted = [...vehicles].sort((a, b) => {
    if (a.type === b.type) return a.unitNumber.localeCompare(b.unitNumber);
    return a.type === 'Trailer' ? 1 : -1;
  });

  const q = search.trim().toLowerCase();

  // When searching, filter vehicles to only those that match (by metadata or any file).
  const visible = q
    ? sorted
        .map(v => {
          const matchVehicle =
            (v.unitNumber || '').toLowerCase().includes(q) ||
            (v.assignedDriver || '').toLowerCase().includes(q) ||
            (v.vin || '').toLowerCase().includes(q);
          const matchedFiles = (v.attachments || []).filter(a =>
            a.name.toLowerCase().includes(q) || (a.description || '').toLowerCase().includes(q)
          );
          if (matchVehicle) return { v, files: v.attachments || [] };
          if (matchedFiles.length > 0) return { v, files: matchedFiles };
          return null;
        })
        .filter((x): x is { v: Vehicle; files: VehicleAttachment[] } => x !== null)
    : sorted.map(v => ({ v, files: v.attachments || [] }));

  if (visible.length === 0) {
    return (
      <div className="surface-1 rounded-lg border border-border p-8 text-center">
        <p className="text-sm text-muted-foreground">No files match your search.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {visible.map(({ v, files }) => (
        <VehicleFilesGroup
          key={v.id}
          vehicle={v}
          visibleFiles={files}
          onChange={(next) => updateVehicle({ ...v, attachments: next })}
          onOpenLightbox={onOpenLightbox}
        />
      ))}
    </div>
  );
}

function VehicleFilesGroup({
  vehicle, visibleFiles, onChange, onOpenLightbox,
}: {
  vehicle: Vehicle;
  visibleFiles: VehicleAttachment[];
  onChange: (next: VehicleAttachment[]) => void;
  onOpenLightbox: (url: string, type: 'image' | 'video', name?: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const allFiles = vehicle.attachments || [];
  const Icon = vehicle.type === 'Trailer' ? Container : Truck;

  // Ref tracks the LATEST committed attachments so concurrent onUploaded callbacks
  // don't overwrite each other with stale closure data (multi-upload regression fix).
  const attachmentsRef = useRef<VehicleAttachment[]>(allFiles);
  useEffect(() => { attachmentsRef.current = vehicle.attachments || []; }, [vehicle.attachments]);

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
    // Snapshot FileList before resetting input.value (otherwise FileList is emptied).
    const list = e.target.files ? Array.from(e.target.files) : [];
    if (inputRef.current) inputRef.current.value = '';
    if (!list.length) return;
    await runUpload(list);
  };

  return (
    <div className="surface-1 rounded-lg border border-border">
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
      <div className="p-3">
        <UploadingRows uploads={pendingUploads} className="mb-3" />
        {visibleFiles.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-4">No files</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
            {visibleFiles.map(f => (
              <FileTile
                key={f.id}
                file={f}
                ownerId={vehicle.id}
                scope="vehicles"
                onUpdate={(next) => onChange(allFiles.map(x => x.id === next.id ? next : x))}
                onDelete={() => onChange(allFiles.filter(x => x.id !== f.id))}
                onOpenLightbox={onOpenLightbox}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
