import { UploadProgressBar } from "@/components/uploads/UploadProgressBar";
import { useState, useRef } from 'react';
import { Download, Pencil, Trash2, Check, X, RefreshCw, FileText, ExternalLink, AlertTriangle } from 'lucide-react';
import { openInNewTab, isLegacyUrl, triggerDownload, attachmentAlt } from '@/lib/fileUtils';
import { uploadFile, type StorageScope } from '@/lib/storage';

export interface AttachmentLike {
  id: string;
  name: string;
  url: string;
  storagePath?: string;
  type: 'image' | 'video' | 'file';
  description?: string;
}

interface AttachmentTileProps {
  attachment: AttachmentLike;
  onOpenLightbox?: (url: string, type: 'image' | 'video', name: string) => void;
  onRename?: (id: string, name: string) => void;
  onDelete?: (id: string) => void;
  onReplace?: (id: string, file: { name: string; url: string; type: 'image' | 'video' | 'file'; storagePath?: string }) => void;
  size?: 'sm' | 'md';
  /** Required for Supabase-backed replace. */
  scope?: StorageScope;
  ownerId?: string;
}

export function AttachmentTile({ attachment, onOpenLightbox, onRename, onDelete, onReplace, size = 'md', scope, ownerId }: AttachmentTileProps) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(attachment.name);
  const [confirmDel, setConfirmDel] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const legacy = isLegacyUrl(attachment.url);

  const handleClick = () => {
    if (legacy) {
      // Legacy data:/blob: URL — modern browsers block these. Force download.
      triggerDownload(attachment.url, attachment.name);
      return;
    }
    if (attachment.type === 'image' || attachment.type === 'video') {
      onOpenLightbox?.(attachment.url, attachment.type, attachment.name);
    } else {
      openInNewTab(attachment.url, attachment.name);
    }
  };

  const [replacing, setReplacing] = useState(false);
  const handleReplace = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f || !onReplace) return;
    if (!scope || !ownerId) {
      console.error('AttachmentTile.replace: scope/ownerId required for Supabase upload');
      return;
    }
    setReplacing(true);
    try {
      const u = await uploadFile(scope, ownerId, f);
      onReplace(attachment.id, { name: u.name, url: u.url, type: u.type, storagePath: u.path });
    } catch (err) {
      console.error('Replace failed', err);
    }
    setReplacing(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const previewH = size === 'sm' ? 'h-16' : 'h-24';
  const ext = attachment.name.split('.').pop()?.toUpperCase().slice(0, 4) || 'FILE';

  return (
    <div className="group relative rounded-md border border-border bg-card overflow-hidden flex flex-col">
      <button
        type="button"
        onClick={handleClick}
        aria-label={`Open ${attachment.name}`}
        className={`relative flex w-full cursor-pointer items-center justify-center bg-muted/40 ${previewH} overflow-hidden focus-visible:outline-none focus-visible:after:pointer-events-none focus-visible:after:absolute focus-visible:after:inset-0 focus-visible:after:z-10 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring`}
      >
        {attachment.type === 'image' && !legacy ? (
          <img src={attachment.url} alt={attachmentAlt(attachment.name)} className="w-full h-full object-cover" />
        ) : attachment.type === 'video' && !legacy ? (
          <video src={attachment.url} className="w-full h-full object-cover" />
        ) : (
          <div className="flex flex-col items-center gap-1">
            <FileText className="h-6 w-6 text-muted-foreground" />
            <span className="text-[11px] font-mono text-muted-foreground">{ext}</span>
          </div>
        )}
        {legacy && (
          <span title="Legacy file — please re-upload" className="absolute top-1 left-1 bg-amber-500/90 text-black rounded p-0.5">
            <AlertTriangle className="h-2.5 w-2.5" />
          </span>
        )}
      </button>
      <div className="px-2 py-1.5 text-[11px] flex items-center gap-1 min-h-[28px]">
        {editing ? (
          <>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              className="flex-1 bg-transparent border-b border-border focus:outline-none focus:border-primary"
              autoFocus
            />
            <button type="button" onClick={() => { onRename?.(attachment.id, name); setEditing(false); }} className="text-primary"><Check className="h-3 w-3" /></button>
            <button type="button" onClick={() => { setName(attachment.name); setEditing(false); }} className="text-muted-foreground"><X className="h-3 w-3" /></button>
          </>
        ) : (
          <span className="truncate flex-1 text-foreground" title={attachment.name}>{attachment.name}</span>
        )}
      </div>
      {attachment.description && !editing && (
        <p className="text-[11px] text-muted-foreground px-2 pb-1.5 truncate" title={attachment.description}>{attachment.description}</p>
      )}

      <div className="absolute top-1 right-1 flex gap-0.5">
        <button
          type="button"
          onClick={e => { e.stopPropagation(); handleClick(); }}
          className="bg-background/90 border border-border rounded p-1 hover:bg-accent"
          title={legacy ? 'Download (legacy file)' : 'Open'}
        >
          <ExternalLink className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={e => { e.stopPropagation(); triggerDownload(attachment.url, attachment.name); }}
          className="bg-background/90 border border-border rounded p-1 hover:bg-accent"
          title="Download"
        >
          <Download className="h-3 w-3" />
        </button>
        {onRename && (
          <button type="button" onClick={e => { e.stopPropagation(); setEditing(true); }} className="bg-background/90 border border-border rounded p-1 hover:bg-accent" title="Rename">
            <Pencil className="h-3 w-3" />
          </button>
        )}
        {onReplace && scope && ownerId && (
          <>
            <button type="button" onClick={e => { e.stopPropagation(); fileRef.current?.click(); }} className="bg-background/90 border border-border rounded p-1 hover:bg-accent" title="Replace">
              <RefreshCw className="h-3 w-3" />
            </button>
            <UploadProgressBar active={replacing} label="Replacing…" className="mt-1" />
        <input ref={fileRef} type="file" accept="*/*" className="hidden" onChange={handleReplace} />
          </>
        )}
        {onDelete && (
          <button
            type="button"
            onClick={e => { e.stopPropagation(); setConfirmDel(true); }}
            className="bg-background/90 border border-border rounded p-1 hover:bg-destructive/10 text-destructive"
            title="Delete"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        )}
      </div>

      {confirmDel && (
        <div className="absolute inset-0 bg-background/95 flex flex-col items-center justify-center gap-2 p-2 text-center">
          <p className="text-[11px]">Delete this file?</p>
          <div className="flex gap-1">
            <button type="button" onClick={() => { onDelete?.(attachment.id); setConfirmDel(false); }} className="text-[11px] px-2 py-0.5 rounded bg-destructive text-destructive-foreground">Delete</button>
            <button type="button" onClick={() => setConfirmDel(false)} className="text-[11px] px-2 py-0.5 rounded border border-border">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
