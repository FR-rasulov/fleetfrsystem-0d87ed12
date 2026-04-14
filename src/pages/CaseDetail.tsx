import { useParams, useNavigate } from 'react-router-dom';
import { useFleet } from '@/store/FleetContext';
import { useState, useRef } from 'react';
import { format } from 'date-fns';
import { ArrowLeft, Send, DollarSign, Paperclip, Trash2, MapPin, Reply, Pencil, Check, X, Phone, StickyNote } from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/* ── Inline Editable Field ── */
function InlineEdit({ value, onSave, className = '', type = 'text' }: { value: string; onSave: (v: string) => void; className?: string; type?: string }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  if (!editing) {
    return (
      <span
        onClick={() => { setDraft(value); setEditing(true); }}
        className={`cursor-pointer hover:bg-accent/50 rounded px-1 -mx-1 transition-colors ${className}`}
        title="Click to edit"
      >
        {value || <span className="text-muted-foreground italic">—</span>}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1">
      <Input
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') { onSave(draft); setEditing(false); }
          if (e.key === 'Escape') setEditing(false);
        }}
        autoFocus
        className="h-7 text-sm w-auto min-w-[80px]"
        type={type}
      />
      <button onClick={() => { onSave(draft); setEditing(false); }} className="text-primary hover:text-primary/80"><Check className="h-3.5 w-3.5" /></button>
      <button onClick={() => setEditing(false)} className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
    </span>
  );
}

