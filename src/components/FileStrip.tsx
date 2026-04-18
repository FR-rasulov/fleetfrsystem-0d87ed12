import { useRef } from 'react';
import { FileText, Play, Plus, Download, Pencil, RefreshCw, Trash2, ExternalLink } from 'lucide-react';
import { openInNewTab } from '@/lib/fileUtils';
import { uploadFile } from '@/lib/storage';
import type { VehicleAttachment } from '@/types';

interface FileStripProps {
  files: VehicleAttachment[];
  ownerId: string;
  scope: 'vehicles' | 'companies' | 'cases';
  max?: number;
  onChange: (next: VehicleAttachment[]) => void;
  onOpenLightbox: (url: string, type: 'image' | 'video', name?: string) => void;
}

/**
 * Inline thumbnail strip: shows up to N file thumbnails plus an "add" tile.
 * Hover any tile for open / download / rename / replace / delete actions.
 */
export function FileStrip({ files, ownerId, scope, max = 3, onChange, onOpenLightbox }: FileStripProps) {
  const addRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const replaceTargetId = useRef<string | null>(null);

  const visible = files.slice(0, max);
  const overflow = files.length - visible.length;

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

  const handleReplace = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const id = replaceTargetId.current;
    if (!file || !id) return;
    try {
      const u = await uploadFile(scope, ownerId, file);
      onChange(files.map(f => f.id === id ? { ...f, name: u.name, url: u.url, storagePath: u.path, type: u.type } : f));
    } catch (err) {
      console.error('Replace failed', err);
    }
    replaceTargetId.current = null;
    if (replaceRef.current) replaceRef.current.value = '';
  };

  const onClick = (f: VehicleAttachment) => {
    if (f.type === 'image' || f.type === 'video') onOpenLightbox(f.url, f.type, f.name);
    else openInNewTab(f.url, f.name);
  };

  const rename = (f: VehicleAttachment) => {
    const next = window.prompt('Rename file', f.name);
    if (next && next.trim()) {
      onChange(files.map(x => x.id === f.id ? { ...x, name: next.trim() } : x));
    }
  };

  const remove = (f: VehicleAttachment) => {
    if (!window.confirm(`Delete "${f.name}"?`)) return;
    onChange(files.filter(x => x.id !== f.id));
  };

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {visible.map(f => (
        <div
          key={f.id}
          className="group/tile relative w-12 h-12 rounded border border-border bg-muted/40 overflow-hidden flex-shrink-0"
          title={f.name}
        >
          <button onClick={() => onClick(f)} className="block w-full h-full">
            {f.type === 'image' ? (
              <img src={f.url} alt={f.name} className="w-full h-full object-cover" />
            ) : f.type === 'video' ? (
              <div className="relative w-full h-full bg-black">
                <video src={f.url} className="w-full h-full object-cover opacity-70" />
                <Play className="absolute inset-0 m-auto h-4 w-4 text-white drop-shadow" fill="currentColor" />
              </div>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-0.5">
                <FileText className="h-4 w-4 text-muted-foreground" />
                <span className="text-[8px] font-mono text-muted-foreground/70 leading-none">
                  {(f.name.split('.').pop() || 'FILE').toUpperCase().slice(0, 4)}
                </span>
              </div>
            )}
          </button>
          {/* Hover actions */}
          <div className="absolute inset-0 bg-background/85 opacity-0 group-hover/tile:opacity-100 transition-opacity flex items-center justify-center gap-0.5">
            <button onClick={() => onClick(f)} title="Open" className="p-0.5 hover:text-primary"><ExternalLink className="h-3 w-3" /></button>
            <a href={f.url} download={f.name} title="Download" className="p-0.5 hover:text-primary"><Download className="h-3 w-3" /></a>
            <button onClick={() => rename(f)} title="Rename" className="p-0.5 hover:text-primary"><Pencil className="h-3 w-3" /></button>
            <button onClick={() => { replaceTargetId.current = f.id; replaceRef.current?.click(); }} title="Replace" className="p-0.5 hover:text-primary"><RefreshCw className="h-3 w-3" /></button>
            <button onClick={() => remove(f)} title="Delete" className="p-0.5 hover:text-destructive"><Trash2 className="h-3 w-3" /></button>
          </div>
        </div>
      ))}
      {overflow > 0 && (
        <div className="w-12 h-12 rounded border border-border bg-muted/30 flex items-center justify-center text-[11px] text-muted-foreground font-medium">
          +{overflow}
        </div>
      )}
      <button
        type="button"
        onClick={() => addRef.current?.click()}
        title="Add file"
        className="w-12 h-12 rounded border border-dashed border-border bg-transparent hover:bg-accent/30 hover:border-foreground/30 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
      >
        <Plus className="h-4 w-4" />
      </button>
      <input ref={addRef} type="file" multiple accept="image/*,video/*,.pdf,.doc,.docx" className="hidden" onChange={handleAdd} />
      <input ref={replaceRef} type="file" accept="image/*,video/*,.pdf,.doc,.docx" className="hidden" onChange={handleReplace} />
    </div>
  );
}
