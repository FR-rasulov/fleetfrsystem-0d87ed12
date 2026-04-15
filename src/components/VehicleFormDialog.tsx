import { useState, useEffect } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LEASE_TYPES, US_STATES } from '@/types';
import type { Vehicle } from '@/types';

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
  const [stateRegistered, setStateRegistered] = useState('');
  const [linkedTruckId, setLinkedTruckId] = useState('');

  const companyTrucks = state.vehicles.filter(v => v.companyId === companyId && v.type === 'Truck');

  useEffect(() => {
    if (vehicle) {
      setType(vehicle.type);
      setUnitNumber(vehicle.unitNumber);
      setVin(vehicle.vin || '');
      setAssignedDriver(vehicle.assignedDriver || '');
      setLeaseType(vehicle.leaseType || '');
      setStateRegistered(vehicle.stateRegistered || '');
      setLinkedTruckId(vehicle.linkedTruckId || '');
    } else {
      setType('Truck'); setUnitNumber(''); setVin(''); setAssignedDriver('');
      setLeaseType(''); setStateRegistered(''); setLinkedTruckId('');
    }
  }, [vehicle, open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitNumber || !companyId) return;
    const data = {
      type, unitNumber, companyId, vin: vin || undefined,
      assignedDriver: (type === 'Truck' || type === 'Truck&Trailer') ? (assignedDriver || undefined) : undefined,
      leaseType: (type === 'Truck' || type === 'Truck&Trailer') ? (leaseType as any || undefined) : undefined,
      stateRegistered: (type === 'Truck' || type === 'Truck&Trailer') ? (stateRegistered || undefined) : undefined,
      linkedTruckId: type === 'Trailer' ? (linkedTruckId || undefined) : undefined,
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

          {(type === 'Truck' || type === 'Truck&Trailer') && (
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

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={!unitNumber}>{vehicle ? 'Update' : 'Add Vehicle'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
