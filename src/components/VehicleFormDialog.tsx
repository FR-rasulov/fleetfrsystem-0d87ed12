import { useState, useEffect, useRef } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LEASE_TYPES, US_STATES } from '@/types';
import { Paperclip, X } from 'lucide-react';
import { v4 as uuid } from 'uuid';
import type { Vehicle, VehicleAttachment } from '@/types';

interface VehicleFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId: string;
  vehicle?: Vehicle | null;
}

export function VehicleFormDialog({ open, onOpenChange, companyId, vehicle }: VehicleFormDialogProps) {
  const { addVehicle, updateVehicle, state } = useFleet();
  const [type, setType] = useState<'Truck' | 'Trailer' | 'Truck&Trailer'>('Truck');
  const [unitNumber, setUnitNumber] = useState('');
  const [vin, setVin] = useState('');
  const [assignedDriver, setAssignedDriver] = useState('');
  const [leaseType, setLeaseType] = useState('');
  const [leaseCompanyName, setLeaseCompanyName] = useState('');
  const [domicileAddress, setDomicileAddress] = useState('');
  const [stateRegistered, setStateRegistered] = useState('');
  const [linkedTruckId, setLinkedTruckId] = useState('');
  const [attachments, setAttachments] = useState<VehicleAttachment[]>([]);
  const [attCaption, setAttCaption] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const companyTrucks = state.vehicles.filter(v => v.companyId === companyId && v.type === 'Truck');
  const isTruckType = type === 'Truck' || type === 'Truck&Trailer';
  const showLeaseExtra = isTruckType && leaseType && leaseType !== 'Company';

  useEffect(() => {
    if (vehicle) {
      setType(vehicle.type); setUnitNumber(vehicle.unitNumber);
      setVin(vehicle.vin || ''); setAssignedDriver(vehicle.assignedDriver || '');
      setLeaseType(vehicle.leaseType || ''); setLeaseCompanyName(vehicle.leaseCompanyName || '');
      setDomicileAddress(vehicle.domicileAddress || '');
      setStateRegistered(vehicle.stateRegistered || '');
      setLinkedTruckId(vehicle.linkedTruckId || '');
      setAttachments(vehicle.attachments || []);
    } else {
      setType('Truck'); setUnitNumber(''); setVin(''); setAssignedDriver('');
      setLeaseType(''); setLeaseCompanyName(''); setDomicileAddress('');
      setStateRegistered(''); setLinkedTruckId(''); setAttachments([]);
    }
  }, [vehicle, open]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach(file => {
      const url = URL.createObjectURL(file);
      const ft = file.type.startsWith('video') ? 'video' as const : file.type.startsWith('image') ? 'image' as const : 'file' as const;
      setAttachments(prev => [...prev, { id: uuid(), name: file.name, url, type: ft, description: attCaption || undefined, createdAt: new Date().toISOString() }]);
    });
    setAttCaption('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitNumber || !companyId) return;
    const data = {
      type, unitNumber, companyId, vin: vin || undefined,
      assignedDriver: isTruckType ? (assignedDriver || undefined) : undefined,
      leaseType: isTruckType ? (leaseType as any || undefined) : undefined,
      leaseCompanyName: showLeaseExtra ? (leaseCompanyName || undefined) : undefined,
      domicileAddress: showLeaseExtra ? (domicileAddress || undefined) : undefined,
      stateRegistered: isTruckType ? (stateRegistered || undefined) : undefined,
      linkedTruckId: type === 'Trailer' ? (linkedTruckId || undefined) : undefined,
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
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{vehicle ? 'Edit Vehicle' : 'Add Vehicle'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <div className="grid grid-cols-2 gap-4">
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

          <div className="space-y-1.5">
            <Label className="text-xs">VIN</Label>
            <Input value={vin} onChange={e => setVin(e.target.value)} placeholder="Optional" />
          </div>

          {isTruckType && (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs">Assigned Driver</Label>
                  <Input value={assignedDriver} onChange={e => setAssignedDriver(e.target.value)} placeholder="Optional" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Lease Type</Label>
                  <Select value={leaseType} onValueChange={setLeaseType}>
                    <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                    <SelectContent>
                      {LEASE_TYPES.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {showLeaseExtra && (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Lease Company Name</Label>
                    <Input value={leaseCompanyName} onChange={e => setLeaseCompanyName(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Domicile Address</Label>
                    <Input value={domicileAddress} onChange={e => setDomicileAddress(e.target.value)} />
                  </div>
                </div>
              )}
              <div className="space-y-1.5">
                <Label className="text-xs">State Registered</Label>
                <Select value={stateRegistered} onValueChange={setStateRegistered}>
                  <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>
                    {US_STATES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </>
          )}

          {type === 'Trailer' && (
            <div className="space-y-1.5">
              <Label className="text-xs">Linked Truck</Label>
              <Select value={linkedTruckId} onValueChange={setLinkedTruckId}>
                <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {companyTrucks.map(t => <SelectItem key={t.id} value={t.id}>{t.unitNumber}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Vehicle Attachments */}
          <div className="space-y-1.5">
            <Label className="text-xs">Attachments</Label>
            <div className="flex gap-2">
              <Input value={attCaption} onChange={e => setAttCaption(e.target.value)} placeholder="Description (optional)" className="flex-1" />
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
                      <img src={att.url} alt={att.name} className="w-full h-14 object-cover" />
                    ) : (
                      <div className="w-full h-14 flex items-center justify-center bg-accent text-[10px] text-muted-foreground">{att.name.slice(-4)}</div>
                    )}
                    <button type="button" onClick={() => setAttachments(prev => prev.filter(a => a.id !== att.id))} className="absolute top-0.5 right-0.5 bg-background/80 rounded p-0.5 opacity-0 group-hover:opacity-100 text-destructive">
                      <X className="h-3 w-3" />
                    </button>
                    {att.description && <p className="text-[9px] text-muted-foreground truncate px-1">{att.description}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={!unitNumber}>{vehicle ? 'Update' : 'Add Vehicle'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
