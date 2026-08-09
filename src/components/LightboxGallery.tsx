import { useEffect, useState, useRef, useCallback } from 'react';
import { X, Download, ChevronLeft, ChevronRight } from 'lucide-react';
import { triggerDownload } from '@/lib/fileUtils';

export interface LightboxItem {
  url: string;
  type: 'image' | 'video';
  name?: string;
}

interface LightboxGalleryProps {
  items: LightboxItem[];
  startIndex: number;
  onClose: () => void;
}

/**
 * Fullscreen media gallery with arrow keys, on-screen prev/next, and touch swipe.
 * Used to browse every image/video in a case from any starting point.
 */
export function LightboxGallery({ items, startIndex, onClose }: LightboxGalleryProps) {
  const [index, setIndex] = useState(Math.max(0, Math.min(startIndex, items.length - 1)));
  const touchStartX = useRef<number | null>(null);

  const next = useCallback(() => setIndex(i => Math.min(items.length - 1, i + 1)), [items.length]);
  const prev = useCallback(() => setIndex(i => Math.max(0, i - 1)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, onClose]);

  if (items.length === 0) return null;
  const current = items[index];

  const onTouchStart = (e: React.TouchEvent) => { touchStartX.current = e.touches[0].clientX; };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current == null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    if (Math.abs(dx) > 50) { if (dx < 0) next(); else prev(); }
    touchStartX.current = null;
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-background/95 backdrop-blur-sm flex items-center justify-center select-none"
      onClick={onClose}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {/* Top bar */}
      <div className="absolute top-3 right-3 flex items-center gap-2 z-10" onClick={e => e.stopPropagation()}>
        <span className="text-xs text-muted-foreground bg-card/80 border border-border px-2.5 py-1 rounded-full">
          {index + 1} / {items.length}
        </span>
        <button
          onClick={() => triggerDownload(current.url, current.name || 'file')}
          className="rounded-md bg-card border border-border px-3 py-1.5 text-xs flex items-center gap-1.5 hover:bg-accent"
        >
          <Download className="h-3.5 w-3.5" /> Download
        </button>
        <button onClick={onClose} className="rounded-md bg-card border border-border p-1.5 hover:bg-accent">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Prev */}
      {index > 0 && (
        <button
          onClick={e => { e.stopPropagation(); prev(); }}
          className="absolute left-3 top-1/2 -translate-y-1/2 z-10 rounded-full bg-card/80 border border-border p-2 hover:bg-accent"
          aria-label="Previous"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      )}

      {/* Next */}
      {index < items.length - 1 && (
        <button
          onClick={e => { e.stopPropagation(); next(); }}
          className="absolute right-3 top-1/2 -translate-y-1/2 z-10 rounded-full bg-card/80 border border-border p-2 hover:bg-accent"
          aria-label="Next"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      )}

      {/* Media */}
      {current.type === 'image' ? (
        <img
          key={current.url}
          src={current.url}
          alt={current.name || ''}
          className="max-w-[92vw] max-h-[88vh] rounded-lg shadow-xl object-contain"
          onClick={e => e.stopPropagation()}
        />
      ) : (
        <video
          key={current.url}
          src={current.url}
          controls
          autoPlay
          className="max-w-[92vw] max-h-[88vh] rounded-lg shadow-xl"
          onClick={e => e.stopPropagation()}
        />
      )}

      {current.name && (
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 text-xs text-muted-foreground bg-card/80 border border-border px-3 py-1 rounded-full max-w-[80vw] truncate">
          {current.name}
        </div>
      )}
    </div>
  );
}
