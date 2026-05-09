import { useState } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, Trash2, GripVertical, X, Pencil, Check } from 'lucide-react';
import { v4 as uuid } from 'uuid';
import type { WorkflowStatus } from '@/types';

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

  const removeItem = (idx: number) => {
    onSave(items.filter((_, i) => i !== idx));
  };

  const saveEdit = (idx: number) => {
    if (!editValue.trim()) return;
    const updated = [...items];
    updated[idx] = editValue.trim();
    onSave(updated);
    setEditingIdx(null);
  };

  return (
    <div className="surface-1 rounded-lg border border-border p-5 mb-6">
      <div className="mb-4">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
      </div>
      <div className="flex gap-2 mb-4">
        <Input
          placeholder={`Add ${title.toLowerCase().replace(/s$/, '')}...`}
          value={newItem}
          onChange={e => setNewItem(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && addItem()}
          className="flex-1"
        />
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
                  <Input
                    value={editValue}
                    onChange={e => setEditValue(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && saveEdit(idx)}
                    className="h-7 text-sm flex-1"
                    autoFocus
                  />
                  <button onClick={() => saveEdit(idx)} className="text-primary"><Check className="h-3.5 w-3.5" /></button>
                  <button onClick={() => setEditingIdx(null)} className="text-muted-foreground"><X className="h-3.5 w-3.5" /></button>
                </div>
              ) : (
                <>
                  <span className="text-sm">{item}</span>
                  <div className="flex items-center gap-1">
                    <button onClick={() => { setEditingIdx(idx); setEditValue(item); }} className="text-muted-foreground hover:text-foreground">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => removeItem(idx)} className="text-muted-foreground hover:text-destructive">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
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

export default function SettingsPage() {
  const { state, setStatuses, setDropdowns, addAgent, deleteAgent } = useFleet();
  const [statuses, setLocalStatuses] = useState<WorkflowStatus[]>(state.statuses);
  const [newAgent, setNewAgent] = useState('');
  const [dirty, setDirty] = useState(false);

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
    if (inUse) return alert('Cannot delete a status that is in use by cases.');
    setLocalStatuses(prev => prev.filter(s => s.id !== id));
    setDirty(true);
  };

  const saveStatuses = () => {
    setStatuses(statuses.map((s, i) => ({ ...s, order: i })));
    setDirty(false);
  };

  const handleAddAgent = () => {
    if (!newAgent.trim()) return;
    addAgent(newAgent.trim());
    setNewAgent('');
  };

  const updateDropdownList = (key: 'paymentMethods' | 'categories' | 'responsibleParties' | 'vehicleStatuses' | 'leaseProviders' | 'truckModels' | 'trailerModels', items: string[]) => {
    setDropdowns({ ...state.dropdowns, [key]: items });
  };

  return (
    <div className="max-w-2xl mx-auto animate-fade-in">
      <h1 className="text-2xl font-semibold tracking-tight mb-6">Settings</h1>

      {/* Workflow Statuses */}
      <div className="surface-1 rounded-lg border border-border p-5 mb-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-semibold">Workflow Statuses</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Define the statuses cases can move through</p>
          </div>
          <Button variant="ghost" size="sm" onClick={addStatus}>
            <Plus className="h-3.5 w-3.5 mr-1" /> Add
          </Button>
        </div>

        <div className="space-y-2">
          {statuses.map((s) => (
            <div key={s.id} className="flex items-center gap-3 px-3 py-2 rounded-md bg-accent/30">
              <GripVertical className="h-4 w-4 text-muted-foreground/40" />
              <input
                type="color"
                value={s.color}
                onChange={e => updateStatus(s.id, { color: e.target.value })}
                className="h-6 w-6 rounded border-0 cursor-pointer bg-transparent"
              />
              <Input
                value={s.name}
                onChange={e => updateStatus(s.id, { name: e.target.value })}
                className="flex-1 h-8 text-sm"
              />
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={s.isFinal}
                  onChange={e => updateStatus(s.id, { isFinal: e.target.checked })}
                  className="rounded"
                />
                Final
              </label>
              <button onClick={() => removeStatus(s.id)} className="text-muted-foreground hover:text-destructive">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        {dirty && (
          <Button onClick={saveStatuses} size="sm" className="mt-3">
            Save Changes
          </Button>
        )}
      </div>

      {/* Agents */}
      <div className="surface-1 rounded-lg border border-border p-5 mb-6">
        <h2 className="text-sm font-semibold mb-4">Agents</h2>
        <div className="flex gap-2 mb-4">
          <Input
            placeholder="Agent name"
            value={newAgent}
            onChange={e => setNewAgent(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleAddAgent()}
            className="flex-1"
          />
          <Button size="sm" onClick={handleAddAgent} disabled={!newAgent.trim()}>
            <Plus className="h-3.5 w-3.5 mr-1" /> Add
          </Button>
        </div>
        {state.agents.length === 0 ? (
          <p className="text-xs text-muted-foreground">No agents added</p>
        ) : (
          <div className="space-y-1.5">
            {state.agents.map(a => (
              <div key={a.id} className="flex items-center justify-between px-3 py-2 rounded-md bg-accent/30">
                <span className="text-sm">{a.name}</span>
                <button onClick={() => deleteAgent(a.id)} className="text-muted-foreground hover:text-destructive">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Dynamic Dropdowns */}
      <DynamicListSection
        title="Payment Methods"
        description="Manage available payment methods for cases"
        items={state.dropdowns.paymentMethods}
        onSave={items => updateDropdownList('paymentMethods', items)}
      />
      <DynamicListSection
        title="Issue Categories"
        description="Manage issue categories for cases"
        items={state.dropdowns.categories}
        onSave={items => updateDropdownList('categories', items)}
      />
      <DynamicListSection
        title="Responsible Parties"
        description="Manage responsible party options for cases"
        items={state.dropdowns.responsibleParties}
        onSave={items => updateDropdownList('responsibleParties', items)}
      />
      <DynamicListSection
        title="Vehicle Statuses"
        description="Manage statuses available for trucks and trailers"
        items={state.dropdowns.vehicleStatuses}
        onSave={items => updateDropdownList('vehicleStatuses', items)}
      />
      <DynamicListSection
        title="Lease Providers"
        description="Companies that provide leased vehicles (Penske, Ryder, etc.)"
        items={state.dropdowns.leaseProviders}
        onSave={items => updateDropdownList('leaseProviders', items)}
      />
      <DynamicListSection
        title="Truck Models"
        description="Available truck models (Freightliner Cascadia, Volvo VNL, etc.)"
        items={state.dropdowns.truckModels || []}
        onSave={items => updateDropdownList('truckModels', items)}
      />
      <DynamicListSection
        title="Trailer Models"
        description="Available trailer models (Great Dane, Utility Reefer, etc.)"
        items={state.dropdowns.trailerModels || []}
        onSave={items => updateDropdownList('trailerModels', items)}
      />
    </div>
  );
}
