interface VehicleNotesPreviewProps {
  notes?: string;
  maxLines?: number;
}

// Shows the most recent N lines of vehicle notes (top of textarea = newest entry).
// Faded gradient if more lines exist below.
export function VehicleNotesPreview({ notes, maxLines = 2 }: VehicleNotesPreviewProps) {
  if (!notes) {
    return <span className="text-xs text-muted-foreground/60 italic">No notes</span>;
  }
  const lines = notes.split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) {
    return <span className="text-xs text-muted-foreground/60 italic">No notes</span>;
  }
  const visible = lines.slice(0, maxLines);
  const hasMore = lines.length > maxLines;

  return (
    <div className="relative">
      <div className="text-xs leading-snug space-y-0.5">
        {visible.map((line, i) => (
          <div
            key={i}
            className={`truncate ${i === 0 ? 'text-foreground font-medium' : 'text-muted-foreground'}`}
            title={line}
          >
            {line}
          </div>
        ))}
      </div>
      {hasMore && (
        <div className="text-[11px] text-muted-foreground/60 mt-0.5">… +{lines.length - maxLines} more</div>
      )}
    </div>
  );
}
