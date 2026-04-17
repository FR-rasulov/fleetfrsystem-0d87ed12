import { useState, useRef } from 'react';
import { Download, Pencil, Trash2, Check, X, RefreshCw, FileText, ExternalLink } from 'lucide-react';
import { fileToDataUrl, detectFileType, openInNewTab } from '@/lib/fileUtils';

export interface AttachmentLike {
  id: string;
  name: string;
  url: string;
  type: 'image' | 'video' | 'file';
  description?: string;
}

interface AttachmentTileProps {
  attachment: AttachmentLike;
  onOpenLightbox?: (url: string, type: 'image' | 'video', name: string) => void;
  onRename?: (id: string, name: string) => void;
  onDelete?: (id: string) => void;
  onReplace?: (id: string, file: { name: string; url: string; type: 'image' | 'video' | 'file' }) => void;
  size?: 'sm' | 'md';
}

export function AttachmentTile({ attachment, onOpenLightbox, onRename, onDelete, onReplace, size = 'md' }: AttachmentTileProps) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(attachment.name);
  const [confirmDel, setConfirmDel] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleClick = () => {
    if (attachment.type === 'image' || attachment.type === 'video') {
      onOpenLightbox?.(attachment.url, attachment.type, attachment.name);
    } else {
      openInNewTab(attachment.url, attachment.name);
    }
  };

  const handleReplace = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f || !onReplace) return;
    const url = await fileToDataUrl(f);
    onReplace(attachment.id, { name: f.name, url, type: detectFileType(f) });
    if (fileRef.current) fileRef.current.value = '';
  };

  const previewH = size === 'sm' ? 'h-16' : 'h-24';
  const ext = attachment.name.split('.').pop()?.toUpperCase().slice(0, 4) || 'FILE';

  return (
    <div className="group relative rounded-md border border-border bg-card overflow-hidden flex flex-col">
      <div onClick={handleClick} className={`cursor-pointer ${previewH} flex items-center justify-center bg-muted/40 overflow-hidden relative`}>
        {attachment.type === 'image' ? (
          <img src={attachment.url} alt={attachment.name} className="w-full h-full object-cover" />
        ) : attachment.type === 'video' ? (
          <video src={attachment.url} className="w-full h-full object-cover" />
        ) : (
          <div className="flex flex-col items-center gap-1">
            <FileText className="h-6 w-6 text-muted-foreground" />
            <span className="text-[9px] font-mono text-muted-foreground">{ext}</span>
          </div>
        )}
      </div>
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
        <p className="text-[10px] text-muted-foreground px-2 pb-1.5 truncate" title={attachment.description}>{attachment.description}</p>
      )}

      {/* hover actions */}
      <div className="absolute top-1 right-1 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          type="button"
          onClick={e => { e.stopPropagation(); handleClick(); }}
          className="bg-background/90 border border-border rounded p-1 hover:bg-accent"
          title="Open"
        >
          <ExternalLink className="h-3 w-3" />
        </button>
        <a
          href={attachment.url}
          download={attachment.name}
          onClick={e => e.stopPropagation()}
          className="bg-background/90 border border-border rounded p-1 hover:bg-accent"
          title="Download"
        >
          <Download className="h-3 w-3" />
        </a>
        {onRename && (
          <button type="button" onClick={e => { e.stopPropagation(); setEditing(true); }} className="bg-background/90 border border-border rounded p-1 hover:bg-accent" title="Rename">
            <Pencil className="h-3 w-3" />
          </button>
        )}
        {onReplace && (
          <>
            <button type="button" onClick={e => { e.stopPropagation(); fileRef.current?.click(); }} className="bg-background/90 border border-border rounded p-1 hover:bg-accent" title="Replace">
              <RefreshCw className="h-3 w-3" />
            </button>
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              onChange={handleReplace}
            />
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
