import { useState } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface VehicleFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId: string;
}

export function VehicleFormDialog({ open, onOpenChange, companyId }: VehicleFormDialogProps) {
  const { addVehicle } = useFleet();
  const [type, setType] = useState<'Truck' | 'Trailer' | 'Truck&Trailer'>('Truck');
  const [unitNumber, setUnitNumber] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitNumber || !companyId) return;
    addVehicle({ type, unitNumber, companyId });
    setUnitNumber(''); setType('Truck');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Add Vehicle</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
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
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={!unitNumber}>Add Vehicle</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
