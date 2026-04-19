import { Loader2, ArrowDown } from 'lucide-react';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';

interface Props {
  onRefresh: () => Promise<void> | void;
  children: React.ReactNode;
  className?: string;
}

/**
 * Wrap any scrollable section to add a mobile pull-to-refresh gesture.
 * Renders a spinner header that follows the finger down then snaps back
 * after the refresh completes. On desktop this is a no-op pass-through.
 */
export function PullToRefresh({ onRefresh, children, className = '' }: Props) {
  const { ref, pull, refreshing, threshold } = usePullToRefresh<HTMLDivElement>({ onRefresh });
  const armed = pull >= threshold;

  return (
    <div ref={ref} className={`relative ${className}`}>
      {(pull > 0 || refreshing) && (
        <div
          className="absolute inset-x-0 top-0 flex items-center justify-center text-xs text-muted-foreground pointer-events-none"
          style={{ height: pull, transition: refreshing ? 'height 200ms' : 'none' }}
        >
          {refreshing ? (
            <span className="flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Refreshing…</span>
          ) : (
            <span className={`flex items-center gap-1.5 transition-colors ${armed ? 'text-foreground' : ''}`}>
              <ArrowDown className={`h-3.5 w-3.5 transition-transform ${armed ? 'rotate-180' : ''}`} />
              {armed ? 'Release to refresh' : 'Pull to refresh'}
            </span>
          )}
        </div>
      )}
      <div style={{ transform: `translateY(${pull}px)`, transition: refreshing || pull === 0 ? 'transform 200ms' : 'none' }}>
        {children}
      </div>
    </div>
  );
}
