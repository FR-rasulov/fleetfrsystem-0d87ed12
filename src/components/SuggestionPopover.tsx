import { useEffect } from 'react';

interface SuggestionPopoverProps {
  x: number;
  y: number;
  suggestions: string[];
  onPick: (s: string) => void;
  onClose: () => void;
}

/**
 * Floating word-suggestion list shown on Ctrl+Space. Anchored at the caret's
 * approximate screen coordinates. Closes on outside click or Esc.
 */
export function SuggestionPopover({ x, y, suggestions, onPick, onClose }: SuggestionPopoverProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const onClick = () => onClose();
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [onClose]);

  if (suggestions.length === 0) return null;

  return (
    <div
      role="listbox"
      onMouseDown={e => e.stopPropagation()}
      style={{ position: 'fixed', left: x, top: y, zIndex: 200 }}
      className="bg-popover border border-border rounded-md shadow-lg py-1 min-w-[140px] max-w-[220px] animate-fade-in"
    >
      {suggestions.map((s, i) => (
        <button
          key={s + i}
          onMouseDown={e => { e.preventDefault(); onPick(s); }}
          className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent focus:bg-accent focus:outline-none transition-colors"
        >
          {s}
        </button>
      ))}
    </div>
  );
}
