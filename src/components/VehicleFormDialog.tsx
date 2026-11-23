import { useState, useEffect, useRef } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { OWNERSHIP_TYPES, US_STATES } from '@/types';
import { Paperclip } from 'lucide-react';
import { v4 as uuid } from 'uuid';
import type { Vehicle, VehicleAttachment, OwnershipType } from '@/types';
import { AttachmentTile } from './AttachmentTile';
import { uploadFile } from '@/lib/storage';
import { usePremiumUploads } from '@/hooks/usePremiumUploads';
import { UploadingRows } from '@/components/uploads/UploadingRows';
import { vehicleYearRange } from '@/lib/vehicleFormat';

interface VehicleFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId: string;
  vehicle?: Vehicle | null;
  defaultType?: 'Truck' | 'Trailer';
}

export function VehicleFormDialog({ open, onOpenChange, companyId, vehicle, defaultType }: VehicleFormDialogProps) {
  const { addVehicle, updateVehicle, state } = useFleet();
  const [selectedCompanyId, setSelectedCompanyId] = useState(companyId || '');
  const [type, setType] = useState<'Truck' | 'Trailer' | 'Truck&Trailer'>('Truck');
  const [unitNumber, setUnitNumber] = useState('');
  const [vin, setVin] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState<string>('');
  const [assignedDriver, setAssignedDriver] = useState('');
  const [ownershipType, setOwnershipType] = useState<OwnershipType | ''>('');
  const [leaseProvider, setLeaseProvider] = useState('');
  const [domicileAddress, setDomicileAddress] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [stateRegistered, setStateRegistered] = useState('');
  const [linkedTruckId, setLinkedTruckId] = useState('');
  const [status, setStatus] = useState('');
  const [notes, setNotes] = useState('');
  const [attachments, setAttachments] = useState<VehicleAttachment[]>([]);
  const [attCaption, setAttCaption] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const companyTrucks = state.vehicles.filter(v => v.companyId === companyId && (v.type === 'Truck' || v.type === 'Truck&Trailer'));
  const isTruckType = type === 'Truck' || type === 'Truck&Trailer';
  const showLeaseFields = ownershipType === 'Lease';
  const showOwnerName = ownershipType === 'External Owner';

  useEffect(() => {
    if (vehicle) {
      setType(vehicle.type); setUnitNumber(vehicle.unitNumber);
      setVin(vehicle.vin || ''); setModel(vehicle.model || ''); setYear(vehicle.year ? String(vehicle.year) : ''); setAssignedDriver(vehicle.assignedDriver || '');
      setOwnershipType((vehicle.ownershipType as OwnershipType) || '');
      setLeaseProvider(vehicle.leaseProvider || '');
      setDomicileAddress(vehicle.domicileAddress || '');
      setOwnerName(vehicle.ownerName || '');
      setStateRegistered(vehicle.stateRegistered || '');
      setLinkedTruckId(vehicle.linkedTruckId || '');
      setStatus(vehicle.status || '');
      setNotes(vehicle.notes || '');
      setAttachments(vehicle.attachments || []);
      setSelectedCompanyId(vehicle.companyId);
    } else {
      setSelectedCompanyId(companyId || (state.companies[0]?.id || ''));
      setType(defaultType || 'Truck'); setUnitNumber(''); setVin(''); setModel(''); setYear(''); setAssignedDriver('');
      setOwnershipType(''); setLeaseProvider(''); setDomicileAddress(''); setOwnerName('');
      setStateRegistered(''); setLinkedTruckId(''); setStatus(''); setNotes(''); setAttachments([]);
    }
  }, [vehicle, open, defaultType, companyId, state.companies]);

  const { pendingUploads, upload: runUpload } = usePremiumUploads({
    scope: 'vehicles',
    ownerId: () => vehicle?.id || 'new',
    onUploaded: (u) => {
      setAttachments(prev => [...prev, {
        id: uuid(), name: u.name, url: u.url, storagePath: u.path, type: u.type,
        description: attCaption || undefined,
        createdAt: new Date().toISOString(),
      }]);
    },
  });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    // Snapshot FileList → Array BEFORE clearing input value (clearing empties the live FileList).
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (fileRef.current) fileRef.current.value = '';
    if (!files.length) return;
    await runUpload(files);
    setAttCaption('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitNumber || !selectedCompanyId) return;
    const data = {
      type, unitNumber, companyId: selectedCompanyId, vin: vin || undefined, model: model || undefined, year: year ? parseInt(year, 10) : undefined,
      assignedDriver: isTruckType ? (assignedDriver || undefined) : undefined,
      ownershipType: ownershipType || undefined,
      leaseProvider: showLeaseFields ? (leaseProvider || undefined) : undefined,
      domicileAddress: showLeaseFields ? (domicileAddress || undefined) : undefined,
      ownerName: showOwnerName ? (ownerName || undefined) : undefined,
      stateRegistered: stateRegistered || undefined,
      linkedTruckId: type === 'Trailer' && linkedTruckId && linkedTruckId !== 'none' ? linkedTruckId : undefined,
      status: status || undefined,
      notes: notes || undefined,
      attachments,
    };
    if (vehicle) {
      updateVehicle({ ...vehicle, ...data });
    } else {
      addVehicle(data);
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-lg max-h-[85dvh] flex flex-col p-4 sm:p-6 rounded-xl sm:rounded-xl overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle>{vehicle ? 'Edit Vehicle' : 'Add Vehicle'}</DialogTitle>
          <DialogDescription className="sr-only">
            {vehicle ? 'Update this vehicle record.' : 'Add a truck or trailer to the fleet.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 mt-2 gap-4">
          <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1 -mr-1">
          {/* Company selector - required for creation, always visible */}
          <div className="space-y-1.5">
            <Label className="text-xs">Company *</Label>
            <Select
              value={selectedCompanyId}
              onValueChange={setSelectedCompanyId}
            >
              <SelectTrigger><SelectValue placeholder="Select company" /></SelectTrigger>
              <SelectContent>
                {state.companies.map(c => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Type</Label>
              <Select value={type} onValueChange={v => setType(v as typeof type)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Truck">Truck</SelectItem>
                  <SelectItem value="Trailer">Trailer</SelectItem>
                  <SelectItem value="Truck&Trailer">Truck & Trailer</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Unit Number *</Label>
              <Input value={unitNumber} onChange={e => setUnitNumber(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">VIN</Label>
              <Input value={vin} onChange={e => setVin(e.target.value)} placeholder="Optional" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Year</Label>
              <Select value={year || 'none'} onValueChange={v => setYear(v === 'none' ? '' : v)}>
                <SelectTrigger><SelectValue placeholder="Select year" /></SelectTrigger>
                <SelectContent className="max-h-[280px]">
                  <SelectItem value="none">—</SelectItem>
                  {vehicleYearRange().map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Model</Label>
            {(() => {
              const list = isTruckType ? state.dropdowns.truckModels : state.dropdowns.trailerModels;
              const inList = !model || list.includes(model);
              return (
                <div className="flex gap-2">
                  <Select value={inList ? (model || 'none') : '__custom'} onValueChange={v => {
                    if (v === '__custom') return;
                    setModel(v === 'none' ? '' : v);
                  }}>
                    <SelectTrigger className="flex-1"><SelectValue placeholder="Select model" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">—</SelectItem>
                      {list.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                      {!inList && model && <SelectItem value="__custom">{model} (custom)</SelectItem>}
                    </SelectContent>
                  </Select>
                  <Input
                    value={inList ? '' : model}
                    onChange={e => setModel(e.target.value)}
                    placeholder="Or type custom"
                    className="flex-1"
                  />
                </div>
              );
            })()}
          </div>

          {isTruckType && (
            <div className="space-y-1.5">
              <Label className="text-xs">Assigned Driver</Label>
              <Input value={assignedDriver} onChange={e => setAssignedDriver(e.target.value)} placeholder="Optional" />
            </div>
          )}

          {/* Ownership — applies to both Trucks and Trailers */}
          <div className="space-y-1.5">
            <Label className="text-xs">Ownership Type</Label>
            <Select value={ownershipType} onValueChange={v => setOwnershipType(v as OwnershipType)}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                {OWNERSHIP_TYPES.map(o => <SelectItem key={o} value={o}>{o}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {showLeaseFields && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs">Lease Provider</Label>
                <Select value={leaseProvider} onValueChange={setLeaseProvider}>
                  <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>
                    {state.dropdowns.leaseProviders.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {leaseProvider && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Domicile Address</Label>
                  <Input value={domicileAddress} onChange={e => setDomicileAddress(e.target.value)} placeholder="Optional" />
                </div>
              )}
            </div>
          )}
          {showOwnerName && (
            <div className="space-y-1.5">
              <Label className="text-xs">Owner Name</Label>
              <Input value={ownerName} onChange={e => setOwnerName(e.target.value)} />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">State Registered</Label>
              <Select value={stateRegistered} onValueChange={setStateRegistered}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  {US_STATES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Status</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  {state.dropdowns.vehicleStatuses.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          {type === 'Trailer' && (
            <div className="space-y-1.5">
              <Label className="text-xs">Linked Truck</Label>
              <Select value={linkedTruckId || 'none'} onValueChange={setLinkedTruckId}>
                <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {companyTrucks.map(t => <SelectItem key={t.id} value={t.id}>{t.unitNumber}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs">Notes (one entry per line)</Label>
            <Textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              rows={4}
              placeholder={'12/3/25: picked from dealer\n11/29/25: at shop not ready'}
              className="font-mono text-xs"
            />
          </div>

          {/* Vehicle Attachments */}
          <div className="space-y-1.5">
            <Label className="text-xs">Attachments</Label>
            <div className="flex gap-2">
              <Input value={attCaption} onChange={e => setAttCaption(e.target.value)} placeholder="Description (optional)" className="flex-1" />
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
                  <AttachmentTile
                    key={att.id}
                    attachment={att}
                    onDelete={(id) => setAttachments(prev => prev.filter(a => a.id !== id))}
                    onRename={(id, name) => setAttachments(prev => prev.map(a => a.id === id ? { ...a, name } : a))}
                    onReplace={(id, f) => setAttachments(prev => prev.map(a => a.id === id ? { ...a, name: f.name, url: f.url, type: f.type } : a))}
                    size="sm"
                  />
                ))}
              </div>
            )}
          </div>

          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-3 bg-background/95 backdrop-blur shrink-0">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={!unitNumber}>{vehicle ? 'Update' : 'Add Vehicle'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
