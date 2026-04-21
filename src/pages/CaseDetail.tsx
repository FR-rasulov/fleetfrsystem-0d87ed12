import { useParams, useNavigate } from 'react-router-dom';
import { useFleet } from '@/store/FleetContext';
import { useState, useRef, useMemo, useCallback, useEffect } from 'react';
import { format } from 'date-fns';
import {
  ArrowLeft, Send, DollarSign, Paperclip, Trash2, MapPin, Reply, Pencil,
  Check, X, Phone, StickyNote, Pin, Search, AlertTriangle, Loader2
} from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { ActivityLogEntry } from '@/types';
import { getFileType, openInNewTab, triggerDownload } from '@/lib/fileUtils';
import { uploadFile } from '@/lib/storage';
import { FileType2, FileText as FileTextIcon } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { MessageBubble, type BubbleAttachment } from '@/components/MessageBubble';
import { LightboxGallery, type LightboxItem } from '@/components/LightboxGallery';

/* ── Linkify (used by service stop / address fields) ── */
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

/* ── Inline Editable Field ── */
function InlineEdit({ value, onSave, className = '', type = 'text' }: { value: string; onSave: (v: string) => void; className?: string; type?: string }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  if (!editing) {
    return (
      <span
        onClick={() => { setDraft(value); setEditing(true); }}
        className={`cursor-pointer hover:bg-accent/50 rounded px-1 -mx-1 transition-colors ${className}`}
        title="Click to edit"
      >
        {value || <span className="text-muted-foreground italic">—</span>}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1">
      <Input
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') { onSave(draft); setEditing(false); }
          if (e.key === 'Escape') setEditing(false);
        }}
        autoFocus
        className="h-7 text-sm w-auto min-w-[80px]"
        type={type}
      />
      <button onClick={() => { onSave(draft); setEditing(false); }} className="text-primary hover:text-primary/80"><Check className="h-3.5 w-3.5" /></button>
      <button onClick={() => setEditing(false)} className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
    </span>
  );
}

/* ── Inline Select Edit ── */
function InlineSelectEdit({ value, options, onSave, renderValue }: { value: string; options: { id: string; label: string }[]; onSave: (v: string) => void; renderValue?: React.ReactNode }) {
  const [editing, setEditing] = useState(false);

  if (!editing) {
    return (
      <span onClick={() => setEditing(true)} className="cursor-pointer hover:bg-accent/50 rounded px-1 -mx-1 transition-colors" title="Click to edit">
        {renderValue || value || <span className="text-muted-foreground italic">—</span>}
      </span>
    );
  }

  return (
    <Select value={value} onValueChange={v => { onSave(v); setEditing(false); }}>
      <SelectTrigger className="h-7 text-sm w-auto min-w-[120px]" autoFocus>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(o => <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

/* ── Inline system log row (status changes, case created) ── */
function SystemLog({ log }: { log: ActivityLogEntry }) {
  return (
    <div id={`msg-${log.id}`} className="flex items-center gap-2 py-1 px-3">
      <div className="h-1 w-1 rounded-full bg-muted-foreground/40" />
      <p className="text-[11px] text-muted-foreground/60 flex-1">{log.message}</p>
      <span className="text-[10px] text-muted-foreground/40">{format(new Date(log.createdAt), 'h:mm a')}</span>
    </div>
  );
}

/* ── Payment / service-stop bubble (right-aligned, distinct color) ── */
function MetaBubble({ log, searchQuery }: { log: ActivityLogEntry; searchQuery: string }) {
  const isPayment = log.type === 'payment';
  const md = log.metadata;
  const hl = (s: string) => {
    if (!searchQuery) return <Linkify>{s}</Linkify>;
    const idx = s.toLowerCase().indexOf(searchQuery.toLowerCase());
    if (idx === -1) return <Linkify>{s}</Linkify>;
    return <>{s.slice(0, idx)}<mark className="bg-primary/30 text-foreground rounded px-0.5">{s.slice(idx, idx + searchQuery.length)}</mark>{s.slice(idx + searchQuery.length)}</>;
  };
  return (
    <div className="flex justify-end px-2 py-1">
      <div
        id={`msg-${log.id}`}
        className={`max-w-[70%] rounded-2xl px-3 py-2 border ${isPayment ? 'bg-emerald-500/10 border-emerald-500/25' : 'bg-violet-500/10 border-violet-500/25'} [overflow-wrap:anywhere]`}
      >
        {isPayment ? (
          <>
            <div className="flex items-center gap-2 mb-0.5">
              <DollarSign className="h-3.5 w-3.5 text-emerald-500" />
              <span className="text-[10px] font-medium text-emerald-500/80 uppercase tracking-wider">Payment</span>
            </div>
            <p className="text-sm">{hl(log.message)}</p>
          </>
        ) : md ? (
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 text-violet-500" />
              <span className="text-sm font-medium">{hl(md.shopName || '')}</span>
            </div>
            <p className="text-xs text-muted-foreground pl-5"><Linkify>{md.address || ''}</Linkify></p>
            {md.phone && (
              <p className="text-xs text-muted-foreground pl-5 flex items-center gap-1">
                <Phone className="h-3 w-3" /><Linkify>{md.phone}</Linkify>
              </p>
            )}
            {md.note && (
              <p className="text-xs text-muted-foreground pl-5 flex items-center gap-1"><StickyNote className="h-3 w-3" />{hl(md.note)}</p>
            )}
          </div>
        ) : null}
        <div className="flex items-center justify-end gap-1.5 mt-1">
          <span className="text-[10px] text-muted-foreground/70">{format(new Date(log.createdAt), 'h:mm a')}</span>
        </div>
      </div>
    </div>
  );
}


  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const phoneRegex = /(\+?1?[-.\s]?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4})/g;
  const combined = new RegExp(`(${urlRegex.source})|(${phoneRegex.source})`, 'g');

  const parts: (string | JSX.Element)[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = combined.exec(children)) !== null) {
    if (match.index > lastIndex) parts.push(children.slice(lastIndex, match.index));
    const text = match[0];
    if (match[1]) {
      parts.push(
        <a
          key={key++}
          href={text}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary hover:underline break-all"
        >
          {text}
        </a>
      );
    } else {
      const digits = text.replace(/\D/g, '');
      parts.push(
        <a key={key++} href={`tel:${digits}`} className="text-primary hover:underline">
          {text}
        </a>
      );
    }
    lastIndex = match.index + text.length;
  }
  if (lastIndex < children.length) parts.push(children.slice(lastIndex));

  return <>{parts}</>;
}

