import React, { createContext, useContext, useReducer, useEffect, useCallback } from 'react';
import { v4 as uuid } from 'uuid';
import type { Company, Agent, Vehicle, Case, Payment, ActivityLogEntry, WorkflowStatus, ServiceStop, Attachment, AgentSchedule, Shift, WeeklyInspection, InspectionStatus } from '@/types';
import { DEFAULT_STATUSES, CASE_CATEGORIES, RESPONSIBLE_PARTIES, PAYMENT_METHODS, DEFAULT_VEHICLE_STATUSES, DEFAULT_LEASE_PROVIDERS, DEFAULT_INSPECTION_STATUSES } from '@/types';

interface DynamicDropdowns {
  paymentMethods: string[];
  categories: string[];
  responsibleParties: string[];
  vehicleStatuses: string[];
  leaseProviders: string[];
}

interface State {
  companies: Company[];
  agents: Agent[];
  vehicles: Vehicle[];
  cases: Case[];
  payments: Payment[];
  activityLog: ActivityLogEntry[];
  statuses: WorkflowStatus[];
  dropdowns: DynamicDropdowns;
  schedules: AgentSchedule[];
  inspections: WeeklyInspection[];
  inspectionStatuses: InspectionStatus[];
}

const initialState: State = {
  companies: [],
  agents: [],
  vehicles: [],
  cases: [],
  payments: [],
  activityLog: [],
  statuses: DEFAULT_STATUSES,
  dropdowns: {
    paymentMethods: [...PAYMENT_METHODS],
    categories: [...CASE_CATEGORIES],
    responsibleParties: [...RESPONSIBLE_PARTIES],
    vehicleStatuses: [...DEFAULT_VEHICLE_STATUSES],
    leaseProviders: [...DEFAULT_LEASE_PROVIDERS],
  },
  schedules: [],
  inspections: [],
  inspectionStatuses: DEFAULT_INSPECTION_STATUSES,
};

