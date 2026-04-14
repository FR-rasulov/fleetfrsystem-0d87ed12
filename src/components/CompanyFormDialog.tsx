import { useState, useEffect } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { US_STATES, PAYMENT_METHODS } from '@/types';
import type { Company } from '@/types';

interface CompanyFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  company?: Company | null;
}

export function CompanyFormDialog({ open, onOpenChange, company }: CompanyFormDialogProps) {
  const { addCompany, updateCompany } = useFleet();
  const [name, setName] = useState('');
  const [state, setState] = useState('');
  const [mc, setMc] = useState('');
  const [dot, setDot] = useState('');
  const [notes, setNotes] = useState('');
  const [methods, setMethods] = useState<string[]>([]);

  useEffect(() => {
    if (company) {
      setName(company.name); setState(company.state); setMc(company.mc || '');
      setDot(company.dot || ''); setNotes(company.notes || '');
      setMethods(company.supportedPaymentMethods);
    } else {
      setName(''); setState(''); setMc(''); setDot(''); setNotes(''); setMethods([]);
    }
  }, [company, open]);

  const toggleMethod = (m: string) => {
    setMethods(prev => prev.includes(m) ? prev.filter(x => x !== m) : [...prev, m]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !state) return;
    if (company) {
      updateCompany({ ...company, name, state, mc: mc || undefined, dot: dot || undefined, notes: notes || undefined, supportedPaymentMethods: methods });
    } else {
      addCompany({ name, state, mc: mc || undefined, dot: dot || undefined, notes: notes || undefined, supportedPaymentMethods: methods });
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{company ? 'Edit Company' : 'Add Company'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Company Name *</Label>
            <Input value={name} onChange={e => setName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">State *</Label>
              <Select value={state} onValueChange={setState}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  {US_STATES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">MC #</Label>
              <Input value={mc} onChange={e => setMc(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">DOT #</Label>
            <Input value={dot} onChange={e => setDot(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Notes</Label>
            <Textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Payment Methods</Label>
            <div className="flex flex-wrap gap-1.5">
              {PAYMENT_METHODS.map(m => (
                <button
                  key={m} type="button" onClick={() => toggleMethod(m)}
                  className={`text-[11px] px-2.5 py-1 rounded-full border transition-colors ${
                    methods.includes(m)
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-border text-muted-foreground hover:border-foreground'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={!name || !state}>{company ? 'Update' : 'Create'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
