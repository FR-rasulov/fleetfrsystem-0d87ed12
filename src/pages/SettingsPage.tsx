import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Reorder, useDragControls } from 'framer-motion';
import { useFleet } from '@/store/FleetContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Plus, Trash2, GripVertical, X, Pencil, Check, Search,
  ChevronUp, ChevronDown, Layers, Wallet, Truck, Wrench, CheckCheck,
} from 'lucide-react';
import { v4 as uuid } from 'uuid';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { WorkflowStatus, ResolutionMethod, OperationalOutcome } from '@/types';
import type { AutoStatusSyncConfig } from '@/lib/vehicleStatusSync';

/** Curated fleet palette — matches the app's status tones instead of the OS color wheel. */
const FLEET_COLORS: { name: string; value: string }[] = [
  { name: 'Blue', value: '#3b82f6' },
  { name: 'Amber', value: '#f59e0b' },
  { name: 'Emerald', value: '#10b981' },
  { name: 'Red', value: '#ef4444' },
  { name: 'Purple', value: '#a855f7' },
  { name: 'Sky', value: '#0ea5e9' },
  { name: 'Indigo', value: '#6366f1' },
  { name: 'Slate', value: '#64748b' },
];

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Persist a list update, then offer a single-click undo for the removed row. */
function undoableRemove<T>(
  label: string,
  name: string,
  items: T[],
  index: number,
  apply: (next: T[]) => void,
) {
  const removed = items[index];
  const next = items.filter((_, i) => i !== index);
  apply(next);
  toast(`“${name}” removed`, {
    description: `${label} updated`,
    duration: 7000,
    action: {
      label: 'Undo',
      onClick: () => {
        const restored = [...next];
        restored.splice(index, 0, removed);
        apply(restored);
      },
    },
  });
}

function SectionHeader({ title, description, count, children }: {
  title: string;
  description: string;
  count?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {children}
        {count !== undefined && (
          <span className="text-[11px] font-medium tabular-nums px-2 py-0.5 rounded-full border border-border bg-muted/40 text-muted-foreground">
            {count}
          </span>
        )}
      </div>
    </div>
  );
}

