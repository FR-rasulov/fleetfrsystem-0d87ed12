import { useMemo, useState } from 'react';
import { FileType2, FileText as FileTextIcon, Loader2, Trash2, Play } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { getFileType, openInNewTab, triggerDownload, attachmentAlt } from '@/lib/fileUtils';
import { activationFocus, activationProps, cn } from '@/lib/utils';

export interface BrowserAttachment {
  id: string;
  url: string;
  name: string;
  mimeType?: string;
  status?: 'uploading' | 'done' | 'error';
}

interface Props {
  attachments: BrowserAttachment[];
  onOpenMedia: (id: string) => void;
  onRemove?: (id: string) => void;
  /** Optional id used to scroll-target this panel from outside (e.g. message bubbles). */
  panelId?: string;
}

type MediaFilter = 'all' | 'photos' | 'videos';

/**
 * Telegram-style browser for attachments: Media tab (grid w/ photos/videos
 * sub-filter) + Files tab (list). Lazy-loads thumbnails.
 */
export function AttachmentsBrowser({ attachments, onOpenMedia, onRemove, panelId }: Props) {
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');

  const { media, files } = useMemo(() => {
    const media: Array<BrowserAttachment & { kind: 'image' | 'video' }> = [];
    const files: Array<BrowserAttachment & { kind: 'pdf' | 'other' }> = [];
    for (const a of attachments) {
      const k = getFileType({ url: a.url, name: a.name, mimeType: a.mimeType });
      if (k === 'image' || k === 'video') media.push({ ...a, kind: k });
      else files.push({ ...a, kind: k });
    }
    return { media, files };
  }, [attachments]);

  const filteredMedia = useMemo(() => {
    if (mediaFilter === 'photos') return media.filter(m => m.kind === 'image');
    if (mediaFilter === 'videos') return media.filter(m => m.kind === 'video');
    return media;
  }, [media, mediaFilter]);

  return (
    <div id={panelId}>
      <Tabs defaultValue="media" className="w-full">
        <TabsList className="h-8 p-0.5 bg-muted/50 mb-3">
          <TabsTrigger value="media" className="h-7 text-xs px-3">
            Media <span className="ml-1 text-muted-foreground">{media.length}</span>
          </TabsTrigger>
          <TabsTrigger value="files" className="h-7 text-xs px-3">
            Files <span className="ml-1 text-muted-foreground">{files.length}</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="media" className="mt-0">
          {media.length === 0 ? (
            <p className="text-xs text-muted-foreground">No media</p>
          ) : (
            <>
              <div className="flex items-center gap-1 mb-2">
                {(['all', 'photos', 'videos'] as MediaFilter[]).map(f => (
                  <button
                    key={f}
                    onClick={() => setMediaFilter(f)}
                    className={cn(
                      'text-[11px] px-2 py-0.5 rounded transition-colors',
                      mediaFilter === f
                        ? 'bg-primary/15 text-primary'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {f}
                  </button>
                ))}
              </div>
              {filteredMedia.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nothing to show</p>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {filteredMedia.map(a => {
                    const uploading = a.status === 'uploading';
                    return (
                      <div
                        key={a.id}
                        {...(uploading
                          ? {}
                          : activationProps<HTMLDivElement>(() => onOpenMedia(a.id), `Open ${a.name}`))}
                        className={cn(
                          'relative group rounded overflow-hidden border border-border bg-muted/30 aspect-square cursor-pointer',
                          !uploading && activationFocus,
                        )}
                        onClick={() => !uploading && onOpenMedia(a.id)}
                      >
                        {a.kind === 'image' ? (
                          <img
                            src={a.url}
                            alt={attachmentAlt(a.name)}
                            loading="lazy"
                            decoding="async"
                            className={cn('w-full h-full object-cover', uploading && 'opacity-60')}
                            onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                          />
                        ) : (
                          <>
                            <video
                              src={a.url}
                              preload="metadata"
                              className={cn('w-full h-full object-cover', uploading && 'opacity-60')}
                            />
                            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                              <div className="bg-background/70 rounded-full p-1.5">
                                <Play className="h-3 w-3 text-foreground" fill="currentColor" />
                              </div>
                            </div>
                          </>
                        )}
                        {uploading && (
                          <div className="absolute inset-0 flex items-center justify-center bg-background/40">
                            <Loader2 className="h-4 w-4 animate-spin text-primary" />
                          </div>
                        )}
                        {!uploading && onRemove && (
                          <button
                            onClick={e => { e.stopPropagation(); onRemove(a.id); }}
                            className="absolute top-1 right-1 rounded-md border border-border bg-background/90 p-0.5 text-muted-foreground/60 transition-colors hover:text-destructive"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="files" className="mt-0">
          {files.length === 0 ? (
            <p className="text-xs text-muted-foreground">No files</p>
          ) : (
            <div className="space-y-1">
              {files.map(a => {
                const uploading = a.status === 'uploading';
                const Icon = a.kind === 'pdf' ? FileType2 : FileTextIcon;
                return (
                  <div
                    key={a.id}
                    {...(uploading
                      ? {}
                      : activationProps<HTMLDivElement>(
                          () => {
                            if (a.kind === 'pdf') openInNewTab(a.url, a.name);
                            else triggerDownload(a.url, a.name);
                          },
                          `${a.kind === 'pdf' ? 'Open' : 'Download'} ${a.name}`,
                        ))}
                    className={cn(
                      'group flex items-center gap-2 px-2 py-1.5 rounded hover:bg-accent/40 cursor-pointer transition-colors',
                      !uploading && activationFocus,
                    )}
                    onClick={() => {
                      if (uploading) return;
                      if (a.kind === 'pdf') openInNewTab(a.url, a.name);
                      else triggerDownload(a.url, a.name);
                    }}
                  >
                    <Icon className={cn('h-5 w-5 shrink-0', a.kind === 'pdf' ? 'text-destructive/80' : 'text-muted-foreground')} />
                    <p className="text-xs truncate flex-1">{a.name}</p>
                    {uploading && <Loader2 className="h-3 w-3 animate-spin text-primary shrink-0" />}
                    {!uploading && onRemove && (
                      <button
                        onClick={e => { e.stopPropagation(); onRemove(a.id); }}
                        className="text-muted-foreground/60 transition-colors hover:text-destructive"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
