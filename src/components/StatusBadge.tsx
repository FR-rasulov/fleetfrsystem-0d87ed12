import { cn } from '@/lib/utils';

interface StatusBadgeProps {
  name: string;
  color: string;
  size?: 'sm' | 'md';
}

export function StatusBadge({ name, color, size = 'sm' }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 font-medium rounded-md border border-border bg-muted/40 whitespace-nowrap shrink-0',
        size === 'sm' ? 'text-[11px] px-2 py-0.5' : 'text-xs px-2.5 py-1'
      )}
    >
      {/* The colour carries the meaning, the chip stays quiet. */}
      <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
      {name}
    </span>
  );
}
