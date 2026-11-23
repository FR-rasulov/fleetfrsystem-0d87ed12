import { UploadProgressBar } from '@/components/uploads/UploadProgressBar';
import { useState, useEffect, useRef } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { US_STATES } from '@/types';
import { Paperclip, Plus, Trash2, Building2, Upload } from 'lucide-react';
import { v4 as uuid } from 'uuid';
import type { Company, CompanyAttachment, Contact, ContactRole } from '@/types';
import { AttachmentTile } from './AttachmentTile';
import { uploadFile } from '@/lib/storage';
import { usePremiumUploads } from '@/hooks/usePremiumUploads';
import { UploadingRows } from '@/components/uploads/UploadingRows';

interface CompanyFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  company?: Company | null;
}

const ROLE_LABELS: Record<ContactRole, string> = {
  owner: 'Owner',
  manager: 'Manager',
  employee: 'Employee',
};

export function CompanyFormDialog({ open, onOpenChange, company }: CompanyFormDialogProps) {
  const { addCompany, updateCompany, state: fleetState } = useFleet();
  const [name, setName] = useState('');
  const [state, setState] = useState('');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [mc, setMc] = useState('');
  const [dot, setDot] = useState('');
  const [notes, setNotes] = useState('');
  const [methods, setMethods] = useState<string[]>([]);
  const [attachments, setAttachments] = useState<CompanyAttachment[]>([]);
  const [logoUrl, setLogoUrl] = useState<string | undefined>(undefined);
  const [logoStoragePath, setLogoStoragePath] = useState<string | undefined>(undefined);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [pendingCaption, setPendingCaption] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const logoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (company) {
      setName(company.name); setState(company.state); setAddress(company.address || '');
      setDescription(company.description || '');
      setMc(company.mc || ''); setDot(company.dot || ''); setNotes(company.notes || '');
      setMethods(company.supportedPaymentMethods);
      setAttachments(company.attachments || []);
      setLogoUrl(company.logoUrl);
      setLogoStoragePath(company.logoStoragePath);
      setContacts(company.contacts || []);
    } else {
      setName(''); setState(''); setAddress(''); setDescription('');
      setMc(''); setDot(''); setNotes(''); setMethods([]); setAttachments([]);
      setLogoUrl(undefined); setLogoStoragePath(undefined); setContacts([]);
    }
  }, [company, open]);

  const toggleMethod = (m: string) => {
    setMethods(prev => prev.includes(m) ? prev.filter(x => x !== m) : [...prev, m]);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setUploadingLogo(true);
    try {
      const u = await uploadFile('companies', company?.id || 'new', f);
      setLogoUrl(u.url);
      setLogoStoragePath(u.path);
    } catch (err) {
      console.error('Logo upload failed', err);
    }
    setUploadingLogo(false);
    if (logoRef.current) logoRef.current.value = '';
  };

  const { pendingUploads, upload: runUpload } = usePremiumUploads({
    scope: 'companies',
    ownerId: () => company?.id || 'new',
    onUploaded: (u) => {
      setAttachments(prev => [...prev, {
        id: uuid(), name: u.name, url: u.url, storagePath: u.path, type: u.type,
        description: pendingCaption || undefined,
        createdAt: new Date().toISOString(),
      }]);
    },
  });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    // IMPORTANT: snapshot FileList → Array BEFORE resetting input value,
    // otherwise input.value='' empties the live FileList and upload silently no-ops.
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (fileRef.current) fileRef.current.value = '';
    if (!files.length) return;
    await runUpload(files);
    setPendingCaption('');
  };

  const removeAttachment = (id: string) => setAttachments(prev => prev.filter(a => a.id !== id));

  const addContact = (role: ContactRole) => {
    // Only allow one owner
    if (role === 'owner' && contacts.some(c => c.role === 'owner')) return;
    setContacts(prev => [...prev, { id: uuid(), role, name: '', phone: '', email: '' }]);
  };
  const updateContact = (id: string, patch: Partial<Contact>) => {
    setContacts(prev => prev.map(c => c.id === id ? { ...c, ...patch } : c));
  };
  const removeContact = (id: string) => setContacts(prev => prev.filter(c => c.id !== id));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !state) return;
    // Strip empty contacts
    const cleanContacts = contacts.filter(c => c.name.trim());
    const data = {
      name, state, address: address || undefined, description: description || undefined,
      mc: mc || undefined, dot: dot || undefined, notes: notes || undefined,
      supportedPaymentMethods: methods, attachments,
      logoUrl, logoStoragePath, contacts: cleanContacts,
    };
    if (company) updateCompany({ ...company, ...data });
    else addCompany(data);
    onOpenChange(false);
  };

  const owner = contacts.find(c => c.role === 'owner');
  const managers = contacts.filter(c => c.role === 'manager');
  const employees = contacts.filter(c => c.role === 'employee');
  const initials = (name || '?').split(' ').map(s => s[0]).join('').slice(0, 2).toUpperCase();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-lg max-h-[85dvh] flex flex-col p-4 sm:p-6 rounded-xl sm:rounded-xl overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle>{company ? 'Edit Company' : 'Add Company'}</DialogTitle>
          <DialogDescription className="sr-only">
            {company ? 'Update this company record.' : 'Add a company to the fleet.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 mt-2 gap-4">
          <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1 -mr-1">
          {/* Logo + Name */}
          <div className="flex items-start gap-4">
            <div className="shrink-0">
              <button type="button" onClick={() => logoRef.current?.click()}
                className="h-20 w-20 rounded-lg border border-border bg-muted/40 flex items-center justify-center overflow-hidden relative group hover:border-primary/40 transition-colors">
                {logoUrl ? (
                  <img src={logoUrl} alt={`${name || "Company"} logo`} className="h-full w-full object-cover" />
                ) : (
                  <span className="text-xl font-semibold text-muted-foreground">{initials || <Building2 className="h-6 w-6" />}</span>
                )}
                <span className="absolute bottom-1 right-1 flex h-6 w-6 items-center justify-center rounded-md border border-border bg-background/90 text-muted-foreground transition-colors group-hover:text-foreground">
                  <Upload className="h-3 w-3" />
                </span>
              </button>
              <UploadProgressBar active={uploadingLogo} label="Uploading logo…" className="w-full mt-2" />
              <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
              <p className="text-[11px] text-muted-foreground text-center mt-1">{uploadingLogo ? 'Uploading…' : 'Logo'}</p>
            </div>
            <div className="flex-1 space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Company Name *</Label>
                <Input value={name} onChange={e => setName(e.target.value)} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">DOT #</Label>
              <Input value={dot} onChange={e => setDot(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Address</Label>
              <Input value={address} onChange={e => setAddress(e.target.value)} placeholder="Company address" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Description</Label>
            <Textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Notes</Label>
            <Textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} />
          </div>

          {/* Contacts */}
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold">Contacts</Label>
            </div>

            {/* Owner */}
            <ContactGroup
              title="Owner"
              contacts={owner ? [owner] : []}
              onAdd={() => addContact('owner')}
              onUpdate={updateContact}
              onRemove={removeContact}
              addDisabled={!!owner}
            />

            {/* Managers */}
            <ContactGroup
              title="Managers"
              contacts={managers}
              onAdd={() => addContact('manager')}
              onUpdate={updateContact}
              onRemove={removeContact}
            />

            {/* Employees */}
            <ContactGroup
              title="Employees"
              contacts={employees}
              onAdd={() => addContact('employee')}
              onUpdate={updateContact}
              onRemove={removeContact}
            />
          </div>

          {/* Payment methods */}
          <div className="space-y-1.5 border-t border-border pt-4">
            <Label className="text-xs">Payment Methods</Label>
            <div className="flex flex-wrap gap-1.5">
              {fleetState.dropdowns.paymentMethods.map(m => (
                <button key={m} type="button" onClick={() => toggleMethod(m)}
                  className={`text-[11px] px-2.5 py-1 rounded-md border transition-colors ${
                    methods.includes(m)
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'border-border text-muted-foreground hover:border-foreground'
                  }`}>
                  {m}
                </button>
              ))}
            </div>
          </div>

          {/* Attachments */}
          <div className="space-y-1.5 border-t border-border pt-4">
            <Label className="text-xs">Attachments</Label>
            <div className="flex gap-2">
              <Input value={pendingCaption} onChange={e => setPendingCaption(e.target.value)} placeholder="Caption (optional)" className="flex-1" />
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={pendingUploads.length > 0}>
                <Paperclip className="h-3.5 w-3.5 mr-1" />
                {pendingUploads.length > 0 ? `Uploading ${pendingUploads.length}…` : 'Upload'}
              </Button>
              <input ref={fileRef} type="file" accept="*/*" multiple className="hidden" onChange={handleFileUpload} />
            </div>
            <UploadingRows uploads={pendingUploads} className="mt-2" />
            {attachments.length > 0 && (
              <div className="grid grid-cols-3 gap-2 mt-2">
                {attachments.map(att => (
                  <AttachmentTile key={att.id} attachment={att} onDelete={removeAttachment}
                    onRename={(id, n) => setAttachments(prev => prev.map(a => a.id === id ? { ...a, name: n } : a))}
                    onReplace={(id, f) => setAttachments(prev => prev.map(a => a.id === id ? { ...a, name: f.name, url: f.url, type: f.type } : a))}
                    size="sm" />
                ))}
              </div>
            )}
          </div>

          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-3 bg-background/95 backdrop-blur shrink-0">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={!name || !state}>{company ? 'Update' : 'Create'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ContactGroup({
  title, contacts, onAdd, onUpdate, onRemove, addDisabled,
}: {
  title: string;
  contacts: Contact[];
  onAdd: () => void;
  onUpdate: (id: string, patch: Partial<Contact>) => void;
  onRemove: (id: string) => void;
  addDisabled?: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{title}</span>
        <Button type="button" variant="ghost" size="sm" onClick={onAdd} disabled={addDisabled} className="h-6 text-xs">
          <Plus className="h-3 w-3 mr-1" /> Add
        </Button>
      </div>
      {contacts.length === 0 ? (
        <p className="text-[11px] text-muted-foreground italic">None</p>
      ) : (
        <div className="space-y-2">
          {contacts.map(c => (
            <div key={c.id} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1fr_auto] gap-2 items-center bg-accent/20 rounded-md px-2 py-1.5">
              <Input value={c.name} onChange={e => onUpdate(c.id, { name: e.target.value })} placeholder="Name" className="h-7 text-xs" />
              <Input value={c.phone || ''} onChange={e => onUpdate(c.id, { phone: e.target.value })} placeholder="Phone" className="h-7 text-xs" />
              <Input value={c.email || ''} onChange={e => onUpdate(c.id, { email: e.target.value })} placeholder="Email" className="h-7 text-xs" />
              <button type="button" onClick={() => onRemove(c.id)} className="text-muted-foreground hover:text-destructive">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
