import { useRef } from 'react';
import { FileText, Play, Plus } from 'lucide-react';
import { openInNewTab, triggerDownload, isLegacyUrl } from '@/lib/fileUtils';
import { uploadFile } from '@/lib/storage';
import type { VehicleAttachment } from '@/types';

interface FileStripProps {
  files: VehicleAttachment[];
  ownerId: string;
  scope: 'vehicles' | 'companies' | 'cases';
  onChange: (next: VehicleAttachment[]) => void;
  onOpenLightbox: (url: string, type: 'image' | 'video', name?: string) => void;
}

/**
 * Slim FILES column for the vehicle table.
 * Renders only [first thumbnail] + count badge + add button.
 * Full management lives in the Files tab — keep this row tight.
 */
export function FileStrip({ files, ownerId, scope, onChange, onOpenLightbox }: FileStripProps) {
  const addRef = useRef<HTMLInputElement>(null);

  const first = files[0];
  const remaining = Math.max(files.length - 1, 0);

  const handleAdd = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    const uploaded: VehicleAttachment[] = [];
    for (const file of Array.from(list)) {
      try {
        const u = await uploadFile(scope, ownerId, file);
        uploaded.push({
          id: crypto.randomUUID(),
          name: u.name,
          url: u.url,
          storagePath: u.path,
          type: u.type,
          createdAt: new Date().toISOString(),
        });
      } catch (err) {
        console.error('Upload failed', err);
      }
    }
    if (uploaded.length) onChange([...files, ...uploaded]);
    if (addRef.current) addRef.current.value = '';
  };

  const openFirst = () => {
    if (!first) return;
    if (isLegacyUrl(first.url)) { triggerDownload(first.url, first.name); return; }
    if (first.type === 'image' || first.type === 'video') onOpenLightbox(first.url, first.type, first.name);
    else openInNewTab(first.url, first.name);
  };

  return (
    <div className="flex items-center gap-1.5">
      {first ? (
        <button
          type="button"
          onClick={openFirst}
          className="relative w-9 h-9 rounded border border-border bg-muted/40 overflow-hidden flex-shrink-0"
          title={first.name}
        >
          {first.type === 'image' ? (
            <img src={first.url} alt={first.name} className="w-full h-full object-cover" />
          ) : first.type === 'video' ? (
            <div className="relative w-full h-full bg-black">
              <video src={first.url} className="w-full h-full object-cover opacity-70" />
              <Play className="absolute inset-0 m-auto h-3 w-3 text-white" fill="currentColor" />
            </div>
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <FileText className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
          )}
        </button>
      ) : null}
      {remaining > 0 && (
        <span className="text-[11px] text-muted-foreground font-medium">+{remaining}</span>
      )}
      <button
        type="button"
        onClick={() => addRef.current?.click()}
        title="Add file"
        className="w-9 h-9 rounded border border-dashed border-border bg-transparent hover:bg-accent/30 hover:border-foreground/30 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
      <input ref={addRef} type="file" multiple accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx" className="hidden" onChange={handleAdd} />
    </div>
  );
}
