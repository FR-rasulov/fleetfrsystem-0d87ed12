import { X, Download } from 'lucide-react';
import { triggerDownload } from '@/lib/fileUtils';

interface LightboxProps {
  url: string;
  type: 'image' | 'video';
  name?: string;
  onClose: () => void;
}

export function Lightbox({ url, type, name, onClose }: LightboxProps) {
  return (
    <div className="fixed inset-0 z-[100] bg-background/95 backdrop-blur-sm flex items-center justify-center" onClick={onClose}>
      <div className="absolute top-4 right-4 flex items-center gap-2 z-10">
        <button
          onClick={e => { e.stopPropagation(); triggerDownload(url, name || 'file'); }}
          className="rounded-md bg-card border border-border px-3 py-1.5 text-xs flex items-center gap-1.5 hover:bg-accent"
        >
          <Download className="h-3.5 w-3.5" /> Download
        </button>
        <button
          onClick={onClose}
          className="rounded-md bg-card border border-border p-1.5 hover:bg-accent"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {type === 'image' ? (
        <img src={url} alt={name || ''} className="max-w-[92vw] max-h-[88vh] rounded-lg shadow-xl" onClick={e => e.stopPropagation()} />
      ) : (
        <video src={url} controls autoPlay className="max-w-[92vw] max-h-[88vh] rounded-lg shadow-xl" onClick={e => e.stopPropagation()} />
      )}
      {name && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 text-xs text-muted-foreground bg-card/80 border border-border px-3 py-1 rounded-full">
          {name}
        </div>
      )}
    </div>
  );
}