/* ── Inline Select Edit ── */
function InlineSelectEdit({ value, options, onSave, renderValue }: { value: string; options: { id: string; label: string }[]; onSave: (v: string) => void; renderValue?: React.ReactNode }) {
  const [editing, setEditing] = useState(false);

  if (!editing) {
    return (
      <span onClick={() => setEditing(true)} className="cursor-pointer hover:bg-accent/50 rounded px-1 -mx-1 transition-colors" title="Click to edit">
        {renderValue || value || <span className="text-muted-foreground italic">—</span>}
      </span>
    );
  }

  return (
    <Select value={value} onValueChange={v => { onSave(v); setEditing(false); }}>
      <SelectTrigger className="h-7 text-sm w-auto min-w-[120px]" autoFocus>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(o => <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

export default function CaseDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { state, updateCase, updateCaseStatus, addNote, addPayment, updatePayment, deletePayment, addAttachment, deleteAttachment, addServiceStop } = useFleet();
  const [note, setNote] = useState('');
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('');
  const [showPayment, setShowPayment] = useState(false);
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [editPayAmount, setEditPayAmount] = useState('');
  const [editPayMethod, setEditPayMethod] = useState('');
  const [showServiceStop, setShowServiceStop] = useState(false);
  const [stopShopName, setStopShopName] = useState('');
  const [stopAddress, setStopAddress] = useState('');
  const [stopPhone, setStopPhone] = useState('');
  const [stopNote, setStopNote] = useState('');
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
  const paymentMethods = state.dropdowns.paymentMethods;
  const categories = state.dropdowns.categories;
  const parties = state.dropdowns.responsibleParties;

  const updateField = (field: string, value: string | undefined) => {
    updateCase({ ...caseData, [field]: value });
  };

  const handleNote = () => {
    if (!note.trim()) return;
    addNote(caseData.id, note.trim(), replyToId || undefined);
    setNote('');
    setReplyToId(null);
  };

  const handlePayment = () => {
    const amount = parseFloat(payAmount);
    if (!amount || !payMethod) return;
    addPayment({ caseId: caseData.id, amount, method: payMethod });
    setPayAmount(''); setPayMethod(''); setShowPayment(false);
  };

  const handleEditPayment = (p: typeof payments[0]) => {
    const amount = parseFloat(editPayAmount);
    if (!amount || !editPayMethod) return;
    updatePayment({ ...p, amount, method: editPayMethod });
    setEditingPaymentId(null);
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

  const handleAddServiceStop = () => {
    if (!stopShopName.trim() || !stopAddress.trim()) return;
    addServiceStop(caseData.id, {
      shopName: stopShopName.trim(),
      address: stopAddress.trim(),
      phone: stopPhone.trim() || undefined,
      note: stopNote.trim() || undefined,
    });
    setStopShopName(''); setStopAddress(''); setStopPhone(''); setStopNote('');
    setShowServiceStop(false);
  };

  const totalPayments = payments.reduce((sum, p) => sum + p.amount, 0);
  const replyToLog = replyToId ? logs.find(l => l.id === replyToId) : null;

  // Determine which categories to show (include current even if deleted from dropdowns)
  const categoryOptions = categories.includes(caseData.category)
    ? categories
    : [caseData.category, ...categories];

  const partyOptions = caseData.responsibleParty && !parties.includes(caseData.responsibleParty)
    ? [caseData.responsibleParty, ...parties]
    : parties;

  return (
    <div className="max-w-6xl mx-auto animate-fade-in">
      <button onClick={() => navigate('/cases')} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors">
        <ArrowLeft className="h-4 w-4" /> Back to Cases
      </button>

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-6">
        <div>
          <div className="flex items-center gap-2">
            <InlineEdit
              value={caseData.caseNumber}
              onSave={v => updateField('caseNumber', v)}
              className="text-sm font-mono text-muted-foreground font-semibold"
            />
            {status && <StatusBadge name={status.name} color={status.color} size="md" />}
          </div>
          <h1 className="text-xl font-semibold mt-1">
            <InlineEdit
              value={caseData.issueDescription}
              onSave={v => updateField('issueDescription', v)}
            />
          </h1>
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
        {/* Left: Info + Payments + Service Stops + Attachments */}
        <div className="lg:col-span-1 space-y-4">
          <div className="surface-1 rounded-lg border border-border p-4">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Details</h3>
            <div className="space-y-2.5">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Case #</span>
                <InlineEdit value={caseData.caseNumber} onSave={v => updateField('caseNumber', v)} className="font-medium text-right" />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Company</span>
                <InlineSelectEdit
                  value={caseData.companyId}
                  options={state.companies.map(c => ({ id: c.id, label: c.name }))}
                  onSave={v => updateField('companyId', v)}
                  renderValue={<span className="font-medium">{company?.name || '—'}</span>}
                />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Vehicle</span>
                <InlineSelectEdit
                  value={caseData.vehicleId}
                  options={state.vehicles.filter(v => v.companyId === caseData.companyId).map(v => ({ id: v.id, label: `${v.type} — ${v.unitNumber}` }))}
                  onSave={v => updateField('vehicleId', v)}
                  renderValue={<span className="font-medium">{vehicle ? `${vehicle.type} — ${vehicle.unitNumber}` : '—'}</span>}
                />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Driver</span>
                <InlineEdit value={caseData.driverName} onSave={v => updateField('driverName', v)} className="font-medium text-right" />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Category</span>
                <InlineSelectEdit
                  value={caseData.category}
                  options={categoryOptions.map(c => ({ id: c, label: c }))}
                  onSave={v => updateField('category', v)}
                  renderValue={<span className="font-medium">{caseData.category}</span>}
                />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Agent</span>
                <InlineSelectEdit
                  value={caseData.agentId || ''}
                  options={state.agents.map(a => ({ id: a.id, label: a.name }))}
                  onSave={v => updateField('agentId', v || undefined)}
                  renderValue={<span className="font-medium">{agent?.name || '—'}</span>}
                />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Responsible</span>
                <InlineSelectEdit
                  value={caseData.responsibleParty || ''}
                  options={partyOptions.map(r => ({ id: r, label: r }))}
                  onSave={v => updateField('responsibleParty', v || undefined)}
                  renderValue={<span className="font-medium">{caseData.responsibleParty || '—'}</span>}
                />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Address</span>
                <InlineEdit value={caseData.address || ''} onSave={v => updateField('address', v || undefined)} className="font-medium text-right max-w-[60%]" />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Opened</span>
                <span className="font-medium">{format(new Date(caseData.openDate), 'MMM d, yyyy h:mm a')}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Closed</span>
                <span className="font-medium">{caseData.doneDate ? format(new Date(caseData.doneDate), 'MMM d, yyyy h:mm a') : '—'}</span>
              </div>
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
                    {paymentMethods.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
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
                  <div key={p.id}>
                    {editingPaymentId === p.id ? (
                      <div className="space-y-2 p-2 rounded bg-accent/30">
                        <Input type="number" value={editPayAmount} onChange={e => setEditPayAmount(e.target.value)} className="h-7 text-sm" />
                        <Select value={editPayMethod} onValueChange={setEditPayMethod}>
                          <SelectTrigger className="h-7 text-sm"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {/* Show current method even if deleted */}
                            {(paymentMethods.includes(p.method) ? paymentMethods : [p.method, ...paymentMethods]).map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        <div className="flex gap-1">
                          <Button size="sm" variant="ghost" onClick={() => setEditingPaymentId(null)} className="h-6 text-xs">Cancel</Button>
                          <Button size="sm" onClick={() => handleEditPayment(p)} className="h-6 text-xs">Save</Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between text-sm">
                        <div>
                          <span className="font-medium">${p.amount.toFixed(2)}</span>
                          <span className="text-muted-foreground text-xs ml-2">{p.method}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button onClick={() => { setEditingPaymentId(p.id); setEditPayAmount(String(p.amount)); setEditPayMethod(p.method); }} className="text-muted-foreground hover:text-foreground transition-colors">
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button onClick={() => deletePayment(p.id)} className="text-muted-foreground hover:text-destructive transition-colors">
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                <div className="pt-2 border-t border-border flex justify-between text-sm font-semibold">
                  <span>Total</span>
                  <span>${totalPayments.toFixed(2)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Service Stops */}
          <div className="surface-1 rounded-lg border border-border p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Service Stops</h3>
              <Button variant="ghost" size="sm" onClick={() => setShowServiceStop(!showServiceStop)}>
                <MapPin className="h-3.5 w-3.5" />
              </Button>
            </div>
            {showServiceStop && (
              <div className="space-y-2 mb-3 pb-3 border-b border-border">
                <Input placeholder="Shop name *" value={stopShopName} onChange={e => setStopShopName(e.target.value)} />
                <Input placeholder="Address *" value={stopAddress} onChange={e => setStopAddress(e.target.value)} />
                <Input placeholder="Phone (optional)" value={stopPhone} onChange={e => setStopPhone(e.target.value)} />
                <Input placeholder="Note (optional)" value={stopNote} onChange={e => setStopNote(e.target.value)} />
                <Button size="sm" onClick={handleAddServiceStop} disabled={!stopShopName.trim() || !stopAddress.trim()} className="w-full">Add Stop</Button>
              </div>
            )}
            {(caseData.serviceStops || []).length === 0 ? (
              <p className="text-xs text-muted-foreground">No service stops</p>
            ) : (
              <div className="space-y-2">
                {caseData.serviceStops.map(s => (
                  <div key={s.id} className="rounded bg-accent/30 px-3 py-2 text-sm space-y-0.5">
                    <p className="font-medium">{s.shopName}</p>
                    <p className="text-xs text-muted-foreground">{s.address}</p>
                    {s.phone && <p className="text-xs text-muted-foreground flex items-center gap-1"><Phone className="h-3 w-3" />{s.phone}</p>}
                    {s.note && <p className="text-xs text-muted-foreground flex items-center gap-1"><StickyNote className="h-3 w-3" />{s.note}</p>}
                  </div>
                ))}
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
                  <div key={att.id} className="rounded border border-border overflow-hidden relative group">
                    {att.type === 'image' ? (
                      <img src={att.url} alt={att.name} className="w-full h-20 object-cover" />
                    ) : (
                      <video src={att.url} className="w-full h-20 object-cover" />
                    )}
                    <button
                      onClick={() => deleteAttachment(caseData.id, att.id)}
                      className="absolute top-1 right-1 bg-background/80 rounded p-0.5 opacity-0 group-hover:opacity-100 transition-opacity text-destructive"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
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
                [...logs].reverse().map(log => {
                  const replyTo = log.replyToId ? logs.find(l => l.id === log.replyToId) : null;
                  const att = log.attachmentId ? caseData.attachments.find(a => a.id === log.attachmentId) : null;
                  const isSystem = log.type === 'status_change' || log.type === 'created';
                  const isServiceStop = log.type === 'service_stop';

                  return (
                    <div key={log.id} className={`flex gap-3 ${isSystem ? 'opacity-70' : ''}`}>
                      <div className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${
                        log.type === 'note' ? 'bg-primary' :
                        log.type === 'payment' ? 'bg-emerald-500' :
                        log.type === 'attachment' ? 'bg-amber-500' :
                        log.type === 'service_stop' ? 'bg-violet-500' :
                        'bg-border'
                      }`} />
                      <div className="min-w-0 flex-1">
                        {replyTo && (
                          <div className="text-[11px] text-muted-foreground bg-accent/30 rounded px-2 py-1 mb-1 border-l-2 border-primary/40 truncate">
                            <Reply className="h-3 w-3 inline mr-1" />
                            {replyTo.message}
                          </div>
                        )}
                        {isServiceStop && log.metadata ? (
                          <div className="rounded bg-accent/30 px-3 py-2 text-sm space-y-0.5">
                            <p className="font-medium flex items-center gap-1"><MapPin className="h-3.5 w-3.5 text-violet-500" />{log.metadata.shopName}</p>
                            <p className="text-xs text-muted-foreground">{log.metadata.address}</p>
                            {log.metadata.phone && <p className="text-xs text-muted-foreground"><Phone className="h-3 w-3 inline mr-1" />{log.metadata.phone}</p>}
                            {log.metadata.note && <p className="text-xs text-muted-foreground"><StickyNote className="h-3 w-3 inline mr-1" />{log.metadata.note}</p>}
                          </div>
                        ) : (
                          <p className="text-sm">{log.message}</p>
                        )}
                        {att && (
                          <div className="mt-1.5 rounded border border-border overflow-hidden w-32">
                            {att.type === 'image' ? (
                              <img src={att.url} alt={att.name} className="w-full h-16 object-cover" />
                            ) : (
                              <video src={att.url} className="w-full h-16 object-cover" controls />
                            )}
                          </div>
                        )}
                        <div className="flex items-center gap-2 mt-0.5">
                          <p className="text-[11px] text-muted-foreground">
                            {format(new Date(log.createdAt), 'MMM d, h:mm a')}
                          </p>
                          {log.type === 'note' && (
                            <button
                              onClick={() => setReplyToId(log.id)}
                              className="text-[11px] text-muted-foreground hover:text-foreground transition-colors flex items-center gap-0.5"
                            >
                              <Reply className="h-3 w-3" /> Reply
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-3 border-t border-border">
              {replyToLog && (
                <div className="flex items-center gap-2 mb-2 text-xs text-muted-foreground bg-accent/30 rounded px-2 py-1">
                  <Reply className="h-3 w-3" />
                  <span className="truncate flex-1">Replying to: {replyToLog.message}</span>
                  <button onClick={() => setReplyToId(null)}><X className="h-3 w-3" /></button>
                </div>
              )}
              <div className="flex gap-2">
                <Input
                  placeholder="Add a note..."
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleNote()}
                  className="flex-1"
                />
                <Button size="icon" variant="ghost" onClick={() => fileRef.current?.click()} title="Attach file">
                  <Paperclip className="h-4 w-4" />
                </Button>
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
