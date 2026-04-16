import { useState, useEffect } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface CaseFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CaseFormDialog({ open, onOpenChange }: CaseFormDialogProps) {
  const { state, addCase } = useFleet();
  const [caseNumber, setCaseNumber] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [driverName, setDriverName] = useState('');
  const [category, setCategory] = useState('');
  const [issueDescription, setIssueDescription] = useState('');
  const [agentId, setAgentId] = useState('');
  const [address, setAddress] = useState('');
  const [responsibleParty, setResponsibleParty] = useState('');

  const companyVehicles = state.vehicles.filter(v => v.companyId === companyId);
  const defaultStatus = state.statuses.sort((a, b) => a.order - b.order)[0];
  const categories = state.dropdowns.categories;
  const parties = state.dropdowns.responsibleParties;

  // Driver auto-fill when vehicle changes
  useEffect(() => {
    if (!vehicleId) return;
    const vehicle = state.vehicles.find(v => v.id === vehicleId);
    if (vehicle?.assignedDriver) {
      setDriverName(vehicle.assignedDriver);
    }
  }, [vehicleId, state.vehicles]);

  const handleCompanyChange = (v: string) => {
    setCompanyId(v);
    setVehicleId('');
    setDriverName('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyId || !vehicleId || !driverName || !category || !issueDescription || !defaultStatus || !caseNumber.trim()) return;

    addCase({
      caseNumber: caseNumber.trim(),
      companyId,
      vehicleId,
      driverName,
      category,
      issueDescription,
      statusId: defaultStatus.id,
      agentId: agentId || undefined,
      address: address || undefined,
      responsibleParty: responsibleParty || undefined,
    });

    setCaseNumber(''); setCompanyId(''); setVehicleId(''); setDriverName('');
    setCategory(''); setIssueDescription(''); setAgentId('');
    setAddress(''); setResponsibleParty('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create New Case</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Case # *</Label>
            <Input value={caseNumber} onChange={e => setCaseNumber(e.target.value)} placeholder="e.g. 2407#112625" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Company *</Label>
              <Select value={companyId} onValueChange={handleCompanyChange}>
                <SelectTrigger><SelectValue placeholder="Select company" /></SelectTrigger>
                <SelectContent>
                  {state.companies.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Vehicle *</Label>
              <Select value={vehicleId} onValueChange={setVehicleId} disabled={!companyId}>
                <SelectTrigger><SelectValue placeholder="Select vehicle" /></SelectTrigger>
                <SelectContent>
                  {companyVehicles.map(v => <SelectItem key={v.id} value={v.id}>{v.type} — {v.unitNumber}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Driver Name *</Label>
              <Input value={driverName} onChange={e => setDriverName(e.target.value)} placeholder="Auto-filled from vehicle" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Category *</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  {categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Issue Description *</Label>
            <Textarea value={issueDescription} onChange={e => setIssueDescription(e.target.value)} rows={3} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Agent</Label>
              <Select value={agentId} onValueChange={setAgentId}>
                <SelectTrigger><SelectValue placeholder="Select agent" /></SelectTrigger>
                <SelectContent>
                  {state.agents.map(a => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Responsible Party</Label>
              <Select value={responsibleParty} onValueChange={setResponsibleParty}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  {parties.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Address</Label>
            <Input value={address} onChange={e => setAddress(e.target.value)} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={!caseNumber.trim() || !companyId || !vehicleId || !driverName || !category || !issueDescription}>
              Create Case
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
