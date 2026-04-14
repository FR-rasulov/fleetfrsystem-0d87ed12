import React, { createContext, useContext, useReducer, useEffect, useCallback } from 'react';
import { v4 as uuid } from 'uuid';
import type { Company, Agent, Vehicle, Case, Payment, ActivityLogEntry, WorkflowStatus } from '@/types';
import { DEFAULT_STATUSES } from '@/types';

interface State {
  companies: Company[];
  agents: Agent[];
  vehicles: Vehicle[];
  cases: Case[];
  payments: Payment[];
  activityLog: ActivityLogEntry[];
  statuses: WorkflowStatus[];
}

const initialState: State = {
  companies: [],
  agents: [],
  vehicles: [],
  cases: [],
  payments: [],
  activityLog: [],
  statuses: DEFAULT_STATUSES,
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
  | { type: 'DELETE_CASE'; payload: string }
  | { type: 'ADD_PAYMENT'; payload: Payment }
  | { type: 'DELETE_PAYMENT'; payload: string }
  | { type: 'ADD_LOG'; payload: ActivityLogEntry }
  | { type: 'SET_STATUSES'; payload: WorkflowStatus[] };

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
    case 'DELETE_CASE': return { ...state, cases: state.cases.filter(c => c.id !== action.payload) };
    case 'ADD_PAYMENT': return { ...state, payments: [...state.payments, action.payload] };
    case 'DELETE_PAYMENT': return { ...state, payments: state.payments.filter(p => p.id !== action.payload) };
    case 'ADD_LOG': return { ...state, activityLog: [action.payload, ...state.activityLog] };
    case 'SET_STATUSES': return { ...state, statuses: action.payload };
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
  addCase: (data: Omit<Case, 'id' | 'caseNumber' | 'openDate' | 'createdAt' | 'attachments' | 'doneDate'>) => Case;
  updateCase: (c: Case) => void;
  deleteCase: (id: string) => void;
  updateCaseStatus: (caseId: string, statusId: string) => void;
  addAttachment: (caseId: string, attachment: Omit<import('@/types').Attachment, 'id' | 'createdAt'>) => void;
  addPayment: (data: Omit<Payment, 'id' | 'createdAt'>) => Payment;
  deletePayment: (id: string) => void;
  addNote: (caseId: string, message: string) => void;
  setStatuses: (statuses: WorkflowStatus[]) => void;
  generateCaseNumber: () => string;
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
        dispatch({ type: 'LOAD_STATE', payload: { ...initialState, ...parsed } });
      }
    } catch {}
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state, loaded]);

  const addLog = useCallback((caseId: string, type: ActivityLogEntry['type'], message: string, metadata?: Record<string, string>) => {
    dispatch({ type: 'ADD_LOG', payload: { id: uuid(), caseId, type, message, createdAt: new Date().toISOString(), metadata } });
  }, []);

  const generateCaseNumber = useCallback(() => {
    const year = new Date().getFullYear();
    const count = state.cases.filter(c => c.caseNumber.startsWith(`CS-${year}`)).length + 1;
    return `CS-${year}-${String(count).padStart(4, '0')}`;
  }, [state.cases]);

  const value: FleetContextValue = {
    state,
    generateCaseNumber,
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
      const c: Case = { ...data, id: uuid(), caseNumber: generateCaseNumber(), openDate: now, createdAt: now, attachments: [], doneDate: undefined };
      dispatch({ type: 'ADD_CASE', payload: c });
      addLog(c.id, 'created', `Case ${c.caseNumber} created`);
      return c;
    },
    updateCase: (c) => dispatch({ type: 'UPDATE_CASE', payload: c }),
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
      addLog(caseId, 'attachment', `Attachment "${att.name}" added`);
    },
    addPayment: (data) => {
      const payment: Payment = { ...data, id: uuid(), createdAt: new Date().toISOString() };
      dispatch({ type: 'ADD_PAYMENT', payload: payment });
      addLog(data.caseId, 'payment', `Payment of $${data.amount.toFixed(2)} via ${data.method} added`);
      return payment;
    },
    deletePayment: (id) => dispatch({ type: 'DELETE_PAYMENT', payload: id }),
    addNote: (caseId, message) => {
      addLog(caseId, 'note', message);
    },
    setStatuses: (statuses) => dispatch({ type: 'SET_STATUSES', payload: statuses }),
  };

  if (!loaded) return null;

  return <FleetContext.Provider value={value}>{children}</FleetContext.Provider>;
}

export function useFleet() {
  const ctx = useContext(FleetContext);
  if (!ctx) throw new Error('useFleet must be used within FleetProvider');
  return ctx;
}