type Action =
  | { type: 'LOAD_STATE'; payload: State }
  | { type: 'ADD_COMPANY'; payload: Company }
  | { type: 'UPDATE_COMPANY'; payload: Company }
  | { type: 'DELETE_COMPANY'; payload: string }
  | { type: 'ADD_AGENT'; payload: Agent }
  | { type: 'DELETE_AGENT'; payload: string }
  | { type: 'ADD_VEHICLE'; payload: Vehicle }
  | { type: 'UPDATE_VEHICLE'; payload: Vehicle }
  | { type: 'DELETE_VEHICLE'; payload: string }
  | { type: 'ADD_CASE'; payload: Case }
  | { type: 'UPDATE_CASE'; payload: Case }
  | { type: 'PATCH_CASE'; payload: { id: string; updater: (c: Case) => Case } }
  | { type: 'DELETE_CASE'; payload: string }
  | { type: 'ADD_PAYMENT'; payload: Payment }
  | { type: 'UPDATE_PAYMENT'; payload: Payment }
  | { type: 'DELETE_PAYMENT'; payload: string }
  | { type: 'ADD_LOG'; payload: ActivityLogEntry }
  | { type: 'UPDATE_LOG'; payload: ActivityLogEntry }
  | { type: 'DELETE_LOG'; payload: string }
  | { type: 'SET_STATUSES'; payload: WorkflowStatus[] }
  | { type: 'SET_DROPDOWNS'; payload: DynamicDropdowns }
  | { type: 'ADD_SHIFT'; payload: { agentId: string; shift: Shift } }
  | { type: 'UPDATE_SHIFT'; payload: { agentId: string; shift: Shift } }
  | { type: 'DELETE_SHIFT'; payload: { agentId: string; shiftId: string } }
  | { type: 'UPSERT_INSPECTION'; payload: WeeklyInspection }
  | { type: 'DELETE_INSPECTION'; payload: string }
  | { type: 'SET_INSPECTION_STATUSES'; payload: InspectionStatus[] };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'LOAD_STATE': return action.payload;
    case 'ADD_COMPANY': return { ...state, companies: [...state.companies, action.payload] };
    case 'UPDATE_COMPANY': return { ...state, companies: state.companies.map(c => c.id === action.payload.id ? action.payload : c) };
    case 'DELETE_COMPANY': return { ...state, companies: state.companies.filter(c => c.id !== action.payload) };
    case 'ADD_AGENT': return { ...state, agents: [...state.agents, action.payload] };
    case 'DELETE_AGENT': return { ...state, agents: state.agents.filter(a => a.id !== action.payload) };
    case 'ADD_VEHICLE': return { ...state, vehicles: [...state.vehicles, action.payload] };
    case 'UPDATE_VEHICLE': return { ...state, vehicles: state.vehicles.map(v => v.id === action.payload.id ? action.payload : v) };
    case 'DELETE_VEHICLE': return { ...state, vehicles: state.vehicles.filter(v => v.id !== action.payload) };
    case 'ADD_CASE': return { ...state, cases: [...state.cases, action.payload] };
    case 'UPDATE_CASE': return { ...state, cases: state.cases.map(c => c.id === action.payload.id ? action.payload : c) };
    case 'PATCH_CASE': return { ...state, cases: state.cases.map(c => c.id === action.payload.id ? action.payload.updater(c) : c) };
    case 'DELETE_CASE': return { ...state, cases: state.cases.filter(c => c.id !== action.payload) };
    case 'ADD_PAYMENT': return { ...state, payments: [...state.payments, action.payload] };
    case 'UPDATE_PAYMENT': return { ...state, payments: state.payments.map(p => p.id === action.payload.id ? action.payload : p) };
    case 'DELETE_PAYMENT': return { ...state, payments: state.payments.filter(p => p.id !== action.payload) };
    case 'ADD_LOG': return { ...state, activityLog: [action.payload, ...state.activityLog] };
    case 'UPDATE_LOG': return { ...state, activityLog: state.activityLog.map(l => l.id === action.payload.id ? action.payload : l) };
    case 'DELETE_LOG': return { ...state, activityLog: state.activityLog.filter(l => l.id !== action.payload) };
    case 'SET_STATUSES': return { ...state, statuses: action.payload };
    case 'SET_DROPDOWNS': return { ...state, dropdowns: action.payload };
    case 'ADD_SHIFT': {
      const exists = state.schedules.find(s => s.agentId === action.payload.agentId);
      if (exists) {
        return { ...state, schedules: state.schedules.map(s => s.agentId === action.payload.agentId ? { ...s, shifts: [...s.shifts, action.payload.shift] } : s) };
      }
      return { ...state, schedules: [...state.schedules, { agentId: action.payload.agentId, shifts: [action.payload.shift] }] };
    }
    case 'UPDATE_SHIFT':
      return { ...state, schedules: state.schedules.map(s => s.agentId === action.payload.agentId ? { ...s, shifts: s.shifts.map(sh => sh.id === action.payload.shift.id ? action.payload.shift : sh) } : s) };
    case 'DELETE_SHIFT':
      return { ...state, schedules: state.schedules.map(s => s.agentId === action.payload.agentId ? { ...s, shifts: s.shifts.filter(sh => sh.id !== action.payload.shiftId) } : s) };
    case 'UPSERT_INSPECTION': {
      const exists = state.inspections.find(i => i.id === action.payload.id);
      if (exists) return { ...state, inspections: state.inspections.map(i => i.id === action.payload.id ? action.payload : i) };
      return { ...state, inspections: [...state.inspections, action.payload] };
    }
    case 'DELETE_INSPECTION':
      return { ...state, inspections: state.inspections.filter(i => i.id !== action.payload) };
    case 'SET_INSPECTION_STATUSES':
      return { ...state, inspectionStatuses: action.payload };
    default: return state;
  }
}

const STORAGE_KEY = 'fleet-mgmt-state';

interface FleetContextValue {
  state: State;
  addCompany: (data: Omit<Company, 'id' | 'createdAt'>) => Company;
  updateCompany: (company: Company) => void;
  deleteCompany: (id: string) => void;
  addAgent: (name: string) => Agent;
  deleteAgent: (id: string) => void;
  addVehicle: (data: Omit<Vehicle, 'id'>) => Vehicle;
  updateVehicle: (vehicle: Vehicle) => void;
  deleteVehicle: (id: string) => void;
  addCase: (data: Omit<Case, 'id' | 'openDate' | 'createdAt' | 'attachments' | 'doneDate' | 'serviceStops'>) => Case;
  updateCase: (c: Case) => void;
  patchCase: (id: string, updater: (c: Case) => Case) => void;
  deleteCase: (id: string) => void;
  updateCaseStatus: (caseId: string, statusId: string) => void;
  addAttachment: (caseId: string, attachment: Omit<Attachment, 'id' | 'createdAt'>) => void;
  addAttachmentGroup: (caseId: string, attachments: (Omit<Attachment, 'createdAt'> & { id?: string })[], caption?: string) => ActivityLogEntry | null;
  deleteAttachment: (caseId: string, attachmentId: string) => void;
  addPayment: (data: Omit<Payment, 'id' | 'createdAt'>) => Payment;
  updatePayment: (payment: Payment) => void;
  deletePayment: (id: string) => void;
  addNote: (caseId: string, message: string, replyToId?: string) => void;
  updateLog: (log: ActivityLogEntry) => void;
  deleteLog: (id: string) => void;
  togglePinLog: (id: string) => void;
  addServiceStop: (caseId: string, stop: Omit<ServiceStop, 'id' | 'caseId' | 'createdAt'>) => void;
  setStatuses: (statuses: WorkflowStatus[]) => void;
  setDropdowns: (dropdowns: DynamicDropdowns) => void;
  addShift: (agentId: string, shift: Omit<Shift, 'id'>) => void;
  updateShift: (agentId: string, shift: Shift) => void;
  deleteShift: (agentId: string, shiftId: string) => void;
  upsertInspection: (inspection: WeeklyInspection) => void;
  deleteInspection: (id: string) => void;
  setInspectionStatuses: (statuses: InspectionStatus[]) => void;
}

