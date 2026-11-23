import type { Vehicle } from '@/types';

interface Props {
  list: Vehicle[];
  label: string; // e.g. "trucks" or "trailers"
}

/** Only real state changes get a colour; everything else stays neutral. */
function statusTone(status: string): string {
  const s = status.toLowerCase();
  if (s.startsWith('active')) return 'bg-emerald-500/15 text-emerald-600 border-emerald-500/25 dark:text-emerald-400';
  if (s.includes('not ready')) return 'bg-amber-500/15 text-amber-600 border-amber-500/25 dark:text-amber-400';
  return 'bg-muted text-muted-foreground border-border';
}

function ownershipTone(_o: string): string {
  return 'bg-muted/60 text-muted-foreground border-border';
}

function tally(values: (string | undefined)[]): { key: string; count: number }[] {
  const map: Record<string, number> = {};
  values.forEach((v) => {
    const key = (v && v.trim()) || '—';
    map[key] = (map[key] || 0) + 1;
  });
  return Object.entries(map)
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count);
}

/**
 * Strong, scannable footer for the trucks / trailers tables.
 * Total count + status distribution + ownership distribution.
 */
export function VehicleSummaryFooter({ list, label }: Props) {
  if (list.length === 0) return null;
  const statuses = tally(list.map((v) => v.status));
  const ownerships = tally(list.map((v) => v.ownershipType));

  return (
    <div className="px-4 py-3 border-t border-border bg-muted/20 space-y-2.5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="text-sm">
          <span className="font-semibold tabular-nums">{list.length}</span>
          <span className="text-muted-foreground ml-1.5">total {label}</span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] text-muted-foreground/70">Status</span>
          {statuses.map((s) => (
            <span
              key={s.key}
              className={`text-[11px] px-2 py-0.5 rounded-md border font-medium ${statusTone(s.key)}`}
            >
              {s.key} <span className="font-mono ml-0.5">{s.count}</span>
            </span>
          ))}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] text-muted-foreground/70">Ownership</span>
          {ownerships.map((o) => (
            <span
              key={o.key}
              className={`text-[11px] px-2 py-0.5 rounded-md border font-medium ${ownershipTone(o.key)}`}
            >
              {o.key} <span className="font-mono ml-0.5">{o.count}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