function ListSearch({ value, onChange, placeholder }: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative mb-3">
      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-8 pl-8 text-xs"
        aria-label={placeholder}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          aria-label="Clear filter"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

function DynamicListSection({ title, description, items, onSave }: {
  title: string;
  description: string;
  items: string[];
  onSave: (items: string[]) => void;
}) {
  const [newItem, setNewItem] = useState('');
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editValue, setEditValue] = useState('');
  const [filter, setFilter] = useState('');

  const addItem = () => {
    const value = newItem.trim();
    if (!value) return;
    if (items.some((i) => i.toLowerCase() === value.toLowerCase())) {
      toast.error(`“${value}” already exists`);
      return;
    }
    onSave([...items, value]);
    toast.success(`Added “${value}”`, { description: title });
    setNewItem('');
  };
  const removeItem = (idx: number) => undoableRemove(title, items[idx], items, idx, onSave);
  const saveEdit = (idx: number) => {
    const value = editValue.trim();
    if (!value) return;
    const updated = [...items];
    updated[idx] = value;
    onSave(updated);
    setEditingIdx(null);
  };

  const visible = filter.trim()
    ? items.map((item, idx) => ({ item, idx })).filter(({ item }) =>
        item.toLowerCase().includes(filter.trim().toLowerCase()),
      )
    : items.map((item, idx) => ({ item, idx }));

  return (
    <div className="surface-1 rounded-lg border border-border p-4 sm:p-5">
      <SectionHeader title={title} description={description} count={items.length} />
      <div className="flex gap-2 mb-3">
        <Input
          placeholder={`Add ${title.toLowerCase().replace(/s$/, '')}…`}
          value={newItem}
          onChange={(e) => setNewItem(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addItem()}
          className="flex-1 h-9"
        />
        <Button size="sm" onClick={addItem} disabled={!newItem.trim()}>
          <Plus className="h-3.5 w-3.5 mr-1" /> Add
        </Button>
      </div>
      {items.length > 5 && (
        <ListSearch value={filter} onChange={setFilter} placeholder={`Filter ${title.toLowerCase()}…`} />
      )}
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">No items yet.</p>
      ) : visible.length === 0 ? (
        <p className="text-xs text-muted-foreground">No matches for “{filter.trim()}”.</p>
      ) : (
        <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1 scrollbar-none">
          {visible.map(({ item, idx }) => (
            <div key={`${item}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-accent/30">
              {editingIdx === idx ? (
                <div className="flex items-center gap-2 flex-1">
                  <Input
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && saveEdit(idx)}
                    className="h-7 text-sm flex-1"
                    autoFocus
                  />
                  <button onClick={() => saveEdit(idx)} className="text-primary" aria-label="Save"><Check className="h-3.5 w-3.5" /></button>
                  <button onClick={() => setEditingIdx(null)} className="text-muted-foreground" aria-label="Cancel"><X className="h-3.5 w-3.5" /></button>
                </div>
              ) : (
                <>
                  <span className="text-sm truncate">{item}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button onClick={() => { setEditingIdx(idx); setEditValue(item); }} className="text-muted-foreground hover:text-foreground p-0.5" aria-label={`Rename ${item}`}><Pencil className="h-3.5 w-3.5" /></button>
                    <button onClick={() => removeItem(idx)} className="text-muted-foreground hover:text-destructive p-0.5" aria-label={`Delete ${item}`}><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function IdNameListSection<T extends { id: string; name: string }>({ title, description, items, onSave }: {
  title: string;
  description: string;
  items: T[];
  onSave: (items: T[]) => void;
}) {
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [filter, setFilter] = useState('');

  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || uuid().slice(0, 8);

  const add = () => {
    const name = newName.trim();
    if (!name) return;
    if (items.some((i) => i.name.toLowerCase() === name.toLowerCase())) {
      toast.error(`“${name}” already exists`);
      return;
    }
    let id = slug(name);
    while (items.some((i) => i.id === id)) id = `${id}-${Math.random().toString(36).slice(2, 5)}`;
    onSave([...items, { id, name } as T]);
    toast.success(`Added “${name}”`, { description: title });
    setNewName('');
  };
  const remove = (idx: number) => undoableRemove(title, items[idx].name, items, idx, onSave);
  const saveEdit = (id: string) => {
    const name = editValue.trim();
    if (!name) return;
    onSave(items.map((i) => (i.id === id ? { ...i, name } : i)));
    setEditingId(null);
  };

  const visible = filter.trim()
    ? items.filter((i) => i.name.toLowerCase().includes(filter.trim().toLowerCase()))
    : items;

  return (
    <div className="surface-1 rounded-lg border border-border p-4 sm:p-5">
      <SectionHeader title={title} description={description} count={items.length} />
      <div className="flex gap-2 mb-3">
        <Input
          placeholder={`Add ${title.toLowerCase().replace(/s$/, '')}…`}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          className="flex-1 h-9"
        />
        <Button size="sm" onClick={add} disabled={!newName.trim()}><Plus className="h-3.5 w-3.5 mr-1" /> Add</Button>
      </div>
      {items.length > 5 && (
        <ListSearch value={filter} onChange={setFilter} placeholder={`Filter ${title.toLowerCase()}…`} />
      )}
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">No items yet.</p>
      ) : visible.length === 0 ? (
        <p className="text-xs text-muted-foreground">No matches for “{filter.trim()}”.</p>
      ) : (
        <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1 scrollbar-none">
          {visible.map((item) => {
            const idx = items.findIndex((i) => i.id === item.id);
            return (
              <div key={item.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-accent/30">
                {editingId === item.id ? (
                  <div className="flex items-center gap-2 flex-1">
                    <Input
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && saveEdit(item.id)}
                      className="h-7 text-sm flex-1"
                      autoFocus
                    />
                    <button onClick={() => saveEdit(item.id)} className="text-primary" aria-label="Save"><Check className="h-3.5 w-3.5" /></button>
                    <button onClick={() => setEditingId(null)} className="text-muted-foreground" aria-label="Cancel"><X className="h-3.5 w-3.5" /></button>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-col min-w-0">
                      <span className="text-sm truncate">{item.name}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button onClick={() => { setEditingId(item.id); setEditValue(item.name); }} className="text-muted-foreground hover:text-foreground p-0.5" aria-label={`Rename ${item.name}`}><Pencil className="h-3.5 w-3.5" /></button>
                      <button onClick={() => remove(idx)} className="text-muted-foreground hover:text-destructive p-0.5" aria-label={`Delete ${item.name}`}><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function StatusColorPicker({ value, onChange, label }: {
  value: string;
  onChange: (hex: string) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [hex, setHex] = useState(value);

  useEffect(() => setHex(value), [value]);

  const commitHex = () => {
    const next = hex.trim().startsWith('#') ? hex.trim() : `#${hex.trim()}`;
    if (HEX_RE.test(next)) {
      onChange(next.toLowerCase());
      setOpen(false);
    } else {
      toast.error('Enter a valid hex color', { description: 'Example: #3b82f6' });
      setHex(value);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="h-7 w-7 shrink-0 rounded-md border border-border shadow-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          style={{ backgroundColor: value }}
          aria-label={`${label} color`}
          title={value}
        />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-3">
        <p className="text-[11px] text-muted-foreground font-medium mb-2">Fleet colors</p>
        <div className="grid grid-cols-4 gap-1.5 mb-3">
          {FLEET_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => { onChange(c.value); setOpen(false); }}
              className={cn(
                'h-8 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
                value.toLowerCase() === c.value ? 'border-foreground ring-2 ring-ring ring-offset-1 ring-offset-background' : 'border-border',
              )}
              style={{ backgroundColor: c.value }}
              aria-label={c.name}
              title={c.name}
            />
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground font-medium mb-1.5">Custom hex</p>
        <div className="flex items-center gap-1.5">
          <Input
            value={hex}
            onChange={(e) => setHex(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && commitHex()}
            className="h-7 text-xs font-mono"
            aria-label="Custom hex color"
          />
          <Button size="sm" className="h-7 px-2" onClick={commitHex} aria-label="Apply custom color">
            <Check className="h-3.5 w-3.5" />
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function StatusRow({ status, index, total, onCommit, onDelete, onMove }: {
  status: WorkflowStatus;
  index: number;
  total: number;
  onCommit: (updates: Partial<WorkflowStatus>) => void;
  onDelete: () => void;
  onMove: (to: number) => void;
}) {
  const controls = useDragControls();
  const [name, setName] = useState(status.name);

  useEffect(() => setName(status.name), [status.name]);

  const commitName = () => {
    const value = name.trim();
    if (!value) { setName(status.name); return; }
    if (value !== status.name) onCommit({ name: value });
  };

  return (
    <Reorder.Item
      value={status}
      dragListener={false}
      dragControls={controls}
      className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-2 rounded-md bg-accent/30 border border-transparent hover:border-border transition-colors"
    >
      <button
        type="button"
        onPointerDown={(e) => controls.start(e)}
        className="cursor-grab active:cursor-grabbing text-muted-foreground/60 hover:text-foreground touch-none p-0.5"
        aria-label={`Drag to reorder ${status.name}`}
        title="Drag to reorder"
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <StatusColorPicker value={status.color} onChange={(color) => onCommit({ color })} label={status.name} />
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={commitName}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { commitName(); (e.target as HTMLInputElement).blur(); }
          if (e.key === 'Escape') setName(status.name);
        }}
        className="flex-1 h-8 text-sm min-w-0"
        aria-label={`${status.name} label`}
      />
      <button
        type="button"
        onClick={() => onCommit({ isFinal: !status.isFinal })}
        aria-pressed={status.isFinal}
        className={cn(
          'hidden sm:inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors shrink-0',
          status.isFinal
            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500'
            : 'border-border text-muted-foreground hover:text-foreground',
        )}
        title="Cases in this status are treated as closed"
      >
        {status.isFinal && <Check className="h-2.5 w-2.5" />} Final
      </button>
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={() => onMove(index - 1)}
          disabled={index === 0}
          className="p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-25 disabled:hover:text-muted-foreground"
          aria-label={`Move ${status.name} up`}
        >
          <ChevronUp className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onMove(index + 1)}
          disabled={index === total - 1}
          className="p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-25 disabled:hover:text-muted-foreground"
          aria-label={`Move ${status.name} down`}
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="p-0.5 ml-0.5 text-muted-foreground hover:text-destructive"
          aria-label={`Delete ${status.name}`}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </Reorder.Item>
  );
}

function PartyMethodMatrix() {
  const { state, setPartyMethodMap } = useFleet();
  const parties = state.dropdowns.responsibleParties;
  const methods = state.resolutionMethods;
  const map = state.partyMethodMap || {};

  const toggle = (party: string, methodId: string) => {
    const current = new Set(map[party] || []);
    if (current.has(methodId)) current.delete(methodId);
    else current.add(methodId);
    setPartyMethodMap({ ...map, [party]: Array.from(current) });
  };

  if (parties.length === 0 || methods.length === 0) {
    return (
      <div className="surface-1 rounded-lg border border-border p-4 sm:p-5 xl:col-span-2">
        <h2 className="text-sm font-semibold mb-1">Party → Resolution Method Mapping</h2>
        <p className="text-xs text-muted-foreground">Add at least one responsible party and one resolution method to configure mapping.</p>
      </div>
    );
  }

  return (
    <div className="surface-1 rounded-lg border border-border p-4 sm:p-5 xl:col-span-2">
      <SectionHeader
        title="Party → Resolution Method Mapping"
        description="Tap a cell to allow or block that resolution method for the party."
        count={`${parties.length} × ${methods.length}`}
      />
      <div className="overflow-x-auto -mx-1 px-1">
        <table className="w-full text-xs border-separate border-spacing-0 min-w-[640px]">
          <thead>
            <tr>
              <th className="text-left font-medium text-muted-foreground text-[11px] py-2 pr-4 border-b border-border">
                Party
              </th>
              {methods.map((m) => (
                <th
                  key={m.id}
                  className="text-center font-medium text-muted-foreground text-[11px] py-2 px-2 border-b border-border whitespace-nowrap"
                >
                  {m.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {parties.map((p) => (
              <tr key={p} className="hover:bg-accent/20 transition-colors">
                <td className="py-2 pr-4 font-medium whitespace-nowrap border-b border-border/60">{p}</td>
                {methods.map((m) => {
                  const checked = (map[p] || []).includes(m.id);
                  return (
                    <td key={m.id} className="text-center py-1.5 px-2 border-b border-border/60">
                      <button
                        type="button"
                        onClick={() => toggle(p, m.id)}
                        aria-pressed={checked}
                        aria-label={`${p} → ${m.name}`}
                        className={cn(
                          'mx-auto flex h-6 w-6 items-center justify-center rounded-md border transition-colors',
                          checked
                            ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                            : 'border-border bg-muted/30 text-transparent hover:border-primary/40 hover:bg-primary/10',
                        )}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AutoStatusSyncSection() {
  const { state, setAutoStatusSync } = useFleet();
  const config = state.autoStatusSync;
  const categories = state.dropdowns.categories;
  const vehicleStatuses = state.dropdowns.vehicleStatuses;
  const [saving, setSaving] = useState(false);

  const save = async (next: AutoStatusSyncConfig) => {
    if (saving) return;
    setSaving(true);
    const ok = await setAutoStatusSync(next);
    setSaving(false);
    if (ok) {
      toast.success('Auto-sync settings saved', { description: 'Shared for this organization.' });
    } else {
      toast.error('Could not save auto-sync settings. Please try again.');
    }
  };

  const setCategoryStatus = (category: string, value: string) => {
    const map = { ...config.categoryStatusMap };
    if (value === '__none__') delete map[category];
    else map[category] = value;
    void save({ ...config, categoryStatusMap: map });
  };

  return (
    <div className="surface-1 rounded-lg border border-border p-4 sm:p-5 xl:col-span-2">
      <SectionHeader
        title="Auto-sync vehicle status with case lifecycle"
        description="Saved per organization and shared across authorized users in this organization."
        count={config.enabled ? 'On' : 'Off'}
      />
      <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/20 p-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <p className="text-sm font-medium">Auto-sync vehicle status with case lifecycle</p>
          <p className="text-xs text-muted-foreground">
            Default is OFF for every organization. Enabling it affects future case events only; it
            does not rewrite historical cases. When OFF, case changes never alter vehicle status,
            and manual status controls stay available.
          </p>
        </div>
        <label className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          {saving ? 'Saving…' : config.enabled ? 'On' : 'Off'}
          <Switch
            checked={config.enabled}
            disabled={saving}
            onCheckedChange={(checked) => void save({ ...config, enabled: checked })}
            aria-label="Auto-sync vehicle status with case lifecycle"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <p className="text-xs font-semibold">Category → vehicle status mapping</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Uses the configured case categories and configured vehicle statuses. Categories left
            unmapped never change a vehicle. Linked trucks or trailers are never changed.
          </p>
          {categories.length === 0 || vehicleStatuses.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Add at least one case category and one vehicle status to configure mapping.
            </p>
          ) : (
            <div className="mt-2 max-h-[320px] space-y-1.5 overflow-y-auto pr-1">
              {categories.map((category) => {
                const current = config.categoryStatusMap[category] || '__none__';
                return (
                  <div key={category} className="flex items-center justify-between gap-2 rounded-md bg-accent/30 px-2.5 py-1.5">
                    <span className="min-w-0 truncate text-xs font-medium">{category}</span>
                    <Select
                      value={current}
                      onValueChange={(v) => setCategoryStatus(category, v)}
                      disabled={saving}
                    >
                      <SelectTrigger className="h-8 w-[180px] shrink-0 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">No automatic status</SelectItem>
                        {vehicleStatuses.map((status) => (
                          <SelectItem key={status} value={status}>{status}</SelectItem>
                        ))}
                        {current !== '__none__' && !vehicleStatuses.includes(current) && (
                          <SelectItem value={current}>{current} (not configured)</SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div>
          <p className="text-xs font-semibold">Vehicle release status</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Status offered when a case becomes Resolved or Closed. Choose one of the organization's
            configured vehicle statuses. If none is chosen, a configured status named “Active” is
            used when it exists; otherwise the release option is not offered.
          </p>
          <div className="mt-2">
            <Select
              value={config.releaseStatusName || '__none__'}
              onValueChange={(v) =>
                void save({ ...config, releaseStatusName: v === '__none__' ? '' : v })
              }
              disabled={saving}
            >
              <SelectTrigger className="h-8 text-xs sm:w-[240px]">
                <SelectValue placeholder="Select configured vehicle status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">No explicit release status</SelectItem>
                {vehicleStatuses.map((status) => (
                  <SelectItem key={status} value={status}>{status}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            When a case becomes final, dispatch is offered “Mark vehicle …” or “Keep current
            status.” Release is not offered while another unresolved grounding case affects the
            same unit.
          </p>
        </div>
      </div>
    </div>
  );
}

const SETTINGS_TABS = [
  {
    value: 'workflows',
    label: 'Cases & Workflows',
    icon: Layers,
    blurb: 'Statuses, issue categories and operational outcomes that shape every case.',
  },
  {
    value: 'finance',
    label: 'Finance & Resolution',
    icon: Wallet,
    blurb: 'Responsible parties, payment methods, resolution methods and their mapping.',
  },
  {
    value: 'fleet',
    label: 'Fleet & Assets',
    icon: Truck,
    blurb: 'Vehicle statuses, truck and trailer models, and lease providers.',
  },
  {
    value: 'vendors',
    label: 'Shops & Vendors',
    icon: Wrench,
    blurb: 'Services offered across the preferred repair and towing network.',
  },
] as const;

type SettingsTab = (typeof SETTINGS_TABS)[number]['value'];
const TAB_VALUES = SETTINGS_TABS.map((t) => t.value) as readonly SettingsTab[];

type SaveState = 'idle' | 'saving' | 'saved';

export default function SettingsPage() {
  const { state, setStatuses, setDropdowns, setResolutionMethods, setOperationalOutcomes } = useFleet();
  const [params, setParams] = useSearchParams();
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const saveTimer = useRef<number | null>(null);

  // Local ordered list is the source of truth for edits. Handlers mutate this
  // ref, so a rename → recolor → reorder fired faster than the context
  // round-trip always builds on the newest list instead of a stale prop.
  const [statuses, setLocalStatuses] = useState<WorkflowStatus[]>(state.statuses);
  const statusesRef = useRef<WorkflowStatus[]>(state.statuses);
  const lastSyncedRef = useRef<WorkflowStatus[]>(state.statuses);

  useEffect(() => {
    if (lastSyncedRef.current === state.statuses) return;
    lastSyncedRef.current = state.statuses;
    statusesRef.current = state.statuses;
    setLocalStatuses(state.statuses);
  }, [state.statuses]);

  useEffect(() => () => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
  }, []);

  const tabParam = params.get('tab');
  const activeTab: SettingsTab = TAB_VALUES.includes(tabParam as SettingsTab)
    ? (tabParam as SettingsTab)
    : 'workflows';
  const activeMeta = SETTINGS_TABS.find((t) => t.value === activeTab) ?? SETTINGS_TABS[0];

  const handleTabChange = (value: string) => {
    if (!TAB_VALUES.includes(value as SettingsTab)) return;
    const next = new URLSearchParams(params);
    next.set('tab', value);
    setParams(next, { replace: true });
  };

  /** Statuses persist immediately — no hidden "Save Changes" step to forget. */
  const persist = (next: WorkflowStatus[]) => {
    const normalized = next.map((s, i) => ({ ...s, order: i }));
    statusesRef.current = normalized;
    lastSyncedRef.current = normalized;
    setLocalStatuses(normalized);
    setStatuses(normalized);
    setSaveState('saving');
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => setSaveState('saved'), 450);
  };

  /** Always reduce the freshest local list, never the rendered prop. */
  const commitStatuses = (mutate: (prev: WorkflowStatus[]) => WorkflowStatus[]) => {
    persist(mutate(statusesRef.current));
  };

  const addStatus = () => {
    const newStatus: WorkflowStatus = {
      id: uuid(),
      name: 'New Status',
      color: FLEET_COLORS[0].value,
      order: statusesRef.current.length,
      isFinal: false,
    };
    commitStatuses((prev) => [...prev, newStatus]);
    toast.success('Status added', { description: 'Rename it and pick a color.' });
  };

  const updateStatus = (id: string, updates: Partial<WorkflowStatus>) => {
    commitStatuses((prev) => prev.map((s) => (s.id === id ? { ...s, ...updates } : s)));
  };

  const removeStatus = (status: WorkflowStatus) => {
    const inUse = state.cases.filter((c) => c.statusId === status.id).length;
    if (inUse > 0) {
      toast.error(`Cannot delete “${status.name}”`, {
        description: `${inUse} active case${inUse === 1 ? ' is' : 's are'} currently assigned to this status.`,
      });
      return;
    }
    const index = statusesRef.current.findIndex((s) => s.id === status.id);
    if (index === -1) return;
    undoableRemove('Workflow statuses', status.name, statusesRef.current, index, persist);
  };

  const moveStatus = (from: number, to: number) => {
    commitStatuses((prev) => {
      if (to < 0 || to >= prev.length || from === to) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const updateDropdownList = (
    key: 'paymentMethods' | 'categories' | 'responsibleParties' | 'vehicleStatuses' | 'leaseProviders' | 'truckModels' | 'trailerModels' | 'shopServices',
    items: string[],
  ) => {
    setDropdowns({ ...state.dropdowns, [key]: items });
  };

  return (
    <div className="max-w-6xl mx-auto animate-fade-in px-3 sm:px-0">
      <div className="mb-5">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">Configure the lists and rules that drive the workspace.</p>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList className="w-full justify-start overflow-x-auto h-auto p-1 gap-1 bg-muted/40 border border-border rounded-lg scrollbar-none">
          {SETTINGS_TABS.map(({ value, label, icon: Icon }) => (
            <TabsTrigger
              key={value}
              value={value}
              className="shrink-0 gap-1.5 rounded-md px-2.5 sm:px-3 py-2 text-xs sm:text-sm text-muted-foreground data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm data-[state=active]:border data-[state=active]:border-border transition-colors"
            >
              <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span>{label}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        <p className="hidden sm:block text-xs text-muted-foreground mt-3">{activeMeta.blurb}</p>

        {/* CASES & WORKFLOWS */}
        <TabsContent value="workflows" className="mt-3 grid grid-cols-1 xl:grid-cols-2 gap-4 animate-fade-in">
          <AutoStatusSyncSection />
          <div className="surface-1 rounded-lg border border-border p-4 sm:p-5 xl:col-span-2">
            <SectionHeader
              title="Workflow Statuses"
              description="Drag the handle (or use the arrows) to set the order cases move through."
              count={statuses.length}
            >
              <span className="hidden sm:flex items-center gap-1 text-[11px] text-muted-foreground">
                {saveState === 'saving' ? (
                  <>Saving…</>
                ) : saveState === 'saved' ? (
                  <><CheckCheck className="h-3 w-3 text-emerald-500" /> Saved</>
                ) : (
                  <>Changes save automatically</>
                )}
              </span>
              <Button variant="ghost" size="sm" onClick={addStatus}>
                <Plus className="h-3.5 w-3.5 mr-1" /> Add
              </Button>
            </SectionHeader>
            {statuses.length === 0 ? (
              <p className="text-xs text-muted-foreground">No statuses yet.</p>
            ) : (
              <Reorder.Group axis="y" values={statuses} onReorder={(next) => persist(next)} className="space-y-2">
                {statuses.map((s, idx) => (
                  <StatusRow
                    key={s.id}
                    status={s}
                    index={idx}
                    total={statuses.length}
                    onCommit={(updates) => updateStatus(s.id, updates)}
                    onDelete={() => removeStatus(s)}
                    onMove={(to) => moveStatus(idx, to)}
                  />
                ))}
              </Reorder.Group>
            )}
          </div>

          <DynamicListSection
            title="Issue Categories"
            description="Manage issue categories for cases"
            items={state.dropdowns.categories}
            onSave={(items) => updateDropdownList('categories', items)}
          />
          <IdNameListSection<OperationalOutcome>
            title="Operational Outcomes"
            description="Operational result tags (Planned at Yard, Driver Fixed, etc.)"
            items={state.operationalOutcomes}
            onSave={setOperationalOutcomes}
          />
        </TabsContent>

        {/* FINANCE & RESOLUTION */}
        <TabsContent value="finance" className="mt-3 grid grid-cols-1 xl:grid-cols-2 gap-4 animate-fade-in">
          <DynamicListSection
            title="Responsible Parties"
            description="Manage responsible party options for cases"
            items={state.dropdowns.responsibleParties}
            onSave={(items) => updateDropdownList('responsibleParties', items)}
          />
          <IdNameListSection<ResolutionMethod>
            title="Resolution Methods"
            description="How a case was financially resolved (EFS, FleetOne, Insurance Claim, etc.)"
            items={state.resolutionMethods}
            onSave={setResolutionMethods}
          />
          <DynamicListSection
            title="Payment Methods"
            description="Manage available payment methods for cases"
            items={state.dropdowns.paymentMethods}
            onSave={(items) => updateDropdownList('paymentMethods', items)}
          />
          <PartyMethodMatrix />
        </TabsContent>

        {/* FLEET & ASSETS */}
        <TabsContent value="fleet" className="mt-3 grid grid-cols-1 xl:grid-cols-2 gap-4 animate-fade-in">
          <DynamicListSection
            title="Vehicle Statuses"
            description="Manage statuses available for trucks and trailers"
            items={state.dropdowns.vehicleStatuses}
            onSave={(items) => updateDropdownList('vehicleStatuses', items)}
          />
          <DynamicListSection
            title="Truck Models"
            description="Available truck models (Freightliner Cascadia, Volvo VNL, etc.)"
            items={state.dropdowns.truckModels || []}
            onSave={(items) => updateDropdownList('truckModels', items)}
          />
          <DynamicListSection
            title="Trailer Models"
            description="Available trailer models (Great Dane, Utility Reefer, etc.)"
            items={state.dropdowns.trailerModels || []}
            onSave={(items) => updateDropdownList('trailerModels', items)}
          />
          <DynamicListSection
            title="Lease Providers"
            description="Companies that provide leased vehicles (Penske, Ryder, etc.)"
            items={state.dropdowns.leaseProviders}
            onSave={(items) => updateDropdownList('leaseProviders', items)}
          />
        </TabsContent>

        {/* SHOPS & VENDORS */}
        <TabsContent value="vendors" className="mt-3 grid grid-cols-1 xl:grid-cols-2 gap-4 animate-fade-in">
          <DynamicListSection
            title="Shop Services"
            description="Service types offered by repair shops (Tires, Brakes, Welding, etc.)"
            items={state.dropdowns.shopServices || []}
            onSave={(items) => updateDropdownList('shopServices', items)}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
