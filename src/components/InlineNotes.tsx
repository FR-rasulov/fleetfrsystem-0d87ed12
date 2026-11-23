import { useEffect, useRef, useState } from 'react';

interface InlineNotesProps {
  value?: string;
  onSave: (next: string) => void;
  placeholder?: string;
}

/**
 * Inline auto-saving multiline notes. Debounced ~600ms after typing stops.
 * Auto-grows up to ~3 lines, then scrolls. Google-Sheets feel.
 */
export function InlineNotes({ value, onSave, placeholder = 'Add notes…' }: InlineNotesProps) {
  const [local, setLocal] = useState(value || '');
  const ref = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<number | null>(null);
  const lastSaved = useRef(value || '');

  // Sync external value updates (e.g. from another tab/dialog)
  useEffect(() => {
    if ((value || '') !== local && (value || '') !== lastSaved.current) {
      setLocal(value || '');
      lastSaved.current = value || '';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Auto-grow
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const max = 3 * 18 + 12; // ~3 lines
    el.style.height = Math.min(el.scrollHeight, max) + 'px';
  }, [local]);

  const schedule = (next: string) => {
    setLocal(next);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (next !== lastSaved.current) {
        lastSaved.current = next;
        onSave(next);
      }
    }, 600);
  };

  const flush = () => {
    if (timer.current) { window.clearTimeout(timer.current); timer.current = null; }
    if (local !== lastSaved.current) {
      lastSaved.current = local;
      onSave(local);
    }
  };

  return (
    <textarea
      ref={ref}
      value={local}
      onChange={e => schedule(e.target.value)}
      onBlur={flush}
      placeholder={placeholder}
      rows={1}
      spellCheck
      autoCorrect="on"
      autoCapitalize="on"
      lang={/[а-яА-ЯЁё]/.test(local) ? 'ru' : 'en'}
      className="w-full resize-none bg-transparent text-xs leading-snug text-foreground placeholder:text-muted-foreground/50 px-2 py-1.5 rounded border border-transparent hover:border-border focus:outline-none focus:border-primary focus:bg-background/50 focus:ring-1 focus:ring-primary/50 transition-colors font-normal whitespace-pre-wrap overflow-y-auto"
      style={{ minHeight: '28px', maxHeight: '66px' }}
    />
  );
}
