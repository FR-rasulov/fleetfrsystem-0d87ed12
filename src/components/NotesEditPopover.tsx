import { useEffect, useRef, useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';

interface NotesEditPopoverProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  value?: string;
  onSave: (next: string) => void;
  anchor: React.ReactNode;
  title?: string;
}

/**
 * Controlled notes editor in a popover. Avoids putting a textarea inside
 * the table row (which breaks layout / focus). One entry per line.
 */
export function NotesEditPopover({ open, onOpenChange, value, onSave, anchor, title = 'Notes' }: NotesEditPopoverProps) {
  const [draft, setDraft] = useState(value || '');
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) setDraft(value || '');
  }, [open, value]);

  useEffect(() => {
    if (open) {
      // focus + place caret at end after open
      setTimeout(() => {
        const el = ref.current;
        if (el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
      }, 30);
    }
  }, [open]);

  const handleSave = () => {
    const next = draft;
    if (next !== (value || '')) onSave(next);
    onOpenChange(false);
  };

  const handleCancel = () => {
    setDraft(value || '');
    onOpenChange(false);
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{anchor}</PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[calc(100vw-2rem)] max-w-[420px] p-3"
        onInteractOutside={(e) => {
          // Save on outside click if there are changes
          if (draft !== (value || '')) {
            onSave(draft);
          }
        }}
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-muted-foreground">{title}</span>
          <span className="text-[11px] text-muted-foreground/60">One entry per line</span>
        </div>
        <textarea
          ref={ref}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { e.preventDefault(); handleCancel(); }
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); handleSave(); }
          }}
          rows={8}
          spellCheck
          autoCorrect="on"
          autoCapitalize="on"
          lang={/[а-яА-ЯЁё]/.test(draft) ? 'ru' : 'en'}
          placeholder={'12/12/2025 — Picked up\n12/15/2025 — Dropped at shop'}
          className="w-full resize-y bg-background border border-border rounded-md px-2.5 py-2 text-xs font-mono leading-snug focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/50 transition-colors duration-150 whitespace-pre-wrap"
          style={{ minHeight: '160px', maxHeight: '320px' }}
        />
        <div className="flex items-center justify-between mt-2">
          <span className="text-[11px] text-muted-foreground/60">⌘/Ctrl + Enter to save · Esc to cancel</span>
          <div className="flex gap-1.5">
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={handleCancel}>Cancel</Button>
            <Button size="sm" className="h-7 text-xs" onClick={handleSave}>Save</Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
