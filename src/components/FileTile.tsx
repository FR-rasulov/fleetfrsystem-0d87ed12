import { useRef, useState } from 'react';
import { FileText, Play, Download, Pencil, RefreshCw, Trash2, ExternalLink, Check, X } from 'lucide-react';
import { openInNewTab, triggerDownload, isLegacyUrl } from '@/lib/fileUtils';
import { uploadFile } from '@/lib/storage';
import type { VehicleAttachment } from '@/types';

interface FileTileProps {
  file: VehicleAttachment;
  ownerId: string;
  scope: 'vehicles' | 'companies' | 'cases';
  onUpdate: (next: VehicleAttachment) => void;
  onDelete: () => void;
  onOpenLightbox: (url: string, type: 'image' | 'video', name?: string) => void;
}

/**
 * Full file tile with visible name + description + hover actions.
 * Used in the Files tab (NOT inside the vehicle table row).
 */
export function FileTile({ file, ownerId, scope, onUpdate, onDelete, onOpenLightbox }: FileTileProps) {
  const [editing, setEditing] = useState<'name' | 'desc' | null>(null);
  const [draft, setDraft] = useState('');
  const replaceRef = useRef<HTMLInputElement>(null);
  const legacy = isLegacyUrl(file.url);

  const open = () => {
    if (legacy) { triggerDownload(file.url, file.name); return; }
    if (file.type === 'image' || file.type === 'video') onOpenLightbox(file.url, file.type, file.name);
    else openInNewTab(file.url, file.name);
  };

  const ext = (file.name.split('.').pop() || 'FILE').toUpperCase().slice(0, 5);

  const handleReplace = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const u = await uploadFile(scope, ownerId, f);
      onUpdate({ ...file, name: u.name, url: u.url, storagePath: u.path, type: u.type });
    } catch (err) {
      console.error('Replace failed', err);
    }
    if (replaceRef.current) replaceRef.current.value = '';
  };

  const startEdit = (which: 'name' | 'desc') => {
    setDraft(which === 'name' ? file.name : (file.description || ''));
    setEditing(which);
  };

  const saveEdit = () => {
    if (editing === 'name' && draft.trim()) onUpdate({ ...file, name: draft.trim() });
    if (editing === 'desc') onUpdate({ ...file, description: draft.trim() || undefined });
    setEditing(null);
  };

  return (
    <div className="group relative rounded-md border border-border bg-card overflow-hidden flex flex-col">
      <button
        type="button"
        onClick={open}
        className="block w-full h-24 bg-muted/40 overflow-hidden relative"
        title={`Open ${file.name}`}
      >
        {file.type === 'image' ? (
          <img src={file.url} alt={file.name} className="w-full h-full object-cover" />
        ) : file.type === 'video' ? (
          <div className="relative w-full h-full bg-black">
            <video src={file.url} className="w-full h-full object-cover opacity-80" />
            <Play className="absolute inset-0 m-auto h-6 w-6 text-white drop-shadow" fill="currentColor" />
          </div>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1">
            <FileText className="h-7 w-7 text-muted-foreground" />
            <span className="text-[10px] font-mono text-muted-foreground/80">{ext}</span>
          </div>
        )}
      </button>

      {/* Body: name + description */}
      <div className="px-2 py-1.5 text-[11px] flex flex-col gap-0.5 min-h-[44px]">
        {editing === 'name' ? (
          <div className="flex items-center gap-1">
            <input
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditing(null); }}
              className="flex-1 bg-transparent border-b border-border focus:outline-none focus:border-primary text-foreground"
            />
            <button onClick={saveEdit} className="text-primary"><Check className="h-3 w-3" /></button>
            <button onClick={() => setEditing(null)} className="text-muted-foreground"><X className="h-3 w-3" /></button>
          </div>
        ) : (
          <button onClick={() => startEdit('name')} className="text-left truncate text-foreground hover:text-primary transition-colors" title={file.name}>
            {file.name}
          </button>
        )}
        {editing === 'desc' ? (
          <div className="flex items-center gap-1">
            <input
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditing(null); }}
              placeholder="Description…"
              className="flex-1 bg-transparent border-b border-border focus:outline-none focus:border-primary text-[10px]"
            />
            <button onClick={saveEdit} className="text-primary"><Check className="h-3 w-3" /></button>
            <button onClick={() => setEditing(null)} className="text-muted-foreground"><X className="h-3 w-3" /></button>
          </div>
        ) : (
          <button
            onClick={() => startEdit('desc')}
            className="text-left text-[10px] text-muted-foreground hover:text-foreground transition-colors truncate"
            title={file.description || 'Add description…'}
          >
            {file.description || <span className="italic text-muted-foreground/60">add description</span>}
          </button>
        )}
      </div>

      {/* Hover actions */}
      <div className="absolute top-1 right-1 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
        <button onClick={open} title="Open" className="bg-background/90 border border-border rounded p-1 hover:bg-accent">
          <ExternalLink className="h-3 w-3" />
        </button>
        <button onClick={() => triggerDownload(file.url, file.name)} title="Download" className="bg-background/90 border border-border rounded p-1 hover:bg-accent">
          <Download className="h-3 w-3" />
        </button>
        <button onClick={() => startEdit('name')} title="Rename" className="bg-background/90 border border-border rounded p-1 hover:bg-accent">
          <Pencil className="h-3 w-3" />
        </button>
        <button onClick={() => replaceRef.current?.click()} title="Replace" className="bg-background/90 border border-border rounded p-1 hover:bg-accent">
          <RefreshCw className="h-3 w-3" />
        </button>
        <button onClick={onDelete} title="Delete" className="bg-background/90 border border-border rounded p-1 hover:bg-destructive/10 text-destructive">
          <Trash2 className="h-3 w-3" />
        </button>
        <input ref={replaceRef} type="file" className="hidden" onChange={handleReplace} />
      </div>
    </div>
  );
}