/* ── Inline Editable Field ── */
function InlineEdit({ value, onSave, className = '', type = 'text' }: { value: string; onSave: (v: string) => void; className?: string; type?: string }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  if (!editing) {
    return (
      <span
        onClick={() => { setDraft(value); setEditing(true); }}
        className={`cursor-pointer hover:bg-accent/50 rounded px-1 -mx-1 transition-colors ${className}`}
        title="Click to edit"
      >
        {value || <span className="text-muted-foreground italic">—</span>}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1">
      <Input
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') { onSave(draft); setEditing(false); }
          if (e.key === 'Escape') setEditing(false);
        }}
        autoFocus
        className="h-7 text-sm w-auto min-w-[80px]"
        type={type}
      />
      <button onClick={() => { onSave(draft); setEditing(false); }} className="text-primary hover:text-primary/80"><Check className="h-3.5 w-3.5" /></button>
      <button onClick={() => setEditing(false)} className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
    </span>
  );
}

/* ── Inline Select Edit ── */
function InlineSelectEdit({ value, options, onSave, renderValue }: { value: string; options: { id: string; label: string }[]; onSave: (v: string) => void; renderValue?: React.ReactNode }) {
  const [editing, setEditing] = useState(false);

  if (!editing) {
    return (
      <span onClick={() => setEditing(true)} className="cursor-pointer hover:bg-accent/50 rounded px-1 -mx-1 transition-colors" title="Click to edit">
        {renderValue || value || <span className="text-muted-foreground italic">—</span>}
      </span>
    );
  }

  return (
    <Select value={value} onValueChange={v => { onSave(v); setEditing(false); }}>
      <SelectTrigger className="h-7 text-sm w-auto min-w-[120px]" autoFocus>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(o => <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

/* ── Lightbox ── */
function Lightbox({ url, type, onClose }: { url: string; type: 'image' | 'video'; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 bg-background/90 flex items-center justify-center" onClick={onClose}>
      <button className="absolute top-4 right-4 text-foreground" onClick={onClose}><X className="h-6 w-6" /></button>
      {type === 'image' ? (
        <img src={url} alt="" className="max-w-[90vw] max-h-[90vh] rounded-lg" onClick={e => e.stopPropagation()} />
      ) : (
        <video src={url} controls className="max-w-[90vw] max-h-[90vh] rounded-lg" onClick={e => e.stopPropagation()} />
      )}
    </div>
  );
}

/* ── Delete Confirmation ── */
function ConfirmDelete({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="flex items-center gap-2 text-xs bg-destructive/10 rounded px-2 py-1 mt-1">
      <AlertTriangle className="h-3 w-3 text-destructive" />
      <span className="text-destructive">Delete?</span>
      <button onClick={onConfirm} className="text-destructive font-medium hover:underline">Yes</button>
      <button onClick={onCancel} className="text-muted-foreground hover:text-foreground">No</button>
    </div>
  );
}

/* ── Timeline Message Component ── */
function TimelineMessage({
  log, logs, caseData, payments, onReply, onDelete, onPin, onUpdate, onScrollTo, searchQuery, onOpenLightbox
}: {
  log: ActivityLogEntry;
  logs: ActivityLogEntry[];
  caseData: any;
  payments: any[];
  onReply: (id: string) => void;
  onDelete: (id: string) => void;
  onPin: (id: string) => void;
  onUpdate: (log: ActivityLogEntry) => void;
  onScrollTo: (id: string) => void;
  searchQuery: string;
  onOpenLightbox: (url: string, type: 'image' | 'video') => void;
}) {
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(log.message);

  const replyTo = log.replyToId ? logs.find(l => l.id === log.replyToId) : null;
  const att = log.attachmentId ? caseData.attachments.find((a: any) => a.id === log.attachmentId) : null;
  const isSystem = log.type === 'status_change' || log.type === 'created';
  const isNote = log.type === 'note';
  const isPayment = log.type === 'payment';
  const isServiceStop = log.type === 'service_stop';
  const isAttachment = log.type === 'attachment';

  const highlightMatch = (text: string) => {
    if (!searchQuery) return <Linkify>{text}</Linkify>;
    const idx = text.toLowerCase().indexOf(searchQuery.toLowerCase());
    if (idx === -1) return <Linkify>{text}</Linkify>;
    return (
      <>{text.slice(0, idx)}<mark className="bg-primary/30 text-foreground rounded px-0.5">{text.slice(idx, idx + searchQuery.length)}</mark>{text.slice(idx + searchQuery.length)}</>
    );
  };

  const handleSaveEdit = () => {
    if (editDraft.trim()) {
      onUpdate({ ...log, message: editDraft.trim(), editedAt: new Date().toISOString() });
    }
    setEditing(false);
  };

  // System logs: minimal
  if (isSystem) {
    return (
      <div id={`msg-${log.id}`} className="flex items-center gap-2 py-1 px-3">
        <div className="h-1 w-1 rounded-full bg-muted-foreground/40" />
        <p className="text-[11px] text-muted-foreground/60 flex-1">{highlightMatch(log.message)}</p>
        <span className="text-[10px] text-muted-foreground/40">{format(new Date(log.createdAt), 'h:mm a')}</span>
      </div>
    );
  }

  const copyText = () => {
    let text = log.message;
    if (isAttachment && log.caption) text = log.caption;
    if (isServiceStop && log.metadata) {
      text = [log.metadata.shopName, log.metadata.address, log.metadata.phone, log.metadata.note]
        .filter(Boolean).join('\n');
    }
    navigator.clipboard?.writeText(text).catch(() => {});
  };

  return (
    <MessageMenu
      onReply={() => onReply(log.id)}
      onPin={() => onPin(log.id)}
      onEdit={(isNote || (isAttachment && log.caption)) ? () => { setEditDraft(isNote ? log.message : (log.caption || '')); setEditing(true); } : undefined}
      onCopy={copyText}
      onDelete={!isSystem ? () => setShowConfirmDelete(true) : undefined}
      pinned={log.pinned}
      canEdit={isNote || (isAttachment && !!log.caption)}
      canDelete={!isSystem}
    >
      <div
        id={`msg-${log.id}`}
        className={`group relative px-3 py-2 rounded-lg transition-colors hover:bg-accent/30 max-w-[70%] [overflow-wrap:anywhere] [word-break:break-word] ${log.pinned ? 'ring-1 ring-primary/20 bg-primary/5' : ''}`}
      >
        {/* Reply reference */}
        {replyTo && (
          <button
            onClick={() => onScrollTo(replyTo.id)}
            className="flex items-center gap-1.5 text-[11px] text-muted-foreground mb-1.5 hover:text-foreground transition-colors"
          >
            <Reply className="h-3 w-3 rotate-180" />
            <span className="truncate max-w-[300px] border-l-2 border-primary/30 pl-1.5">
              {replyTo.message.slice(0, 80)}{replyTo.message.length > 80 ? '…' : ''}
            </span>
          </button>
        )}

        {/* Pin badge */}
        {log.pinned && (
          <div className="flex items-center gap-1 text-[10px] text-primary/70 mb-1">
            <Pin className="h-2.5 w-2.5" /> Pinned
          </div>
        )}

        {/* Content by type */}
        {isNote && (
          <div>
            {editing ? (
              <div className="space-y-2">
                <Textarea value={editDraft} onChange={e => setEditDraft(e.target.value)} className="min-h-[60px] text-sm" autoFocus />
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(false)} className="h-6 text-xs">Cancel</Button>
                  <Button size="sm" onClick={handleSaveEdit} className="h-6 text-xs">Save</Button>
                </div>
              </div>
            ) : (
              <p className="text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{highlightMatch(log.message)}</p>
            )}
            {log.editedAt && !editing && <span className="text-[10px] text-muted-foreground/50 ml-1">(edited)</span>}
          </div>
        )}

        {isAttachment && (
          <div>
            {att ? (() => {
              const kind = getFileType(att.url || att.name);
              const handleAttClick = () => {
                if (kind === 'image' || kind === 'video') onOpenLightbox(att.url, kind);
                else if (kind === 'pdf') openInNewTab(att.url, att.name);
                else triggerDownload(att.url, att.name);
              };
              return (
                <div className="space-y-1.5">
                  <div
                    className="rounded-lg border border-border overflow-hidden cursor-pointer max-w-[320px] hover:border-primary/30 transition-colors"
                    onClick={handleAttClick}
                  >
                    {kind === 'image' ? (
                      <img src={att.url} alt={att.name} loading="lazy" className="w-full max-h-[240px] object-cover" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
                    ) : kind === 'video' ? (
                      <video src={att.url} preload="metadata" className="w-full max-h-[240px] object-cover" />
                    ) : kind === 'pdf' ? (
                      <div className="flex items-center gap-3 p-3 bg-destructive/5">
                        <FileType2 className="h-8 w-8 text-destructive/80 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{att.name}</p>
                          <p className="text-[11px] text-muted-foreground">PDF · click to open</p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3 p-3 bg-muted/30">
                        <FileTextIcon className="h-8 w-8 text-muted-foreground shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{att.name}</p>
                          <p className="text-[11px] text-muted-foreground">File · click to download</p>
                        </div>
                      </div>
                    )}
                  </div>
                  {log.caption ? (
                    editing ? (
                      <div className="space-y-2">
                        <Input value={editDraft} onChange={e => setEditDraft(e.target.value)} className="h-7 text-sm" autoFocus />
                        <div className="flex gap-1">
                          <Button size="sm" variant="ghost" onClick={() => setEditing(false)} className="h-6 text-xs">Cancel</Button>
                          <Button size="sm" onClick={() => { onUpdate({ ...log, caption: editDraft.trim() }); setEditing(false); }} className="h-6 text-xs">Save</Button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{highlightMatch(log.caption)}{log.editedAt && <span className="text-[10px] text-muted-foreground/50 ml-1">(edited)</span>}</p>
                    )
                  ) : (
                    <p className="text-xs text-muted-foreground/60 flex items-center gap-1"><ImageIcon className="h-3 w-3" />{att.name}</p>
                  )}
                </div>
              );
            })() : (
              <p className="text-xs text-muted-foreground italic">{highlightMatch(log.message)}</p>
            )}
          </div>
        )}

        {isPayment && (
          <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 max-w-[280px]">
            <div className="flex items-center gap-2 mb-0.5">
              <DollarSign className="h-3.5 w-3.5 text-emerald-500" />
              <span className="text-xs font-medium text-emerald-500/80 uppercase tracking-wider">Payment</span>
            </div>
            <p className="text-sm">{highlightMatch(log.message)}</p>
          </div>
        )}

        {isServiceStop && log.metadata && (
          <div className="rounded-lg border border-violet-500/20 bg-violet-500/5 px-3 py-2 max-w-[320px] space-y-1 [overflow-wrap:anywhere]">
            <div className="flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 text-violet-500" />
              <span className="text-sm font-medium">{highlightMatch(log.metadata.shopName || '')}</span>
            </div>
            <p className="text-xs text-muted-foreground pl-5">
              <Linkify>{log.metadata.address || ''}</Linkify>
            </p>
            {log.metadata.phone && (
              <p className="text-xs text-muted-foreground pl-5 flex items-center gap-1">
                <Phone className="h-3 w-3" />
                <Linkify>{log.metadata.phone}</Linkify>
              </p>
            )}
            {log.metadata.note && (
              <p className="text-xs text-muted-foreground pl-5 flex items-center gap-1"><StickyNote className="h-3 w-3" />{highlightMatch(log.metadata.note)}</p>
            )}
          </div>
        )}

        {/* Footer: time only — full actions live in the right-click / long-press menu */}
        <div className="flex items-center gap-1.5 mt-1">
          <span className="text-[11px] text-muted-foreground/60">{format(new Date(log.createdAt), 'MMM d, h:mm a')}</span>
        </div>

        {showConfirmDelete && (
          <ConfirmDelete onConfirm={() => { onDelete(log.id); setShowConfirmDelete(false); }} onCancel={() => setShowConfirmDelete(false)} />
        )}
      </div>
    </MessageMenu>
  );
}

export default function CaseDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { state, updateCase, updateCaseStatus, addNote, addPayment, updatePayment, deletePayment, addAttachment, deleteAttachment, addServiceStop, updateLog, deleteLog, togglePinLog, deleteCase } = useFleet();
  const [showDeleteCase, setShowDeleteCase] = useState(false);
  const [note, setNote] = useState('');
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('');
  const [showPayment, setShowPayment] = useState(false);
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [editPayAmount, setEditPayAmount] = useState('');
  const [editPayMethod, setEditPayMethod] = useState('');
  const [showServiceStop, setShowServiceStop] = useState(false);
  const [stopShopName, setStopShopName] = useState('');
  const [stopAddress, setStopAddress] = useState('');
  const [stopPhone, setStopPhone] = useState('');
  const [stopNote, setStopNote] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [caption, setCaption] = useState('');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [lightbox, setLightbox] = useState<{ url: string; type: 'image' | 'video' } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const wasNearBottomRef = useRef(true);

  const caseData = state.cases.find(c => c.id === id);
  const logsForAutoScroll = state.activityLog.filter(l => l.caseId === id);

  // Track scroll position so we know if user is near bottom BEFORE new messages arrive
  useEffect(() => {
    const el = timelineRef.current;
    if (!el) return;
    const onScroll = () => {
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
      wasNearBottomRef.current = distance < 100;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  // Auto-scroll to newest message ONLY if user was already near bottom
  useEffect(() => {
    const el = timelineRef.current;
    if (!el) return;
    if (wasNearBottomRef.current) {
      // Defer to after paint so layout includes the new message
      requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight;
      });
    }
  }, [logsForAutoScroll.length]);

  if (!caseData) return <div className="p-8 text-center text-muted-foreground">Case not found</div>;

  const company = state.companies.find(c => c.id === caseData.companyId);
  const vehicle = state.vehicles.find(v => v.id === caseData.vehicleId);
  const agent = state.agents.find(a => a.id === caseData.agentId);
  const status = state.statuses.find(s => s.id === caseData.statusId);
  const logs = state.activityLog.filter(l => l.caseId === caseData.id);
  const payments = state.payments.filter(p => p.caseId === caseData.id);
  const isFinal = status?.isFinal || false;
  const paymentMethods = state.dropdowns.paymentMethods;
  const categories = state.dropdowns.categories;
  const parties = state.dropdowns.responsibleParties;

  const pinnedLogs = useMemo(() => logs.filter(l => l.pinned), [logs]);
  const reversedLogs = useMemo(() => [...logs].reverse(), [logs]);
  const filteredLogs = useMemo(() => {
    if (!searchQuery) return reversedLogs;
    const q = searchQuery.toLowerCase();
    return reversedLogs.filter(l =>
      l.message.toLowerCase().includes(q) ||
      l.caption?.toLowerCase().includes(q) ||
      l.metadata?.shopName?.toLowerCase().includes(q) ||
      l.metadata?.address?.toLowerCase().includes(q) ||
      l.metadata?.note?.toLowerCase().includes(q)
    );
  }, [reversedLogs, searchQuery]);

  const updateField = (field: string, value: string | undefined) => {
    updateCase({ ...caseData, [field]: value });
  };

  const handleNote = () => {
    if (!note.trim()) return;
    addNote(caseData.id, note.trim(), replyToId || undefined);
    setNote('');
    setReplyToId(null);
  };

  const handlePayment = () => {
    const amount = parseFloat(payAmount);
    if (!amount || !payMethod) return;
    addPayment({ caseId: caseData.id, amount, method: payMethod });
    setPayAmount(''); setPayMethod(''); setShowPayment(false);
  };

  const handleEditPayment = (p: typeof payments[0]) => {
    const amount = parseFloat(editPayAmount);
    if (!amount || !editPayMethod) return;
    updatePayment({ ...p, amount, method: editPayMethod });
    setEditingPaymentId(null);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    setPendingFiles(Array.from(files));
    setCaption('');
  };

  const handleUploadFiles = async () => {
    for (const file of pendingFiles) {
      try {
        const u = await uploadFile('cases', caseData.id, file);
        // Persist to attachments table (single source of truth)
        await supabase.from('attachments').insert({
          entity_type: 'case',
          entity_id: caseData.id,
          name: u.name,
          url: u.url,
          storage_path: u.path,
          file_type: u.type,
          description: caption.trim() || null,
        });
        // Mirror in case.attachments + activity log for backward compat
        const lightType = u.type === 'video' ? 'video' as const : 'image' as const;
        addAttachment(caseData.id, { name: u.name, url: u.url, type: lightType });
      } catch (err) {
        console.error('Case upload failed', err);
      }
    }
    if (caption.trim()) {
      setTimeout(() => {
        const latestLog = state.activityLog.find(l => l.caseId === caseData.id && l.type === 'attachment');
        if (latestLog) updateLog({ ...latestLog, caption: caption.trim() });
      }, 50);
    }
    setPendingFiles([]);
    setCaption('');
  };

  const handleAddServiceStop = () => {
    if (!stopShopName.trim() || !stopAddress.trim()) return;
    addServiceStop(caseData.id, {
      shopName: stopShopName.trim(),
      address: stopAddress.trim(),
      phone: stopPhone.trim() || undefined,
      note: stopNote.trim() || undefined,
    });
    setStopShopName(''); setStopAddress(''); setStopPhone(''); setStopNote('');
    setShowServiceStop(false);
  };

  const scrollToMessage = useCallback((logId: string) => {
    const el = document.getElementById(`msg-${logId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-primary/40');
      setTimeout(() => el.classList.remove('ring-2', 'ring-primary/40'), 2000);
    }
  }, []);

  const totalPayments = payments.reduce((sum, p) => sum + p.amount, 0);
  const replyToLog = replyToId ? logs.find(l => l.id === replyToId) : null;

  const categoryOptions = categories.includes(caseData.category)
    ? categories
    : [caseData.category, ...categories];

  const partyOptions = caseData.responsibleParty && !parties.includes(caseData.responsibleParty)
    ? [caseData.responsibleParty, ...parties]
    : parties;

  return (
    <div className="max-w-6xl mx-auto animate-fade-in">
      {lightbox && <Lightbox url={lightbox.url} type={lightbox.type} onClose={() => setLightbox(null)} />}

      <div className="flex items-center justify-between mb-4">
        <button onClick={() => navigate('/cases')} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="h-4 w-4" /> Back to Cases
        </button>
        <Button variant="ghost" size="sm" onClick={() => setShowDeleteCase(true)} className="text-muted-foreground hover:text-destructive">
          <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete Case
        </Button>
      </div>

      {showDeleteCase && (
        <div className="fixed inset-0 z-[100] bg-background/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowDeleteCase(false)}>
          <div onClick={e => e.stopPropagation()} className="surface-1 border border-border rounded-lg p-5 max-w-sm w-full shadow-xl">
            <div className="flex items-center gap-2 mb-2">
              <AlertTriangle className="h-4 w-4 text-destructive" />
              <h3 className="text-base font-semibold">Delete this case?</h3>
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              Case <span className="font-mono text-foreground">{caseData.caseNumber}</span> and all its activity, payments, and attachments will be permanently removed.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setShowDeleteCase(false)}>Cancel</Button>
              <Button variant="destructive" size="sm" onClick={() => { deleteCase(caseData.id); navigate('/cases'); }}>Delete</Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Redesigned Case Header ── */}
      <div className="mb-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground mb-1.5">
          <InlineEdit
            value={caseData.caseNumber}
            onSave={v => updateField('caseNumber', v)}
            className="font-mono font-semibold text-foreground"
          />
          <span className="text-border">·</span>
          {vehicle ? (
            <span>{vehicle.type} <span className="font-medium text-foreground">{vehicle.unitNumber}</span></span>
          ) : '—'}
          <span className="text-border">·</span>
          <InlineEdit value={caseData.driverName} onSave={v => updateField('driverName', v)} className="font-medium text-foreground" />
          <span className="text-border">·</span>
          <button
            onClick={() => company && navigate(`/companies?company=${company.id}`)}
            className="font-medium text-primary hover:underline cursor-pointer"
          >
            {company?.name || '—'}
          </button>
          <span className="text-border">·</span>
          {status && <StatusBadge name={status.name} color={status.color} size="md" />}
          <Select value={caseData.statusId} onValueChange={(val) => updateCaseStatus(caseData.id, val)}>
            <SelectTrigger className="h-6 w-6 p-0 border-0 bg-transparent [&>svg]:h-3 [&>svg]:w-3">
              <span />
            </SelectTrigger>
            <SelectContent>
              {state.statuses.sort((a, b) => a.order - b.order).map(s => (
                <SelectItem key={s.id} value={s.id}>
                  <span className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                    {s.name}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <h1 className="text-2xl font-bold tracking-tight leading-tight">
          <InlineEdit
            value={caseData.issueDescription}
            onSave={v => updateField('issueDescription', v)}
          />
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Info + Payments + Service Stops + Attachments */}
        <div className="lg:col-span-1 space-y-4">
          <div className="surface-1 rounded-lg border border-border p-4">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Details</h3>
            <div className="space-y-2.5">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Company</span>
                <InlineSelectEdit
                  value={caseData.companyId}
                  options={state.companies.map(c => ({ id: c.id, label: c.name }))}
                  onSave={v => updateField('companyId', v)}
                  renderValue={<span className="font-medium">{company?.name || '—'}</span>}
                />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Vehicle</span>
                <InlineSelectEdit
                  value={caseData.vehicleId}
                  options={state.vehicles.filter(v => v.companyId === caseData.companyId).map(v => ({ id: v.id, label: `${v.type} — ${v.unitNumber}` }))}
                  onSave={v => {
                    updateField('vehicleId', v);
                    const selectedVehicle = state.vehicles.find(vh => vh.id === v);
                    if (selectedVehicle?.assignedDriver) {
                      updateCase({ ...caseData, vehicleId: v, driverName: selectedVehicle.assignedDriver });
                    }
                  }}
                  renderValue={<span className="font-medium">{vehicle ? `${vehicle.type} — ${vehicle.unitNumber}` : '—'}</span>}
                />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Driver</span>
                <InlineEdit value={caseData.driverName} onSave={v => updateField('driverName', v)} className="font-medium text-right" />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Category</span>
                <InlineSelectEdit
                  value={caseData.category}
                  options={categoryOptions.map(c => ({ id: c, label: c }))}
                  onSave={v => updateField('category', v)}
                  renderValue={<span className="font-medium">{caseData.category}</span>}
                />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Agent</span>
                <InlineSelectEdit
                  value={caseData.agentId || ''}
                  options={state.agents.map(a => ({ id: a.id, label: a.name }))}
                  onSave={v => updateField('agentId', v || undefined)}
                  renderValue={<span className="font-medium">{agent?.name || '—'}</span>}
                />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Responsible</span>
                <InlineSelectEdit
                  value={caseData.responsibleParty || ''}
                  options={partyOptions.map(r => ({ id: r, label: r }))}
                  onSave={v => updateField('responsibleParty', v || undefined)}
                  renderValue={<span className="font-medium">{caseData.responsibleParty || '—'}</span>}
                />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Address</span>
                <InlineEdit value={caseData.address || ''} onSave={v => updateField('address', v || undefined)} className="font-medium text-right max-w-[60%]" />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Opened</span>
                <span className="font-medium">{format(new Date(caseData.openDate), 'MMM d, yyyy h:mm a')}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Closed</span>
                <span className="font-medium">{caseData.doneDate ? format(new Date(caseData.doneDate), 'MMM d, yyyy h:mm a') : '—'}</span>
              </div>
            </div>
          </div>

          {/* Payments */}
          <div className="surface-1 rounded-lg border border-border p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Payments</h3>
              <Button variant="ghost" size="sm" onClick={() => setShowPayment(!showPayment)}>
                <DollarSign className="h-3.5 w-3.5" />
              </Button>
            </div>
            {showPayment && (
              <div className="space-y-2 mb-3 pb-3 border-b border-border">
                <Input type="number" placeholder="Amount" value={payAmount} onChange={e => setPayAmount(e.target.value)} />
                <Select value={payMethod} onValueChange={setPayMethod}>
                  <SelectTrigger><SelectValue placeholder="Method" /></SelectTrigger>
                  <SelectContent>
                    {paymentMethods.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button size="sm" onClick={handlePayment} disabled={!payAmount || !payMethod} className="w-full">Add Payment</Button>
              </div>
            )}
            {payments.length === 0 ? (
              <p className="text-xs text-muted-foreground">No payments recorded</p>
            ) : (
              <div className="space-y-2">
                {payments.map(p => (
                  <div key={p.id}>
                    {editingPaymentId === p.id ? (
                      <div className="space-y-2 p-2 rounded bg-accent/30">
                        <Input type="number" value={editPayAmount} onChange={e => setEditPayAmount(e.target.value)} className="h-7 text-sm" />
                        <Select value={editPayMethod} onValueChange={setEditPayMethod}>
                          <SelectTrigger className="h-7 text-sm"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {(paymentMethods.includes(p.method) ? paymentMethods : [p.method, ...paymentMethods]).map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <div className="flex gap-1">
                          <Button size="sm" variant="ghost" onClick={() => setEditingPaymentId(null)} className="h-6 text-xs">Cancel</Button>
                          <Button size="sm" onClick={() => handleEditPayment(p)} className="h-6 text-xs">Save</Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between text-sm">
                        <div>
                          <span className="font-medium">${p.amount.toFixed(2)}</span>
                          <span className="text-muted-foreground text-xs ml-2">{p.method}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button onClick={() => { setEditingPaymentId(p.id); setEditPayAmount(String(p.amount)); setEditPayMethod(p.method); }} className="text-muted-foreground hover:text-foreground transition-colors">
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button onClick={() => deletePayment(p.id)} className="text-muted-foreground hover:text-destructive transition-colors">
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                <div className="pt-2 border-t border-border flex justify-between text-sm font-semibold">
                  <span>Total</span>
                  <span>${totalPayments.toFixed(2)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Service Stops */}
          <div className="surface-1 rounded-lg border border-border p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Service Stops</h3>
              <Button variant="ghost" size="sm" onClick={() => setShowServiceStop(!showServiceStop)}>
                <MapPin className="h-3.5 w-3.5" />
              </Button>
            </div>
            {showServiceStop && (
              <div className="space-y-2 mb-3 pb-3 border-b border-border">
                <Input placeholder="Shop name *" value={stopShopName} onChange={e => setStopShopName(e.target.value)} />
                <Input placeholder="Address *" value={stopAddress} onChange={e => setStopAddress(e.target.value)} />
                <Input placeholder="Phone (optional)" value={stopPhone} onChange={e => setStopPhone(e.target.value)} />
                <Input placeholder="Note (optional)" value={stopNote} onChange={e => setStopNote(e.target.value)} />
                <Button size="sm" onClick={handleAddServiceStop} disabled={!stopShopName.trim() || !stopAddress.trim()} className="w-full">Add Stop</Button>
              </div>
            )}
            {(caseData.serviceStops || []).length === 0 ? (
              <p className="text-xs text-muted-foreground">No service stops</p>
            ) : (
              <div className="space-y-2">
                {caseData.serviceStops.map(s => (
                  <div key={s.id} className="rounded bg-accent/30 px-3 py-2 text-sm space-y-0.5">
                    <p className="font-medium">{s.shopName}</p>
                    <p className="text-xs text-muted-foreground"><Linkify>{s.address}</Linkify></p>
                    {s.phone && <p className="text-xs text-muted-foreground flex items-center gap-1"><Phone className="h-3 w-3" /><Linkify>{s.phone}</Linkify></p>}
                    {s.note && <p className="text-xs text-muted-foreground flex items-center gap-1"><StickyNote className="h-3 w-3" />{s.note}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Attachments */}
          <div className="surface-1 rounded-lg border border-border p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Attachments</h3>
              {!isFinal && (
                <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()}>
                  <Paperclip className="h-3.5 w-3.5" />
                </Button>
              )}
              <input ref={fileRef} type="file" accept="*/*" multiple className="hidden" onChange={handleFileSelect} />
            </div>
            {caseData.attachments.length === 0 ? (
              <p className="text-xs text-muted-foreground">No attachments</p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {caseData.attachments.map(att => {
                  const kind = getFileType(att.url || att.name);
                  const handleClick = () => {
                    if (kind === 'image' || kind === 'video') setLightbox({ url: att.url, type: kind });
                    else if (kind === 'pdf') openInNewTab(att.url, att.name);
                    else triggerDownload(att.url, att.name);
                  };
                  return (
                    <div key={att.id} className="rounded border border-border overflow-hidden relative group cursor-pointer" onClick={handleClick}>
                      {kind === 'image' ? (
                        <img src={att.url} alt={att.name} loading="lazy" className="w-full h-20 object-cover" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
                      ) : kind === 'video' ? (
                        <video src={att.url} preload="metadata" className="w-full h-20 object-cover" />
                      ) : kind === 'pdf' ? (
                        <div className="w-full h-20 flex items-center justify-center bg-destructive/5">
                          <FileType2 className="h-6 w-6 text-destructive/80" />
                        </div>
                      ) : (
                        <div className="w-full h-20 flex items-center justify-center bg-muted/30">
                          <FileTextIcon className="h-6 w-6 text-muted-foreground" />
                        </div>
                      )}
                      <button
                        onClick={e => { e.stopPropagation(); deleteAttachment(caseData.id, att.id); }}
                        className="absolute top-1 right-1 bg-background/80 rounded p-0.5 opacity-0 group-hover:opacity-100 transition-opacity text-destructive"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                      <p className="text-[10px] text-muted-foreground truncate px-1.5 py-1">{att.name}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Timeline */}
        <div className="lg:col-span-2">
          <div className="surface-1 rounded-lg border border-border flex flex-col h-[700px]">
            {/* Header with search */}
            <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Activity</h3>
              <div className="flex items-center gap-1">
                {showSearch && (
                  <Input
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search messages..."
                    className="h-7 text-xs w-48"
                    autoFocus
                  />
                )}
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setShowSearch(!showSearch); if (showSearch) setSearchQuery(''); }}>
                  <Search className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* Pinned messages */}
            {pinnedLogs.length > 0 && (
              <div className="px-4 py-2 border-b border-border bg-primary/5 space-y-1">
                <span className="text-[10px] font-semibold text-primary/70 uppercase tracking-wider flex items-center gap-1"><Pin className="h-3 w-3" /> Pinned</span>
                {pinnedLogs.map(pl => (
                  <button key={pl.id} onClick={() => scrollToMessage(pl.id)} className="block text-xs text-muted-foreground hover:text-foreground truncate w-full text-left transition-colors">
                    {pl.message.slice(0, 100)}
                  </button>
                ))}
              </div>
            )}

            {/* Messages */}
            <div ref={timelineRef} className="flex-1 overflow-y-auto px-2 py-3 space-y-0.5">
              {filteredLogs.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">
                  {searchQuery ? 'No matches found' : 'No activity yet'}
                </p>
              ) : (
                filteredLogs.map(log => (
                  <TimelineMessage
                    key={log.id}
                    log={log}
                    logs={logs}
                    caseData={caseData}
                    payments={payments}
                    onReply={setReplyToId}
                    onDelete={deleteLog}
                    onPin={togglePinLog}
                    onUpdate={updateLog}
                    onScrollTo={scrollToMessage}
                    searchQuery={searchQuery}
                    onOpenLightbox={(url, type) => setLightbox({ url, type })}
                  />
                ))
              )}
            </div>

            {/* Pending file upload with caption */}
            {pendingFiles.length > 0 && (
              <div className="px-3 py-2 border-t border-border bg-accent/20">
                <div className="flex items-center gap-2 mb-2">
                  <div className="flex gap-1">
                    {pendingFiles.map((f, i) => (
                      <div key={i} className="rounded border border-border overflow-hidden w-12 h-12">
                        {f.type.startsWith('image') ? (
                          <img src={URL.createObjectURL(f)} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-accent text-[10px] text-muted-foreground">VID</div>
                        )}
                      </div>
                    ))}
                  </div>
                  <button onClick={() => setPendingFiles([])} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
                </div>
                <div className="flex gap-2">
                  <Input value={caption} onChange={e => setCaption(e.target.value)} placeholder="Add a caption (optional)..." className="flex-1 h-8 text-sm" onKeyDown={e => e.key === 'Enter' && handleUploadFiles()} />
                  <Button size="sm" onClick={handleUploadFiles} className="h-8">Upload</Button>
                </div>
              </div>
            )}

            {/* Input bar */}
            <div className="p-3 border-t border-border">
              {replyToLog && (
                <div className="flex items-center gap-2 mb-2 text-xs text-muted-foreground bg-accent/30 rounded px-2 py-1">
                  <Reply className="h-3 w-3 shrink-0" />
                  <span className="truncate flex-1">Replying to: {replyToLog.message.slice(0, 80)}</span>
                  <button onClick={() => setReplyToId(null)}><X className="h-3 w-3" /></button>
                </div>
              )}
              <div className="flex gap-2">
                <Input
                  placeholder="Add a note..."
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleNote()}
                  className="flex-1"
                />
                <Button size="icon" variant="ghost" onClick={() => fileRef.current?.click()} title="Attach file">
                  <Paperclip className="h-4 w-4" />
                </Button>
                <Button size="icon" onClick={handleNote} disabled={!note.trim()}>
                  <Send className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
