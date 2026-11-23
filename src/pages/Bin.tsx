import { useCallback, useEffect, useMemo, useState } from 'react';
import { Trash2, RotateCcw, AlertTriangle, FolderOpen, Container, Building2, Wrench, Image as ImageIcon, Truck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useFleet } from '@/store/FleetContext';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  BinCategory, BinItem, BIN_CATEGORY_LABELS, BIN_CATEGORY_ORDER,
  caseToBinItem, vehicleToBinItem, companyToBinItem, shopToBinItem, attachmentToBinItem,
} from '@/lib/bin';

const CATEGORY_ICONS: Record<BinCategory, typeof FolderOpen> = {
  cases: FolderOpen,
  trucks: Truck,
  trailers: Container,
  companies: Building2,
  shops: Wrench,
  files: ImageIcon,
};

function formatWhen(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) +
    ' · ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export default function Bin() {
  const { restoreEntity, permanentlyDeleteEntity } = useFleet();
  const confirm = useConfirm();
  const [items, setItems] = useState<BinItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<BinCategory>('cases');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const db = supabase as any;
    const [cases, vehicles, companies, shops, attachments] = await Promise.all([
      db.from('cases').select('id, case_number, driver_name, deleted_at, deleted_by').not('deleted_at', 'is', null),
      db.from('vehicles').select('id, unit_number, type, model, year, deleted_at, deleted_by').not('deleted_at', 'is', null),
      db.from('companies').select('id, name, state, deleted_at, deleted_by').not('deleted_at', 'is', null),
      db.from('shops').select('id, name, city, state, deleted_at, deleted_by').not('deleted_at', 'is', null),
      db.from('attachments').select('id, name, entity_type, file_type, deleted_at, deleted_by').not('deleted_at', 'is', null),
    ]);
    const all: BinItem[] = [
      ...(cases.data || []).map(caseToBinItem),
      ...(vehicles.data || []).map(vehicleToBinItem),
      ...(companies.data || []).map(companyToBinItem),
      ...(shops.data || []).map(shopToBinItem),
      ...(attachments.data || []).map(attachmentToBinItem),
    ];
    all.sort((a, b) => +new Date(b.deletedAt) - +new Date(a.deletedAt));
    setItems(all);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => {
    const map = {} as Record<BinCategory, number>;
    for (const cat of BIN_CATEGORY_ORDER) map[cat] = 0;
    for (const item of items) map[item.category]++;
    return map;
  }, [items]);

  const visible = useMemo(() => items.filter((i) => i.category === active), [items, active]);

  const handleRestore = async (item: BinItem) => {
    setBusyId(item.id);
    try {
      await restoreEntity(item.table, item.id);
      setItems((prev) => prev.filter((i) => i.id !== item.id));
    } finally {
      setBusyId(null);
    }
  };

  const handlePurge = async (item: BinItem) => {
    const ok = await confirm({
      title: `Delete "${item.title}" forever?`,
      description: 'This cannot be undone. The item and its stored files will be permanently removed.',
      confirmText: 'Delete forever',
      destructive: true,
    });
    if (!ok) return;
    setBusyId(item.id);
    try {
      await permanentlyDeleteEntity(item.table, item.id);
      setItems((prev) => prev.filter((i) => i.id !== item.id));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 md:py-8">
      <div className="flex items-center gap-3 mb-1">
        <div className="h-9 w-9 rounded-xl bg-destructive/10 ring-1 ring-destructive/20 flex items-center justify-center">
          <Trash2 className="h-4 w-4 text-destructive" />
        </div>
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Bin</h1>
          <p className="text-xs text-muted-foreground">
            Deleted items are kept here safely. Restore them, or delete them forever.
          </p>
        </div>
      </div>

      {/* Category tabs */}
      <div className="flex gap-1.5 mt-5 mb-4 overflow-x-auto pb-1 -mx-1 px-1">
        {BIN_CATEGORY_ORDER.map((cat) => {
          const Icon = CATEGORY_ICONS[cat];
          const isActive = active === cat;
          return (
            <button
              key={cat}
              onClick={() => setActive(cat)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium whitespace-nowrap transition-colors border',
                isActive
                  ? 'bg-accent text-foreground border-border'
                  : 'text-muted-foreground border-transparent hover:text-foreground hover:bg-accent/50'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {BIN_CATEGORY_LABELS[cat]}
              <span className={cn(
                'ml-0.5 h-4 min-w-[16px] px-1 rounded-full text-[11px] font-bold flex items-center justify-center tabular-nums',
                counts[cat] > 0 ? 'bg-destructive/15 text-destructive' : 'bg-muted text-muted-foreground'
              )}>
                {counts[cat]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Content */}
      {loading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 rounded-xl border border-border bg-card animate-pulse" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-border bg-card">
          <EmptyState
            icon={Trash2}
            title={`No deleted ${BIN_CATEGORY_LABELS[active].toLowerCase()}`}
            description="Anything you delete will appear here first, so nothing is lost by mistake."
          />
        </div>
      ) : (
        <div className="space-y-2">
          {visible.map((item) => {
            const Icon = CATEGORY_ICONS[item.category];
            const busy = busyId === item.id;
            return (
              <div
                key={item.id}
                className={cn(
                  'flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 transition-opacity',
                  busy && 'opacity-50 pointer-events-none'
                )}
              >
                <div className="h-9 w-9 shrink-0 rounded-lg bg-muted flex items-center justify-center">
                  <Icon className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium truncate">{item.title}</p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {item.subtitle ? `${item.subtitle} · ` : ''}
                    Deleted {formatWhen(item.deletedAt)}
                    {item.deletedBy ? ` by ${item.deletedBy}` : ''}
                  </p>
                </div>
                <div className="flex w-full items-center justify-end gap-2 sm:w-auto sm:shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 text-[12px] rounded-lg"
                    onClick={() => handleRestore(item)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Restore
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 gap-1.5 text-[12px] rounded-lg text-destructive hover:text-destructive hover:bg-destructive/10"
                    onClick={() => handlePurge(item)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete forever
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-border bg-card/50 px-4 py-3">
        <AlertTriangle className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
        <p className="text-[11px] text-muted-foreground leading-relaxed">
          Items in the Bin keep all their data and files. "Delete forever" removes the item
          and its stored files permanently — this cannot be undone.
        </p>
      </div>
    </div>
  );
}
