import { useState } from 'react';
import { format } from 'date-fns';
import { Reply, Pin, FileType2, FileText as FileTextIcon, Loader2, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { MessageMenu } from '@/components/MessageMenu';
import { getFileType, openInNewTab, triggerDownload } from '@/lib/fileUtils';
import { detectLang } from '@/lib/spellcheck';
import type { ActivityLogEntry, Attachment } from '@/types';

/**
 * Resolved attachment used inside a bubble. `status` allows showing an
 * uploading spinner overlay before the Supabase URL is final.
 */
export interface BubbleAttachment {
  id: string;
  url: string;
  name: string;
  mimeType?: string;
  status?: 'uploading' | 'done' | 'error';
}

interface MessageBubbleProps {
  log: ActivityLogEntry;
  /** Resolved attachments in display order (already filtered to valid ones). */
  attachments: BubbleAttachment[];
  replyTo?: ActivityLogEntry | null;
  searchQuery: string;
  onReply: (id: string) => void;
  onPin: (id: string) => void;
  onDelete: (id: string) => void;
  onUpdate: (log: ActivityLogEntry) => void;
  onScrollTo: (id: string) => void;
  /** Open media at a specific attachment id; gallery is built by parent. */
  onOpenMedia: (attachmentId: string) => void;
}

function Linkify({ children }: { children: string }) {
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const phoneRegex = /(\+?1?[-.\s]?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4})/g;
  const combined = new RegExp(`(${urlRegex.source})|(${phoneRegex.source})`, 'g');
  const parts: (string | JSX.Element)[] = [];
  let lastIndex = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = combined.exec(children)) !== null) {
    if (m.index > lastIndex) parts.push(children.slice(lastIndex, m.index));
    const text = m[0];
    if (m[1]) {
      parts.push(<a key={key++} href={text} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline break-all">{text}</a>);
    } else {
      parts.push(<a key={key++} href={`tel:${text.replace(/\D/g, '')}`} className="text-primary hover:underline">{text}</a>);
    }
    lastIndex = m.index + text.length;
  }
  if (lastIndex < children.length) parts.push(children.slice(lastIndex));
  return <>{parts}</>;
}

function highlight(text: string, q: string) {
  if (!q) return <Linkify>{text}</Linkify>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return <Linkify>{text}</Linkify>;
  return (
    <>{text.slice(0, idx)}<mark className="bg-primary/30 text-foreground rounded px-0.5">{text.slice(idx, idx + q.length)}</mark>{text.slice(idx + q.length)}</>
  );
}

/**
 * Telegram-style chat bubble. One bubble = optional caption + N attachments
 * arranged in a 1- or 2-column grid. Always right-aligned, max-w-[70%].
 */
