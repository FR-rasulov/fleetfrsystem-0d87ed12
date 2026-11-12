import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFleet } from '@/store/FleetContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Plus, Trash2, GripVertical, X, Pencil, Check,
  Layers, Wallet, Truck, Wrench,
} from 'lucide-react';
import { v4 as uuid } from 'uuid';
import { toast } from 'sonner';
import type { WorkflowStatus, ResolutionMethod, OperationalOutcome } from '@/types';

function DynamicListSection({ title, description, items, onSave }: {
  title: string;
  description: string;
  items: string[];
  onSave: (items: string[]) => void;
}) {
  const [newItem, setNewItem] = useState('');
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editValue, setEditValue] = useState('');

  const addItem = () => {
    if (!newItem.trim() || items.includes(newItem.trim())) return;
    onSave([...items, newItem.trim()]);
    setNewItem('');
  };
  const removeItem = (idx: number) => onSave(items.filter((_, i) => i !== idx));
  const saveEdit = (idx: number) => {
    if (!editValue.trim()) return;
    const updated = [...items];
    updated[idx] = editValue.trim();
    onSave(updated);
    setEditingIdx(null);
  };

  return (
    <div className="surface-1 rounded-lg border border-border p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
        </div>
        <span className="shrink-0 text-[10px] font-medium tabular-nums px-2 py-0.5 rounded-full border border-border bg-muted/40 text-muted-foreground">
          {items.length}
        </span>
      </div>
      <div className="flex gap-2 mb-4">
        <Input placeholder={`Add ${title.toLowerCase().replace(/s$/, '')}...`} value={newItem}
          onChange={e => setNewItem(e.target.value)} onKeyDown={e => e.key === 'Enter' && addItem()} className="flex-1" />
        <Button size="sm" onClick={addItem} disabled={!newItem.trim()}>
          <Plus className="h-3.5 w-3.5 mr-1" /> Add
        </Button>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">No items</p>
      ) : (
        <div className="space-y-1.5">
          {items.map((item, idx) => (
            <div key={`${item}-${idx}`} className="flex items-center justify-between px-3 py-2 rounded-md bg-accent/30">
              {editingIdx === idx ? (
                <div className="flex items-center gap-2 flex-1">
                  <Input value={editValue} onChange={e => setEditValue(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && saveEdit(idx)} className="h-7 text-sm flex-1" autoFocus />
                  <button onClick={() => saveEdit(idx)} className="text-primary"><Check className="h-3.5 w-3.5" /></button>
                  <button onClick={() => setEditingIdx(null)} className="text-muted-foreground"><X className="h-3.5 w-3.5" /></button>
                </div>
              ) : (
                <>
                  <span className="text-sm">{item}</span>
                  <div className="flex items-center gap-1">
                    <button onClick={() => { setEditingIdx(idx); setEditValue(item); }} className="text-muted-foreground hover:text-foreground"><Pencil className="h-3.5 w-3.5" /></button>
                    <button onClick={() => removeItem(idx)} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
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

function IdNameListSection<T extends { id: string; name: string }>({
  title, description, items, onSave,
}: { title: string; description: string; items: T[]; onSave: (items: T[]) => void }) {
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || uuid().slice(0, 8);

  const add = () => {
    const name = newName.trim();
    if (!name) return;
    if (items.some(i => i.name.toLowerCase() === name.toLowerCase())) return;
    let id = slug(name);
    while (items.some(i => i.id === id)) id = `${id}-${Math.random().toString(36).slice(2, 5)}`;
    onSave([...items, { id, name } as T]);
    setNewName('');
  };
  const remove = (id: string) => onSave(items.filter(i => i.id !== id));
  const saveEdit = (id: string) => {
    const name = editValue.trim();
    if (!name) return;
    onSave(items.map(i => i.id === id ? { ...i, name } : i));
    setEditingId(null);
  };

  return (
    <div className="surface-1 rounded-lg border border-border p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
        </div>
        <span className="shrink-0 text-[10px] font-medium tabular-nums px-2 py-0.5 rounded-full border border-border bg-muted/40 text-muted-foreground">
          {items.length}
        </span>
      </div>
      <div className="flex gap-2 mb-4">
        <Input placeholder={`Add ${title.toLowerCase().replace(/s$/, '')}...`} value={newName}
          onChange={e => setNewName(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} className="flex-1" />
        <Button size="sm" onClick={add} disabled={!newName.trim()}><Plus className="h-3.5 w-3.5 mr-1" /> Add</Button>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">No items</p>
      ) : (
        <div className="space-y-1.5">
          {items.map(item => (
            <div key={item.id} className="flex items-center justify-between px-3 py-2 rounded-md bg-accent/30">
              {editingId === item.id ? (
                <div className="flex items-center gap-2 flex-1">
                  <Input value={editValue} onChange={e => setEditValue(e.target.value)} onKeyDown={e => e.key === 'Enter' && saveEdit(item.id)} className="h-7 text-sm flex-1" autoFocus />
                  <button onClick={() => saveEdit(item.id)} className="text-primary"><Check className="h-3.5 w-3.5" /></button>
                  <button onClick={() => setEditingId(null)} className="text-muted-foreground"><X className="h-3.5 w-3.5" /></button>
                </div>
              ) : (
                <>
                  <div className="flex flex-col">
                    <span className="text-sm">{item.name}</span>
                    <span className="text-[10px] text-muted-foreground font-mono">{item.id}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => { setEditingId(item.id); setEditValue(item.name); }} className="text-muted-foreground hover:text-foreground"><Pencil className="h-3.5 w-3.5" /></button>
                    <button onClick={() => remove(item.id)} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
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
      <div className="surface-1 rounded-lg border border-border p-5">
        <h2 className="text-sm font-semibold mb-1">Party → Resolution Method Mapping</h2>
        <p className="text-xs text-muted-foreground">Add at least one responsible party and one resolution method to configure mapping.</p>
      </div>
    );
  }

  return (
    <div className="surface-1 rounded-lg border border-border p-5">
      <div className="mb-4">
        <h2 className="text-sm font-semibold">Party → Resolution Method Mapping</h2>
        <p className="text-xs text-muted-foreground mt-0.5">For each responsible party, choose which resolution methods are allowed.</p>
      </div>
      <div className="overflow-x-auto -mx-1 px-1">
        <table className="w-full text-xs min-w-[520px]">
          <thead>
            <tr className="border-b border-border">
              <th className="text-left font-medium text-muted-foreground uppercase tracking-wider py-2 pr-3">Party</th>
              {methods.map(m => (
                <th key={m.id} className="text-center font-medium text-muted-foreground uppercase tracking-wider py-2 px-2 whitespace-nowrap">{m.name}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {parties.map(p => (
              <tr key={p}>
                <td className="py-2 pr-3 font-medium">{p}</td>
                {methods.map(m => {
                  const checked = (map[p] || []).includes(m.id);
                  return (
                    <td key={m.id} className="text-center py-2 px-2">
                      <input type="checkbox" checked={checked} onChange={() => toggle(p, m.id)} className="cursor-pointer" aria-label={`${p} → ${m.name}`} />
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
const TAB_VALUES = SETTINGS_TABS.map(t => t.value) as readonly SettingsTab[];

export default function SettingsPage() {
  const { state, setStatuses, setDropdowns, setResolutionMethods, setOperationalOutcomes } = useFleet();
  const [params, setParams] = useSearchParams();
  const [statuses, setLocalStatuses] = useState<WorkflowStatus[]>(state.statuses);
  const [dirty, setDirty] = useState(false);

  const tabParam = params.get('tab');
  const activeTab: SettingsTab = TAB_VALUES.includes(tabParam as SettingsTab)
    ? (tabParam as SettingsTab)
    : 'workflows';
  const activeMeta = SETTINGS_TABS.find(t => t.value === activeTab) ?? SETTINGS_TABS[0];

  const handleTabChange = (value: string) => {
    if (!TAB_VALUES.includes(value as SettingsTab)) return;
    const next = new URLSearchParams(params);
    next.set('tab', value);
    setParams(next, { replace: true });
  };

  const updateStatus = (id: string, updates: Partial<WorkflowStatus>) => {
    setLocalStatuses(prev => prev.map(s => s.id === id ? { ...s, ...updates } : s));
    setDirty(true);
  };
  const addStatus = () => {
    const newS: WorkflowStatus = { id: uuid(), name: 'New Status', color: '#6b7280', order: statuses.length, isFinal: false };
    setLocalStatuses(prev => [...prev, newS]);
    setDirty(true);
  };
  const removeStatus = (id: string) => {
    const inUse = state.cases.some(c => c.statusId === id);
    if (inUse) {
      toast.error('Cannot delete a status that is in use by cases.');
      return;
    }
    setLocalStatuses(prev => prev.filter(s => s.id !== id));
    setDirty(true);
  };
  const saveStatuses = () => { setStatuses(statuses.map((s, i) => ({ ...s, order: i }))); setDirty(false); };

  const updateDropdownList = (key: 'paymentMethods' | 'categories' | 'responsibleParties' | 'vehicleStatuses' | 'leaseProviders' | 'truckModels' | 'trailerModels' | 'shopServices', items: string[]) => {
    setDropdowns({ ...state.dropdowns, [key]: items });
  };

  return (
    <div className="max-w-4xl mx-auto animate-fade-in px-3 sm:px-0">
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
        <TabsContent value="workflows" className="mt-3 space-y-4 animate-fade-in">
          <div className="surface-1 rounded-lg border border-border p-5">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-sm font-semibold">Workflow Statuses</h2>
                <p className="text-xs text-muted-foreground mt-0.5">Define the statuses cases can move through</p>
              </div>
              <Button variant="ghost" size="sm" onClick={addStatus}><Plus className="h-3.5 w-3.5 mr-1" /> Add</Button>
            </div>
            {statuses.length === 0 ? (
              <p className="text-xs text-muted-foreground">No statuses</p>
            ) : (
              <div className="space-y-2">
                {statuses.map((s) => (
                  <div key={s.id} className="flex items-center gap-2 sm:gap-3 px-3 py-2 rounded-md bg-accent/30">
                    <GripVertical className="h-4 w-4 text-muted-foreground/40 shrink-0" />
                    <input type="color" value={s.color} onChange={e => updateStatus(s.id, { color: e.target.value })} className="h-6 w-6 shrink-0 rounded border-0 cursor-pointer bg-transparent" aria-label={`${s.name} color`} />
                    <Input value={s.name} onChange={e => updateStatus(s.id, { name: e.target.value })} className="flex-1 h-8 text-sm min-w-0" />
                    <label className="flex items-center gap-1.5 text-xs text-muted-foreground whitespace-nowrap">
                      <input type="checkbox" checked={s.isFinal} onChange={e => updateStatus(s.id, { isFinal: e.target.checked })} className="rounded" />
                      Final
                    </label>
                    <button onClick={() => removeStatus(s.id)} className="text-muted-foreground hover:text-destructive shrink-0" aria-label={`Delete ${s.name}`}><X className="h-3.5 w-3.5" /></button>
                  </div>
                ))}
              </div>
            )}
            {dirty && <Button onClick={saveStatuses} size="sm" className="mt-3">Save Changes</Button>}
          </div>

          <DynamicListSection title="Issue Categories" description="Manage issue categories for cases" items={state.dropdowns.categories} onSave={items => updateDropdownList('categories', items)} />
          <IdNameListSection<OperationalOutcome>
            title="Operational Outcomes"
            description="Operational result tags (Planned at Yard, Driver Fixed, etc.)"
            items={state.operationalOutcomes}
            onSave={setOperationalOutcomes}
          />
        </TabsContent>

        {/* FINANCE & RESOLUTION */}
        <TabsContent value="finance" className="mt-3 space-y-4 animate-fade-in">
          <DynamicListSection title="Responsible Parties" description="Manage responsible party options for cases" items={state.dropdowns.responsibleParties} onSave={items => updateDropdownList('responsibleParties', items)} />
          <IdNameListSection<ResolutionMethod>
            title="Resolution Methods"
            description="How a case was financially resolved (EFS, FleetOne, Insurance Claim, etc.)"
            items={state.resolutionMethods}
            onSave={setResolutionMethods}
          />
          <DynamicListSection title="Payment Methods" description="Manage available payment methods for cases" items={state.dropdowns.paymentMethods} onSave={items => updateDropdownList('paymentMethods', items)} />
          <PartyMethodMatrix />
        </TabsContent>

        {/* FLEET & ASSETS */}
        <TabsContent value="fleet" className="mt-3 space-y-4 animate-fade-in">
          <DynamicListSection title="Vehicle Statuses" description="Manage statuses available for trucks and trailers" items={state.dropdowns.vehicleStatuses} onSave={items => updateDropdownList('vehicleStatuses', items)} />
          <DynamicListSection title="Truck Models" description="Available truck models (Freightliner Cascadia, Volvo VNL, etc.)" items={state.dropdowns.truckModels || []} onSave={items => updateDropdownList('truckModels', items)} />
          <DynamicListSection title="Trailer Models" description="Available trailer models (Great Dane, Utility Reefer, etc.)" items={state.dropdowns.trailerModels || []} onSave={items => updateDropdownList('trailerModels', items)} />
          <DynamicListSection title="Lease Providers" description="Companies that provide leased vehicles (Penske, Ryder, etc.)" items={state.dropdowns.leaseProviders} onSave={items => updateDropdownList('leaseProviders', items)} />
        </TabsContent>

        {/* SHOPS & VENDORS */}
        <TabsContent value="vendors" className="mt-3 space-y-4 animate-fade-in">
          <DynamicListSection title="Shop Services" description="Service types offered by repair shops (Tires, Brakes, Welding, etc.)" items={state.dropdowns.shopServices || []} onSave={items => updateDropdownList('shopServices', items)} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
