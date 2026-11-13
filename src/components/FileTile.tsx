import { UploadProgressBar } from "@/components/uploads/UploadProgressBar";
import { useRef, useState } from 'react';
import { FileText, Play, Download, Pencil, RefreshCw, Trash2, ExternalLink, Check, X, FileType2 } from 'lucide-react';
import { openInNewTab, triggerDownload, isLegacyUrl, getFileType, attachmentAlt } from '@/lib/fileUtils';
import { uploadFile } from '@/lib/storage';
import { UploaderAttribution } from '@/components/common/UploaderAttribution';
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
 * Premium file tile.
 * Visual hierarchy:
 *   • Description = primary (semibold, larger)
 *   • Filename    = secondary (muted, truncated)
 * Falls back to "No description" placeholder so every tile reads consistently.
 *
 * Open behavior:
 *   • image/video → lightbox
 *   • other (PDF etc.) → window.open in new tab (Supabase public URL)
 *   • Download is a SEPARATE explicit action — Open never downloads.
 */
export function FileTile({ file, ownerId, scope, onUpdate, onDelete, onOpenLightbox }: FileTileProps) {
  const [editing, setEditing] = useState<'name' | 'desc' | null>(null);
  const [draft, setDraft] = useState('');
  const replaceRef = useRef<HTMLInputElement>(null);
  const legacy = isLegacyUrl(file.url);
  // URL-based kind is the source of truth — never trust legacy `file.type`
  // alone, since old records may have 'file' for everything.
  const kind = getFileType(file.url || file.name);

  const open = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (legacy) { triggerDownload(file.url, file.name); return; }
    if (kind === 'image' || kind === 'video') onOpenLightbox(file.url, kind, file.name);
    else if (kind === 'pdf') openInNewTab(file.url, file.name);
    else triggerDownload(file.url, file.name);
  };

  const ext = (file.name.split('.').pop() || 'FILE').toUpperCase().slice(0, 5);

  const [replacing, setReplacing] = useState(false);
  const handleReplace = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setReplacing(true);
    try {
      const u = await uploadFile(scope, ownerId, f);
      onUpdate({ ...file, name: u.name, url: u.url, storagePath: u.path, type: u.type });
    } catch (err) {
      console.error('Replace failed', err);
    }
    setReplacing(false);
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

  const hasDesc = !!file.description?.trim();

  return (
    <div className="group relative rounded-lg border border-border bg-card overflow-hidden flex flex-col hover:border-foreground/20 transition-colors">
      <button
        type="button"
        onClick={open}
        className="block w-full h-28 bg-muted/40 overflow-hidden relative"
        title={`Open ${file.name}`}
      >
        {kind === 'image' && !legacy ? (
          <img
            src={file.url}
            alt={attachmentAlt(file.name)}
            loading="lazy"
            className="w-full h-full object-cover"
            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
          />
        ) : kind === 'video' && !legacy ? (
          <div className="relative w-full h-full bg-black">
            <video src={file.url} className="w-full h-full object-cover opacity-80" preload="metadata" />
            <Play className="absolute inset-0 m-auto h-6 w-6 text-white drop-shadow" fill="currentColor" />
          </div>
        ) : kind === 'pdf' ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1 bg-destructive/5">
            <FileType2 className="h-7 w-7 text-destructive/80" />
            <span className="text-[10px] font-mono text-destructive/80">PDF</span>
          </div>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1">
            <FileText className="h-7 w-7 text-muted-foreground" />
            <span className="text-[10px] font-mono text-muted-foreground/80">{ext}</span>
          </div>
        )}
      </button>

      {/* Body — DESCRIPTION primary, FILENAME secondary */}
      <div className="px-2.5 py-2 flex flex-col gap-0.5 min-h-[52px]">
        {editing === 'desc' ? (
          <div className="flex items-center gap-1">
            <input
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditing(null); }}
              placeholder="Description…"
              className="flex-1 bg-transparent border-b border-border focus:outline-none focus:border-primary text-[13px] font-semibold text-foreground"
            />
            <button onClick={saveEdit} className="text-primary"><Check className="h-3 w-3" /></button>
            <button onClick={() => setEditing(null)} className="text-muted-foreground"><X className="h-3 w-3" /></button>
          </div>
        ) : (
          <button
            onClick={() => startEdit('desc')}
            className={`text-left truncate transition-colors hover:text-primary text-[13px] leading-tight ${
              hasDesc ? 'font-semibold text-foreground' : 'font-normal text-muted-foreground/60 italic'
            }`}
            title={file.description || 'Add description'}
          >
            {file.description || 'No description'}
          </button>
        )}
        {editing === 'name' ? (
          <div className="flex items-center gap-1">
            <input
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditing(null); }}
              className="flex-1 bg-transparent border-b border-border focus:outline-none focus:border-primary text-[10px] text-muted-foreground"
            />
            <button onClick={saveEdit} className="text-primary"><Check className="h-3 w-3" /></button>
            <button onClick={() => setEditing(null)} className="text-muted-foreground"><X className="h-3 w-3" /></button>
          </div>
        ) : (
          <button
            onClick={() => startEdit('name')}
            className="text-left text-[10px] text-muted-foreground hover:text-foreground transition-colors truncate font-mono"
            title={file.name}
          >
            {file.name}
          </button>
        )}
      </div>

      {/* Uploader attribution */}
      {file.uploadedBy && (
        <div className="px-2.5 pb-1">
          <UploaderAttribution actor={file.uploadedBy} uploadedAt={file.createdAt} />
        </div>
      )}

      {/* Hover actions */}
      <div className="absolute top-1.5 right-1.5 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
        <button onClick={open} title="Open" className="bg-background/90 border border-border rounded p-1 hover:bg-accent">
          <ExternalLink className="h-3 w-3" />
        </button>
        <button onClick={() => triggerDownload(file.url, file.name)} title="Download" className="bg-background/90 border border-border rounded p-1 hover:bg-accent">
          <Download className="h-3 w-3" />
        </button>
        <button onClick={() => startEdit('desc')} title="Edit description" className="bg-background/90 border border-border rounded p-1 hover:bg-accent">
          <Pencil className="h-3 w-3" />
        </button>
        <button onClick={() => replaceRef.current?.click()} title="Replace" className="bg-background/90 border border-border rounded p-1 hover:bg-accent">
          <RefreshCw className="h-3 w-3" />
        </button>
        <button onClick={onDelete} title="Delete" className="bg-background/90 border border-border rounded p-1 hover:bg-destructive/10 text-destructive">
          <Trash2 className="h-3 w-3" />
        </button>
        <UploadProgressBar active={replacing} label="Replacing…" className="mt-1" />
        <input ref={replaceRef} type="file" accept="*/*" className="hidden" onChange={handleReplace} />
      </div>
    </div>
  );
}
