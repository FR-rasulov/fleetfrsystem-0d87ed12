import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

interface VinDisplayProps {
  vin?: string;
  /** Number of trailing chars to show. */
  tail?: number;
  className?: string;
  emptyText?: string;
}

/**
 * Compact VIN display: shortened in tables, tooltip with full VIN, click-to-copy.
 */
export function VinDisplay({ vin, tail = 6, className, emptyText = '—' }: VinDisplayProps) {
  const [copied, setCopied] = useState(false);
  if (!vin) return <span className={cn('text-muted-foreground', className)}>{emptyText}</span>;

  const short = vin.length > tail + 3 ? `…${vin.slice(-tail)}` : vin;

  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(vin);
      setCopied(true);
      toast.success('VIN copied', { description: vin });
      setTimeout(() => setCopied(false), 1200);
    } catch {
      /* ignore */
    }
  };

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={copy}
          className={cn(
            'inline-flex items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground transition-colors',
            className,
          )}
        >
          <span>{short}</span>
          {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3 opacity-60 group-hover:opacity-100 transition-opacity" />}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="font-mono text-xs">
        <div className="flex items-center gap-2">
          <span>{vin}</span>
          <span className="text-muted-foreground">(click to copy)</span>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