const FleetContext = createContext<FleetContextValue | null>(null);

export function FleetProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [loaded, setLoaded] = React.useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        // Ensure backward compat
        if (!parsed.dropdowns) {
          parsed.dropdowns = initialState.dropdowns;
        } else {
          parsed.dropdowns = { ...initialState.dropdowns, ...parsed.dropdowns };
        }
        // Ensure serviceStops on cases
        if (parsed.cases) {
          parsed.cases = parsed.cases.map((c: any) => ({ ...c, serviceStops: c.serviceStops || [] }));
        }
        // Ensure backward compat for company/vehicle attachments
        if (parsed.companies) {
          parsed.companies = parsed.companies.map((c: any) => ({ ...c, attachments: c.attachments || [] }));
        }
        if (parsed.vehicles) {
          parsed.vehicles = parsed.vehicles.map((v: any) => ({ ...v, attachments: v.attachments || [] }));
        }
        dispatch({ type: 'LOAD_STATE', payload: { ...initialState, ...parsed } });
      }
    } catch {}
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state, loaded]);

  const addLog = useCallback((caseId: string, type: ActivityLogEntry['type'], message: string, metadata?: Record<string, string>, replyToId?: string, attachmentId?: string) => {
    dispatch({ type: 'ADD_LOG', payload: { id: uuid(), caseId, type, message, createdAt: new Date().toISOString(), metadata, replyToId, attachmentId } });
  }, []);

  const value: FleetContextValue = {
    state,
    addCompany: (data) => {
      const company: Company = { ...data, id: uuid(), createdAt: new Date().toISOString() };
      dispatch({ type: 'ADD_COMPANY', payload: company });
      return company;
    },
    updateCompany: (company) => dispatch({ type: 'UPDATE_COMPANY', payload: company }),
    deleteCompany: (id) => dispatch({ type: 'DELETE_COMPANY', payload: id }),
    addAgent: (name) => {
      const agent: Agent = { id: uuid(), name };
      dispatch({ type: 'ADD_AGENT', payload: agent });
      return agent;
    },
    deleteAgent: (id) => dispatch({ type: 'DELETE_AGENT', payload: id }),
    addVehicle: (data) => {
      const vehicle: Vehicle = { ...data, id: uuid() };
      dispatch({ type: 'ADD_VEHICLE', payload: vehicle });
      return vehicle;
    },
    updateVehicle: (v) => dispatch({ type: 'UPDATE_VEHICLE', payload: v }),
    deleteVehicle: (id) => dispatch({ type: 'DELETE_VEHICLE', payload: id }),
    addCase: (data) => {
      const now = new Date().toISOString();
      const c: Case = { ...data, id: uuid(), openDate: now, createdAt: now, attachments: [], serviceStops: [], doneDate: undefined };
      dispatch({ type: 'ADD_CASE', payload: c });
      addLog(c.id, 'created', `Case ${c.caseNumber} created`);
      return c;
    },
    updateCase: (c) => dispatch({ type: 'UPDATE_CASE', payload: c }),
    patchCase: (id, updater) => dispatch({ type: 'PATCH_CASE', payload: { id, updater } }),
    deleteCase: (id) => dispatch({ type: 'DELETE_CASE', payload: id }),
    updateCaseStatus: (caseId, statusId) => {
      const c = state.cases.find(x => x.id === caseId);
      const newStatus = state.statuses.find(s => s.id === statusId);
      if (!c || !newStatus) return;
      const oldStatus = state.statuses.find(s => s.id === c.statusId);
      const updated = { ...c, statusId, doneDate: newStatus.isFinal ? new Date().toISOString() : undefined };
      dispatch({ type: 'UPDATE_CASE', payload: updated });
      addLog(caseId, 'status_change', `Status changed from "${oldStatus?.name || 'Unknown'}" to "${newStatus.name}"`);
    },
    addAttachment: (caseId, att) => {
      const c = state.cases.find(x => x.id === caseId);
      if (!c) return;
      const attachment = { ...att, id: uuid(), createdAt: new Date().toISOString() };
      dispatch({ type: 'UPDATE_CASE', payload: { ...c, attachments: [...c.attachments, attachment] } });
      addLog(caseId, 'attachment', `Attachment "${att.name}" added`, undefined, undefined, attachment.id);
    },
    addAttachmentGroup: (caseId, atts, caption) => {
      const c = state.cases.find(x => x.id === caseId);
      if (!c || atts.length === 0) return null;
      const now = new Date().toISOString();
      const created = atts.map(a => ({ ...a, id: a.id || uuid(), createdAt: now }));
      dispatch({ type: 'UPDATE_CASE', payload: { ...c, attachments: [...c.attachments, ...created] } });
      const ids = created.map(x => x.id);
      const log: ActivityLogEntry = {
        id: uuid(),
        caseId,
        type: 'attachment',
        message: created.length === 1 ? `Attachment "${created[0].name}" added` : `${created.length} attachments added`,
        createdAt: now,
        attachmentId: ids[0],
        attachmentIds: ids,
        caption: caption?.trim() || undefined,
        status: created.some(item => item.status === 'uploading') ? 'uploading' : 'done',
      };
      dispatch({ type: 'ADD_LOG', payload: log });
      return log;
    },
    deleteAttachment: (caseId, attachmentId) => {
      const c = state.cases.find(x => x.id === caseId);
      if (!c) return;
      const att = c.attachments.find(a => a.id === attachmentId);
      dispatch({ type: 'UPDATE_CASE', payload: { ...c, attachments: c.attachments.filter(a => a.id !== attachmentId) } });
      addLog(caseId, 'attachment', `Attachment "${att?.name || 'unknown'}" removed`);
    },
    addPayment: (data) => {
      const payment: Payment = { ...data, id: uuid(), createdAt: new Date().toISOString() };
      dispatch({ type: 'ADD_PAYMENT', payload: payment });
      addLog(data.caseId, 'payment', `Payment of $${data.amount.toFixed(2)} via ${data.method} added`);
      return payment;
    },
    updatePayment: (payment) => {
      dispatch({ type: 'UPDATE_PAYMENT', payload: payment });
      addLog(payment.caseId, 'payment', `Payment updated to $${payment.amount.toFixed(2)} via ${payment.method}`);
    },
    deletePayment: (id) => {
      const p = state.payments.find(x => x.id === id);
      dispatch({ type: 'DELETE_PAYMENT', payload: id });
      if (p) addLog(p.caseId, 'payment', `Payment of $${p.amount.toFixed(2)} removed`);
    },
    addNote: (caseId, message, replyToId) => {
      addLog(caseId, 'note', message, undefined, replyToId);
    },
    updateLog: (log) => dispatch({ type: 'UPDATE_LOG', payload: log }),
    deleteLog: (id) => dispatch({ type: 'DELETE_LOG', payload: id }),
    togglePinLog: (id) => {
      const log = state.activityLog.find(l => l.id === id);
      if (log) dispatch({ type: 'UPDATE_LOG', payload: { ...log, pinned: !log.pinned } });
    },
    addServiceStop: (caseId, stop) => {
      const c = state.cases.find(x => x.id === caseId);
      if (!c) return;
      const serviceStop: ServiceStop = { ...stop, id: uuid(), caseId, createdAt: new Date().toISOString() };
      dispatch({ type: 'UPDATE_CASE', payload: { ...c, serviceStops: [...c.serviceStops, serviceStop] } });
      addLog(caseId, 'service_stop', `Service stop added: ${stop.shopName} — ${stop.address}`, {
        shopName: stop.shopName,
        address: stop.address,
        ...(stop.phone ? { phone: stop.phone } : {}),
        ...(stop.note ? { note: stop.note } : {}),
      });
    },
    setStatuses: (statuses) => dispatch({ type: 'SET_STATUSES', payload: statuses }),
    setDropdowns: (dropdowns) => dispatch({ type: 'SET_DROPDOWNS', payload: dropdowns }),
    addShift: (agentId, shift) => dispatch({ type: 'ADD_SHIFT', payload: { agentId, shift: { ...shift, id: uuid() } } }),
    updateShift: (agentId, shift) => dispatch({ type: 'UPDATE_SHIFT', payload: { agentId, shift } }),
    deleteShift: (agentId, shiftId) => dispatch({ type: 'DELETE_SHIFT', payload: { agentId, shiftId } }),
    upsertInspection: (inspection) => dispatch({ type: 'UPSERT_INSPECTION', payload: inspection }),
    deleteInspection: (id) => dispatch({ type: 'DELETE_INSPECTION', payload: id }),
    setInspectionStatuses: (statuses) => dispatch({ type: 'SET_INSPECTION_STATUSES', payload: statuses }),
  };

  if (!loaded) return null;

  return <FleetContext.Provider value={value}>{children}</FleetContext.Provider>;
}

export function useFleet() {
  const ctx = useContext(FleetContext);
  if (!ctx) throw new Error('useFleet must be used within FleetProvider');
  return ctx;
}
