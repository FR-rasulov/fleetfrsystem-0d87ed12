import { useState } from 'react';
import { Pencil } from 'lucide-react';

interface NotesPreviewProps {
  notes?: string;
  maxLines?: number;
  onEdit?: () => void;
}

/**
 * Compact, scannable notes preview for table rows.
 * - Shows last `maxLines` lines (most recent first).
 * - Preserves line breaks.
 * - "+N more" toggle expands/collapses inline.
 * - Pencil opens the controlled editor (popover) — no textarea inside the row.
 */
export function NotesPreview({ notes, maxLines = 5, onEdit }: NotesPreviewProps) {
  const [expanded, setExpanded] = useState(false);
  const lines = (notes || '').split('\n').map(l => l.trimEnd()).filter(l => l.length > 0);

  if (lines.length === 0) {
    return (
      <button
        type="button"
        onClick={onEdit}
        className="text-[11px] text-muted-foreground/60 italic hover:text-foreground transition-colors"
      >
        Add notes…
      </button>
    );
  }

  const visible = expanded ? lines : lines.slice(0, maxLines);
  const overflow = lines.length - visible.length;

  return (
    <div className="group/notes relative min-w-0">
      <div className="font-mono text-[11px] leading-[1.35] text-foreground/90 whitespace-pre-wrap break-words">
        {visible.map((line, i) => (
          <div key={i} className={i === 0 && !expanded ? 'text-foreground' : 'text-muted-foreground'}>
            {line}
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 mt-0.5">
        {overflow > 0 && !expanded && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="text-[11px] text-primary/80 hover:text-primary"
          >
            +{overflow} more
          </button>
        )}
        {expanded && lines.length > maxLines && (
          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="text-[11px] text-muted-foreground hover:text-foreground"
          >
            collapse
          </button>
        )}
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="opacity-0 group-hover/notes:opacity-100 transition-opacity text-[11px] text-muted-foreground hover:text-foreground inline-flex items-center gap-0.5"
            title="Edit notes"
          >
            <Pencil className="h-2.5 w-2.5" /> edit
          </button>
        )}
      </div>
    </div>
  );
}
