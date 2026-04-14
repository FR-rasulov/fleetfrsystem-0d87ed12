import { useParams, useNavigate } from 'react-router-dom';
import { useFleet } from '@/store/FleetContext';
import { useState, useRef } from 'react';
import { format } from 'date-fns';
import { ArrowLeft, Send, DollarSign, Paperclip, Trash2 } from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PAYMENT_METHODS } from '@/types';

export default function CaseDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { state, updateCaseStatus, addNote, addPayment, addAttachment, deletePayment } = useFleet();
  const [note, setNote] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('');
  const [showPayment, setShowPayment] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const caseData = state.cases.find(c => c.id === id);
  if (!caseData) return <div className="p-8 text-center text-muted-foreground">Case not found</div>;

  const company = state.companies.find(c => c.id === caseData.companyId);
  const vehicle = state.vehicles.find(v => v.id === caseData.vehicleId);
  const agent = state.agents.find(a => a.id === caseData.agentId);
  const status = state.statuses.find(s => s.id === caseData.statusId);
  const logs = state.activityLog.filter(l => l.caseId === caseData.id);
  const payments = state.payments.filter(p => p.caseId === caseData.id);
  const isFinal = status?.isFinal || false;

  const handleNote = () => {
    if (!note.trim()) return;
    addNote(caseData.id, note.trim());
    setNote('');
  };

  const handlePayment = () => {
    const amount = parseFloat(payAmount);
    if (!amount || !payMethod) return;
    addPayment({ caseId: caseData.id, amount, method: payMethod });
    setPayAmount(''); setPayMethod(''); setShowPayment(false);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach(file => {
      const url = URL.createObjectURL(file);
      const type = file.type.startsWith('video') ? 'video' as const : 'image' as const;
      addAttachment(caseData.id, { name: file.name, url, type });
    });
  };

  const totalPayments = payments.reduce((sum, p) => sum + p.amount, 0);

  const infoRows = [
    ['Case #', caseData.caseNumber],
    ['Company', company?.name || '—'],
    ['Vehicle', vehicle ? `${vehicle.type} — ${vehicle.unitNumber}` : '—'],
    ['Driver', caseData.driverName],
    ['Category', caseData.category],
    ['Agent', agent?.name || '—'],
    ['Responsible', caseData.responsibleParty || '—'],
    ['Address', caseData.address || '—'],
    ['Opened', format(new Date(caseData.openDate), 'MMM d, yyyy h:mm a')],
    ['Closed', caseData.doneDate ? format(new Date(caseData.doneDate), 'MMM d, yyyy h:mm a') : '—'],
  ];

  return (
    <div className="max-w-6xl mx-auto animate-fade-in">
      <button onClick={() => navigate('/cases')} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors">
        <ArrowLeft className="h-4 w-4" /> Back to Cases
      </button>

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-6">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-muted-foreground">{caseData.caseNumber}</span>
            {status && <StatusBadge name={status.name} color={status.color} size="md" />}
          </div>
          <h1 className="text-xl font-semibold mt-1">{caseData.issueDescription}</h1>
        </div>
        <Select value={caseData.statusId} onValueChange={(val) => updateCaseStatus(caseData.id, val)}>
          <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            {state.statuses.sort((a, b) => a.order - b.order).map(s => (
              <SelectItem key={s.id} value={s.id}>
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                  {s.name}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Info + Payments + Attachments */}
        <div className="lg:col-span-1 space-y-4">
          <div className="surface-1 rounded-lg border border-border p-4">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Details</h3>
            <div className="space-y-2.5">
              {infoRows.map(([label, value]) => (
                <div key={label} className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="font-medium text-right max-w-[60%] truncate">{value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Payments */}
          <div className="surface-1 rounded-lg border border-border p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Payments</h3>
              <Button variant="ghost" size="sm" onClick={() => setShowPayment(!showPayment)}>
                <DollarSign className="h-3.5 w-3.5" />
              </Button>
            </div>
            {showPayment && (
              <div className="space-y-2 mb-3 pb-3 border-b border-border">
                <Input type="number" placeholder="Amount" value={payAmount} onChange={e => setPayAmount(e.target.value)} />
                <Select value={payMethod} onValueChange={setPayMethod}>
                  <SelectTrigger><SelectValue placeholder="Method" /></SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHODS.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button size="sm" onClick={handlePayment} disabled={!payAmount || !payMethod} className="w-full">Add Payment</Button>
              </div>
            )}
            {payments.length === 0 ? (
              <p className="text-xs text-muted-foreground">No payments recorded</p>
            ) : (
              <div className="space-y-2">
                {payments.map(p => (
                  <div key={p.id} className="flex items-center justify-between text-sm">
                    <div>
                      <span className="font-medium">${p.amount.toFixed(2)}</span>
                      <span className="text-muted-foreground text-xs ml-2">{p.method}</span>
                    </div>
                    <button onClick={() => deletePayment(p.id)} className="text-muted-foreground hover:text-destructive transition-colors">
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
                <div className="pt-2 border-t border-border flex justify-between text-sm font-semibold">
                  <span>Total</span>
                  <span>${totalPayments.toFixed(2)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Attachments */}
          <div className="surface-1 rounded-lg border border-border p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Attachments</h3>
              {!isFinal && (
                <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()}>
                  <Paperclip className="h-3.5 w-3.5" />
                </Button>
              )}
              <input ref={fileRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={handleFileUpload} />
            </div>
            {caseData.attachments.length === 0 ? (
              <p className="text-xs text-muted-foreground">No attachments</p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {caseData.attachments.map(att => (
                  <div key={att.id} className="rounded border border-border overflow-hidden">
                    {att.type === 'image' ? (
                      <img src={att.url} alt={att.name} className="w-full h-20 object-cover" />
                    ) : (
                      <video src={att.url} className="w-full h-20 object-cover" />
                    )}
                    <p className="text-[10px] text-muted-foreground truncate px-1.5 py-1">{att.name}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Timeline */}
        <div className="lg:col-span-2">
          <div className="surface-1 rounded-lg border border-border flex flex-col h-[600px]">
            <div className="px-4 py-3 border-b border-border">
              <h3 className="text-sm font-semibold">Activity</h3>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {logs.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">No activity yet</p>
              ) : (
                [...logs].reverse().map(log => (
                  <div key={log.id} className="flex gap-3">
                    <div className="mt-1.5 h-2 w-2 rounded-full bg-border shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm">{log.message}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {format(new Date(log.createdAt), 'MMM d, h:mm a')}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-3 border-t border-border">
              <div className="flex gap-2">
                <Input
                  placeholder="Add a note..."
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleNote()}
                  className="flex-1"
                />
                <Button size="icon" onClick={handleNote} disabled={!note.trim()}>
                  <Send className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