export function MessageBubble({
  log, attachments, replyTo, searchQuery, onReply, onPin, onDelete, onUpdate, onScrollTo, onOpenMedia,
}: MessageBubbleProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(log.caption || log.message);
  const [confirmDel, setConfirmDel] = useState(false);

  const isNote = log.type === 'note';
  const isAttachment = log.type === 'attachment';
  const text = isNote ? log.message : (log.caption || '');
  const hasMedia = attachments.length > 0;

  const saveEdit = () => {
    const next = draft.trim();
    if (isNote) onUpdate({ ...log, message: next || log.message, editedAt: new Date().toISOString() });
    else onUpdate({ ...log, caption: next || undefined, editedAt: new Date().toISOString() });
    setEditing(false);
  };

  const handleAttClick = (a: BubbleAttachment) => {
    if (a.status === 'uploading') return;
    const kind = getFileType({ url: a.url, name: a.name, mimeType: a.mimeType });
    if (kind === 'image' || kind === 'video') onOpenMedia(a.id);
    else if (kind === 'pdf') openInNewTab(a.url, a.name);
    else triggerDownload(a.url, a.name);
  };

  // Telegram-style "Copy image" — fetches blob and writes to clipboard.
  const copyImageToClipboard = async (a: BubbleAttachment) => {
    try {
      const res = await fetch(a.url);
      const blob = await res.blob();
      const type = blob.type || 'image/png';
      // Some browsers only accept PNG via ClipboardItem.
      const finalBlob = type === 'image/png' ? blob : await (async () => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        const url = URL.createObjectURL(blob);
        await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = url; });
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext('2d')!.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        return await new Promise<Blob>((resolve) => canvas.toBlob(b => resolve(b!), 'image/png'));
      })();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': finalBlob })]);
      toast.success('Image copied');
    } catch (err) {
      console.error('copy image failed', err);
      toast.error('Failed to copy image');
    }
  };

  const cols = attachments.length === 1 ? 'grid-cols-1' : 'grid-cols-2';

  // First attachment used for primary menu actions (Open / Copy image / Download).
  const firstAtt = attachments[0];
  const firstKind = firstAtt ? getFileType({ url: firstAtt.url, name: firstAtt.name, mimeType: firstAtt.mimeType }) : null;
  const canCopyImage = firstKind === 'image' && firstAtt?.status !== 'uploading';

  return (
    <MessageMenu
      onReply={() => onReply(log.id)}
      onPin={() => onPin(log.id)}
      onEdit={isNote || isAttachment ? () => { setDraft(isNote ? log.message : (log.caption || '')); setEditing(true); } : undefined}
      onCopy={() => navigator.clipboard?.writeText(text || log.message).catch(() => {})}
      onCopyImage={canCopyImage ? () => copyImageToClipboard(firstAtt) : undefined}
      onOpen={firstAtt && firstAtt.status !== 'uploading' ? () => handleAttClick(firstAtt) : undefined}
      onDownload={firstAtt && firstAtt.status !== 'uploading' && firstKind !== 'image' ? () => triggerDownload(firstAtt.url, firstAtt.name) : undefined}
      onDelete={() => setConfirmDel(true)}
      pinned={log.pinned}
      canEdit={isNote || isAttachment}
      canDelete
    >
      <div
        className="flex justify-end px-2 py-1 w-full cursor-pointer"
        onDoubleClick={(e) => {
          // Don't hijack dbl-click on the editable caption (used to enter edit mode)
          const target = e.target as HTMLElement;
          if (target.closest('[data-edit-target="true"]') || editing) return;
          onReply(log.id);
          const el = document.getElementById(`msg-${log.id}`);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.classList.add('ring-2', 'ring-primary/60');
            setTimeout(() => el.classList.remove('ring-2', 'ring-primary/60'), 2000);
          }
        }}
      >
        <div
          id={`msg-${log.id}`}
          className={`group relative max-w-[70%] rounded-2xl bg-primary/10 border border-primary/15 px-3 py-2 [overflow-wrap:anywhere] transition-shadow ${log.pinned ? 'ring-1 ring-primary/40' : ''}`}
        >
          {replyTo && (
            <button
              onClick={() => onScrollTo(replyTo.id)}
              className="flex items-center gap-1.5 text-[11px] text-muted-foreground mb-1.5 hover:text-foreground transition-colors w-full"
            >
              <Reply className="h-3 w-3 rotate-180 shrink-0" />
              <span className="truncate border-l-2 border-primary/40 pl-1.5 text-left">
                {replyTo.message.slice(0, 80)}{replyTo.message.length > 80 ? '…' : ''}
              </span>
            </button>
          )}

          {log.pinned && (
            <div className="flex items-center gap-1 text-[10px] text-primary/80 mb-1">
              <Pin className="h-2.5 w-2.5" /> Pinned
            </div>
          )}

          {/* Attachments grid (above caption — Telegram style). Preview max 2; "+N more" overlay opens viewer. */}
          {hasMedia && (() => {
            const MAX = 2;
            const visible = attachments.slice(0, MAX);
            const extra = attachments.length - visible.length;
            const visCols = visible.length === 1 ? 'grid-cols-1' : 'grid-cols-2';
            return (
              <div className={`grid ${visCols} gap-1.5 ${(text || editing) ? 'mb-2' : ''}`}>
                {visible.map((a, i) => {
                  const kind = getFileType({ url: a.url, name: a.name, mimeType: a.mimeType });
                  const isUploading = a.status === 'uploading';
                  const showMoreOverlay = extra > 0 && i === visible.length - 1;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      disabled={isUploading}
                      onClick={() => handleAttClick(a)}
                      className="relative rounded-lg overflow-hidden border border-border bg-card text-left hover:border-primary/40 transition-colors disabled:cursor-not-allowed"
                    >
                      {kind === 'image' ? (
                        <img
                          src={a.url}
                          alt={a.name}
                          loading="lazy"
                          decoding="async"
                          className={`w-full h-32 object-cover ${isUploading ? 'opacity-60' : ''}`}
                          onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                        />
                      ) : kind === 'video' ? (
                        <video src={a.url} preload="metadata" className={`w-full h-32 object-cover ${isUploading ? 'opacity-60' : ''}`} />
                      ) : kind === 'pdf' ? (
                        <div className="flex items-center gap-2 p-3 bg-destructive/5 h-full min-h-[64px]">
                          <FileType2 className="h-7 w-7 text-destructive/80 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-medium truncate">{a.name}</p>
                            <p className="text-[10px] text-muted-foreground">PDF · open</p>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 p-3 bg-muted/30 h-full min-h-[64px]">
                          <FileTextIcon className="h-7 w-7 text-muted-foreground shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-medium truncate">{a.name}</p>
                            <p className="text-[10px] text-muted-foreground">File · download</p>
                          </div>
                        </div>
                      )}
                      {isUploading && (
                        <div className="absolute inset-0 flex items-center justify-center bg-background/40">
                          <Loader2 className="h-5 w-5 animate-spin text-primary" />
                        </div>
                      )}
                      {a.status === 'error' && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center bg-destructive/20 gap-1">
                          <AlertTriangle className="h-4 w-4 text-destructive" />
                          <span className="text-[10px] text-destructive">Upload failed</span>
                        </div>
                      )}
                      {showMoreOverlay && (
                        <div className="absolute inset-0 flex items-center justify-center bg-background/70 backdrop-blur-sm">
                          <span className="text-lg font-semibold text-foreground">+{extra}</span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })()}

          {/* Caption (below attachments — Telegram style). Click to edit inline. */}
          {(text || editing) && (
            editing ? (
              isNote ? (
                <Textarea
                  value={draft}
                  onChange={e => setDraft(e.target.value)}
                  className="min-h-[60px] text-sm"
                  autoFocus
                  spellCheck
                  autoCorrect="on"
                  autoCapitalize="on"
                  lang={detectLang(draft)}
                  onBlur={saveEdit}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(); }
                    else if (e.key === 'Escape') { e.preventDefault(); setDraft(log.message); setEditing(false); }
                  }}
                />
              ) : (
                <Textarea
                  value={draft}
                  onChange={e => setDraft(e.target.value)}
                  className="min-h-[60px] text-sm resize-none"
                  autoFocus
                  spellCheck
                  autoCorrect="on"
                  autoCapitalize="on"
                  lang={detectLang(draft)}
                  onBlur={saveEdit}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(); }
                    else if (e.key === 'Escape') { e.preventDefault(); setDraft(log.caption || ''); setEditing(false); }
                  }}
                />
              )
            ) : (
              text && (
                <p
                  data-edit-target="true"
                  className="text-sm leading-relaxed whitespace-pre-wrap cursor-text"
                  onDoubleClick={(e) => { e.stopPropagation(); setDraft(isNote ? log.message : (log.caption || '')); setEditing(true); }}
                  title="Double-click to edit"
                >
                  {highlight(text, searchQuery)}
                  {log.editedAt && <span className="text-[10px] text-muted-foreground/60 ml-1">(edited)</span>}
                </p>
              )
            )
          )}

          {/* Footer */}
          <div className="flex items-center justify-end gap-1.5 mt-1">
            <span className="text-[10px] text-muted-foreground/70">{format(new Date(log.createdAt), 'h:mm a')}</span>
          </div>

          {confirmDel && (
            <div className="flex items-center gap-2 text-xs bg-destructive/10 rounded px-2 py-1 mt-1">
              <AlertTriangle className="h-3 w-3 text-destructive" />
              <span className="text-destructive">Delete?</span>
              <button onClick={() => { onDelete(log.id); setConfirmDel(false); }} className="text-destructive font-medium hover:underline">Yes</button>
              <button onClick={() => setConfirmDel(false)} className="text-muted-foreground hover:text-foreground">No</button>
            </div>
          )}
        </div>
      </div>
    </MessageMenu>
  );
}
