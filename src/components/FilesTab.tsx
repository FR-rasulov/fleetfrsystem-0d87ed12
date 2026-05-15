import { useFleet } from '@/store/FleetContext';
import { VehicleFilesGroup } from './VehicleFilesGroup';
import type { Vehicle, VehicleAttachment } from '@/types';

interface FilesTabProps {
  companyId: string;
  onOpenLightbox: (url: string, type: 'image' | 'video', name?: string) => void;
  /** Optional case-insensitive search across file name/description + unit/driver. */
  search?: string;
}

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

  const sorted = [...vehicles].sort((a, b) => {
    if (a.type === b.type) return a.unitNumber.localeCompare(b.unitNumber);
    return a.type === 'Trailer' ? 1 : -1;
  });

  const q = search.trim().toLowerCase();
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
