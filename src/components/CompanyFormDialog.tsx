import { useState, useEffect, useRef } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { US_STATES, PAYMENT_METHODS } from '@/types';
import { Paperclip, Trash2, X } from 'lucide-react';
import { v4 as uuid } from 'uuid';
import type { Company, CompanyAttachment } from '@/types';

interface CompanyFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  company?: Company | null;
}

export function CompanyFormDialog({ open, onOpenChange, company }: CompanyFormDialogProps) {
  const { addCompany, updateCompany } = useFleet();
  const [name, setName] = useState('');
  const [state, setState] = useState('');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [mc, setMc] = useState('');
  const [dot, setDot] = useState('');
  const [notes, setNotes] = useState('');
  const [methods, setMethods] = useState<string[]>([]);
  const [attachments, setAttachments] = useState<CompanyAttachment[]>([]);
  const [pendingCaption, setPendingCaption] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (company) {
      setName(company.name); setState(company.state); setAddress(company.address || '');
      setDescription(company.description || '');
      setMc(company.mc || ''); setDot(company.dot || ''); setNotes(company.notes || '');
      setMethods(company.supportedPaymentMethods);
      setAttachments(company.attachments || []);
    } else {
      setName(''); setState(''); setAddress(''); setDescription('');
      setMc(''); setDot(''); setNotes(''); setMethods([]); setAttachments([]);
    }
  }, [company, open]);

  const toggleMethod = (m: string) => {
    setMethods(prev => prev.includes(m) ? prev.filter(x => x !== m) : [...prev, m]);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach(file => {
      const url = URL.createObjectURL(file);
      const type = file.type.startsWith('video') ? 'video' as const : file.type.startsWith('image') ? 'image' as const : 'file' as const;
      setAttachments(prev => [...prev, {
        id: uuid(), name: file.name, url, type, description: pendingCaption || undefined, createdAt: new Date().toISOString()
      }]);
    });
    setPendingCaption('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const removeAttachment = (id: string) => {
    setAttachments(prev => prev.filter(a => a.id !== id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !state) return;
    const data = {
      name, state, address: address || undefined, description: description || undefined,
      mc: mc || undefined, dot: dot || undefined, notes: notes || undefined,
      supportedPaymentMethods: methods, attachments,
    };
    if (company) {
      updateCompany({ ...company, ...data });
    } else {
      addCompany(data);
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
          <div className="space-y-1.5">
            <Label className="text-xs">Address</Label>
            <Input value={address} onChange={e => setAddress(e.target.value)} placeholder="Company address" />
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
            <Label className="text-xs">Description</Label>
            <Textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} placeholder="Company description" />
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

          {/* Attachments */}
          <div className="space-y-1.5">
            <Label className="text-xs">Attachments</Label>
            <div className="flex gap-2">
              <Input value={pendingCaption} onChange={e => setPendingCaption(e.target.value)} placeholder="Caption (optional)" className="flex-1" />
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <Paperclip className="h-3.5 w-3.5 mr-1" /> Upload
              </Button>
              <input ref={fileRef} type="file" accept="image/*,video/*,.pdf,.doc,.docx" multiple className="hidden" onChange={handleFileUpload} />
            </div>
            {attachments.length > 0 && (
              <div className="grid grid-cols-3 gap-2 mt-2">
                {attachments.map(att => (
                  <div key={att.id} className="relative rounded border border-border overflow-hidden group">
                    {att.type === 'image' ? (
                      <img src={att.url} alt={att.name} className="w-full h-16 object-cover" />
                    ) : (
                      <div className="w-full h-16 flex items-center justify-center bg-accent text-[10px] text-muted-foreground">{att.name.slice(-4)}</div>
                    )}
                    <button type="button" onClick={() => removeAttachment(att.id)} className="absolute top-0.5 right-0.5 bg-background/80 rounded p-0.5 opacity-0 group-hover:opacity-100 text-destructive">
                      <X className="h-3 w-3" />
                    </button>
                    {att.description && <p className="text-[9px] text-muted-foreground truncate px-1">{att.description}</p>}
                  </div>
                ))}
              </div>
            )}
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
