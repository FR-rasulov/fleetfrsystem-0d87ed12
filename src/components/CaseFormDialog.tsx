import { useState, useEffect, useMemo } from 'react';
import { useFleet } from '@/store/FleetContext';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCompanyUsers } from '@/hooks/useCompanyUsers';
import { toast } from 'sonner';
import type { Case, Shop } from '@/types';
import { ShopRecommendations } from '@/components/cases/ShopRecommendations';
import { ServiceRemindersPanel } from '@/components/cases/ServiceRemindersPanel';

interface CaseFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editCase?: Case;
}

export function CaseFormDialog({ open, onOpenChange, editCase }: CaseFormDialogProps) {
  const { state, addCase, patchCase, updateCase, addCaseShop, setCaseWorkScope } = useFleet();
  const { users: companyUsers } = useCompanyUsers();
  const [caseNumber, setCaseNumber] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [driverName, setDriverName] = useState('');
  const [category, setCategory] = useState('');
  const [issueDescription, setIssueDescription] = useState('');
  const [agentId, setAgentId] = useState('');
  const [address, setAddress] = useState('');
  const [responsibleParty, setResponsibleParty] = useState('');
  const [resolutionMethodId, setResolutionMethodId] = useState('');
  const [operationalOutcomeId, setOperationalOutcomeId] = useState('');
  const [selectedShop, setSelectedShop] = useState<Shop | null>(null);
  const [includePm, setIncludePm] = useState(false);
  const [includeDot, setIncludeDot] = useState(false);

  const companyVehicles = state.vehicles.filter(v => v.companyId === companyId);
  const selectedVehicle = state.vehicles.find(v => v.id === vehicleId);
  const defaultStatus = state.statuses.sort((a, b) => a.order - b.order)[0];
  const categories = state.dropdowns.categories;
  const parties = state.dropdowns.responsibleParties;

  // Cascading: filter resolution methods by responsibleParty mapping
  const allowedMethods = useMemo(() => {
    if (!responsibleParty) return state.resolutionMethods;
    const allowedIds = state.partyMethodMap?.[responsibleParty];
    if (!allowedIds || allowedIds.length === 0) return state.resolutionMethods;
    return state.resolutionMethods.filter(m => allowedIds.includes(m.id));
  }, [responsibleParty, state.resolutionMethods, state.partyMethodMap]);

  useEffect(() => {
    if (!open || !editCase) return;
    setCaseNumber(editCase.caseNumber); setCompanyId(editCase.companyId);
    setVehicleId(editCase.vehicleId); setDriverName(editCase.driverName);
    setCategory(editCase.category); setIssueDescription(editCase.issueDescription);
    setAgentId(editCase.agentId || ''); setAddress(editCase.address || '');
    setResponsibleParty(editCase.responsibleParty || '');
    setResolutionMethodId(editCase.resolutionMethodId || '');
    setOperationalOutcomeId(editCase.operationalOutcomeId || '');
  }, [open, editCase?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!vehicleId || (editCase && vehicleId === editCase.vehicleId)) return;
    const vehicle = state.vehicles.find(v => v.id === vehicleId);
    if (vehicle?.assignedDriver) setDriverName(vehicle.assignedDriver);
  }, [vehicleId, state.vehicles]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // Clear method if it's no longer allowed under new party
    if (resolutionMethodId && !allowedMethods.some(m => m.id === resolutionMethodId)) {
      setResolutionMethodId('');
    }
  }, [allowedMethods, resolutionMethodId]);

  const handleCompanyChange = (v: string) => {
    setCompanyId(v); setVehicleId(''); setDriverName(''); setSelectedShop(null); setIncludePm(false); setIncludeDot(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyId || !vehicleId || !driverName || !category || !issueDescription || !defaultStatus || !caseNumber.trim()) return;

    if (editCase) {
      const ok = await updateCase({
        ...editCase,
        caseNumber: caseNumber.trim(), companyId, vehicleId, driverName, category, issueDescription,
        agentId: agentId || undefined, address: address || undefined,
        responsibleParty: responsibleParty || undefined,
        resolutionMethodId: resolutionMethodId || undefined,
        operationalOutcomeId: operationalOutcomeId || undefined,
      });
      if (!ok) {
        toast.error('Could not save case changes. Please try again.');
        return;
      }
      toast.success('Case updated');
      onOpenChange(false);
      return;
    }

    const created = await addCase({
      caseNumber: caseNumber.trim(), companyId, vehicleId, driverName,
      category, issueDescription, statusId: defaultStatus.id,
      agentId: agentId || undefined, address: address || undefined,
      responsibleParty: responsibleParty || undefined,
    });
    if (!created) {
      toast.error('Could not create case. Please try again.');
      return;
    }

    // Persist resolution/outcome after creation
    if (resolutionMethodId || operationalOutcomeId) {
      await patchCase(created.id, c => ({
        ...c,
        resolutionMethodId: resolutionMethodId || undefined,
        operationalOutcomeId: operationalOutcomeId || undefined,
      }));
    }

    // Structured work scope choices (never appended to the issue description).
    if (includePm || includeDot) {
      const scopeOk = await setCaseWorkScope(created.id, { includePm, includeDot });
      if (!scopeOk) {
        toast.error('Case created, but the work scope could not be saved. Add it from the case details.');
      }
    }

    // Explicit shop selection is linked through the existing case-shop workflow.
    if (selectedShop) {
      const shopOk = await addCaseShop(created.id, selectedShop);
      if (!shopOk) {
        toast.error('Case created, but the selected shop could not be linked. Try again from Linked Shops.');
      }
    }

    setCaseNumber(''); setCompanyId(''); setVehicleId(''); setDriverName('');
    setCategory(''); setIssueDescription(''); setAgentId('');
    setAddress(''); setResponsibleParty(''); setResolutionMethodId(''); setOperationalOutcomeId('');
    setSelectedShop(null); setIncludePm(false); setIncludeDot(false);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-lg max-h-[85dvh] flex flex-col p-4 sm:p-6 rounded-xl sm:rounded-xl overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle>Create New Case</DialogTitle>
          <DialogDescription className="sr-only">
            Open a repair case for a company vehicle.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 mt-2 gap-4">
          <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1 -mr-1">
          <div className="space-y-1.5">
            <Label className="text-xs">Case # *</Label>
            <Input value={caseNumber} onChange={e => setCaseNumber(e.target.value)} placeholder="e.g. 2407#112625" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Agent</Label>
              <Select value={agentId} onValueChange={setAgentId}>
                <SelectTrigger><SelectValue placeholder="Select agent" /></SelectTrigger>
                <SelectContent>
                  {companyUsers.map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Resolution Method</Label>
              <Select value={resolutionMethodId} onValueChange={setResolutionMethodId} disabled={!responsibleParty}>
                <SelectTrigger><SelectValue placeholder={responsibleParty ? 'Select method' : 'Choose party first'} /></SelectTrigger>
                <SelectContent>
                  {allowedMethods.map(m => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Operational Outcome</Label>
              <Select value={operationalOutcomeId} onValueChange={setOperationalOutcomeId}>
                <SelectTrigger><SelectValue placeholder="Optional" /></SelectTrigger>
                <SelectContent>
                  {state.operationalOutcomes.map(o => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Address</Label>
            <Input value={address} onChange={e => setAddress(e.target.value)} />
          </div>

          {!editCase && selectedVehicle && (
            <div className="space-y-1.5 rounded-lg border border-border/60 bg-muted/10 p-3">
              <p className="text-xs font-semibold">PM &amp; DOT reminders</p>
              <ServiceRemindersPanel
                vehicle={selectedVehicle}
                includePm={includePm}
                includeDot={includeDot}
                compact
                onToggle={(kind, next) =>
                  kind === 'pm' ? setIncludePm(next) : setIncludeDot(next)
                }
              />
            </div>
          )}

          {!editCase && companyId && (
            <div className="space-y-2 rounded-lg border border-border/60 bg-muted/10 p-3">
              <p className="text-xs font-semibold">Recommended shops</p>
              <ShopRecommendations
                companyId={companyId}
                category={category}
                incidentLocation={address}
                selectedShopId={selectedShop?.id || null}
                onSelect={setSelectedShop}
              />
            </div>
          )}

          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-3 bg-background/95 backdrop-blur shrink-0">
            <Button type="button" variant="ghost" onClick={() => { setSelectedShop(null); setIncludePm(false); setIncludeDot(false); onOpenChange(false); }}>Cancel</Button>
            <Button type="submit" disabled={!caseNumber.trim() || !companyId || !vehicleId || !driverName || !category || !issueDescription}>
              Create Case
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
