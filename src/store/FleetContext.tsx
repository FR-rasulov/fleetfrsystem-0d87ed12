import React, {
  createContext,
  useContext,
  useMemo,
  useReducer,
  useEffect,
  useCallback,
  useRef,
} from "react";
import { v4 as uuid } from "uuid";
import { supabase as supabaseTyped } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { deleteFile } from "@/lib/storage";
import { logActivity, getCurrentActor } from "@/lib/activity";
import { toast } from "sonner";

// Cast to `any` to relax generated jsonb typing for nested attachment objects.
// Runtime payload is still JSON-serializable; this only skips compile-time checks.
const supabase = supabaseTyped as any;
import type {
  Company,
  Vehicle,
  Case,
  Payment,
  ActivityLogEntry,
  WorkflowStatus,
  ServiceStop,
  Attachment,
  AgentSchedule,
  Shift,
  WeeklyInspection,
  InspectionStatus,
  ResolutionMethod,
  OperationalOutcome,
  PartyMethodMap,
  Shop,
  CaseShop,
  VehicleEvent,
} from "@/types";
import {
  DEFAULT_STATUSES,
  CASE_CATEGORIES,
  RESPONSIBLE_PARTIES,
  PAYMENT_METHODS,
  DEFAULT_VEHICLE_STATUSES,
  DEFAULT_LEASE_PROVIDERS,
  DEFAULT_INSPECTION_STATUSES,
  DEFAULT_RESOLUTION_METHODS,
  DEFAULT_OPERATIONAL_OUTCOMES,
  DEFAULT_SHOP_SERVICES,
} from "@/types";
import {
  DEFAULT_AUTO_STATUS_SYNC,
  normalizeAutoStatusSync,
  mappedStatusForCategory,
  autoSyncReason,
  type AutoStatusSyncConfig,
} from "@/lib/vehicleStatusSync";
import { orgConfigKey, saveOrgConfig, type OrgConfigKey } from "@/lib/orgConfig";

export interface CaseWorkScope {
  includePm: boolean;
  includeDot: boolean;
  updatedAt: string;
  updatedBy?: { id: string; name: string };
}

/** Tables that support soft delete (Bin). */
export type BinTable = "cases" | "vehicles" | "companies" | "shops" | "attachments";

interface DynamicDropdowns {
  paymentMethods: string[];
  categories: string[];
  responsibleParties: string[];
  vehicleStatuses: string[];
  leaseProviders: string[];
  truckModels: string[];
  trailerModels: string[];
  shopServices: string[];
}

interface State {
  companies: Company[];
  vehicles: Vehicle[];
  cases: Case[];
  payments: Payment[];
  activityLog: ActivityLogEntry[];
  statuses: WorkflowStatus[];
  dropdowns: DynamicDropdowns;
  schedules: AgentSchedule[];
  inspections: WeeklyInspection[];
  inspectionStatuses: InspectionStatus[];
  resolutionMethods: ResolutionMethod[];
  operationalOutcomes: OperationalOutcome[];
  partyMethodMap: PartyMethodMap;
  shops: Shop[];
  caseShops: CaseShop[];
  vehicleEvents: VehicleEvent[];
  autoStatusSync: AutoStatusSyncConfig;
  shopCompanyPrefs: Record<string, string[]>;
  caseWorkScopes: Record<string, CaseWorkScope>;
}

const initialState: State = {
  companies: [],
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
    truckModels: [
      "Freightliner Cascadia",
      "Volvo VNL",
      "Kenworth T680",
      "Peterbilt 579",
      "International LT",
    ],
    trailerModels: [
      "Great Dane",
      "Utility Reefer",
      "Wabash DuraPlate",
      "Hyundai Translead",
      "Stoughton",
    ],
    shopServices: [...DEFAULT_SHOP_SERVICES],
  },
  schedules: [],
  inspections: [],
  vehicleEvents: [],
  inspectionStatuses: DEFAULT_INSPECTION_STATUSES,
  resolutionMethods: DEFAULT_RESOLUTION_METHODS,
  operationalOutcomes: DEFAULT_OPERATIONAL_OUTCOMES,
  partyMethodMap: {},
  shops: [],
  caseShops: [],
  autoStatusSync: { ...DEFAULT_AUTO_STATUS_SYNC },
  shopCompanyPrefs: {},
  caseWorkScopes: {},
};

type Action =
  | { type: "LOAD_STATE"; payload: Partial<State> }
  | { type: "SET_COMPANIES"; payload: Company[] }
  | { type: "ADD_COMPANY"; payload: Company }
  | { type: "UPDATE_COMPANY"; payload: Company }
  | { type: "DELETE_COMPANY"; payload: string }
  | { type: "SET_VEHICLES"; payload: Vehicle[] }
  | { type: "ADD_VEHICLE"; payload: Vehicle }
  | { type: "UPDATE_VEHICLE"; payload: Vehicle }
  | { type: "DELETE_VEHICLE"; payload: string }
  | { type: "SET_CASES"; payload: Case[] }
  | { type: "ADD_CASE"; payload: Case }
  | { type: "UPDATE_CASE"; payload: Case }
  | { type: "PATCH_CASE"; payload: { id: string; updater: (c: Case) => Case } }
  | { type: "DELETE_CASE"; payload: string }
  | { type: "SET_PAYMENTS"; payload: Payment[] }
  | { type: "ADD_PAYMENT"; payload: Payment }
  | { type: "UPDATE_PAYMENT"; payload: Payment }
  | { type: "DELETE_PAYMENT"; payload: string }
  | { type: "SET_LOGS"; payload: ActivityLogEntry[] }
  | { type: "ADD_LOG"; payload: ActivityLogEntry }
  | { type: "UPDATE_LOG"; payload: ActivityLogEntry }
  | { type: "DELETE_LOG"; payload: string }
  | { type: "SET_STATUSES"; payload: WorkflowStatus[] }
  | { type: "SET_DROPDOWNS"; payload: DynamicDropdowns }
  | { type: "ADD_SHIFT"; payload: { agentId: string; shift: Shift } }
  | { type: "UPDATE_SHIFT"; payload: { agentId: string; shift: Shift } }
  | { type: "DELETE_SHIFT"; payload: { agentId: string; shiftId: string } }
  | { type: "UPSERT_INSPECTION"; payload: WeeklyInspection }
  | { type: "DELETE_INSPECTION"; payload: string }
  | { type: "SET_VEHICLE_EVENTS"; payload: VehicleEvent[] }
  | { type: "ADD_VEHICLE_EVENT"; payload: VehicleEvent }
  | { type: "DELETE_VEHICLE_EVENT"; payload: string }
  | { type: "SET_INSPECTION_STATUSES"; payload: InspectionStatus[] };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "LOAD_STATE":
      return { ...state, ...action.payload };
    case "SET_COMPANIES":
      return { ...state, companies: action.payload };
    case "ADD_COMPANY":
      return { ...state, companies: [...state.companies, action.payload] };
    case "UPDATE_COMPANY":
      return {
        ...state,
        companies: state.companies.map((c) =>
          c.id === action.payload.id ? action.payload : c,
        ),
      };
    case "DELETE_COMPANY": {
      const id = action.payload;
      const remainingVehicles = state.vehicles.filter(
        (v) => v.companyId !== id,
      );
      const remainingCases = state.cases.filter((c) => c.companyId !== id);
      const removedCaseIds = new Set(
        state.cases.filter((c) => c.companyId === id).map((c) => c.id),
      );
      return {
        ...state,
        companies: state.companies.filter((c) => c.id !== id),
        vehicles: remainingVehicles,
        cases: remainingCases,
        payments: state.payments.filter((p) => !removedCaseIds.has(p.caseId)),
        activityLog: state.activityLog.filter(
          (l) => !removedCaseIds.has(l.caseId),
        ),
      };
    }
    case "SET_VEHICLES":
      return { ...state, vehicles: action.payload };
    case "ADD_VEHICLE":
      return { ...state, vehicles: [...state.vehicles, action.payload] };
    case "UPDATE_VEHICLE":
      return {
        ...state,
        vehicles: state.vehicles.map((v) =>
          v.id === action.payload.id ? action.payload : v,
        ),
      };
    case "DELETE_VEHICLE": {
      const removedCaseIds = new Set(
        state.cases
          .filter((c) => c.vehicleId === action.payload)
          .map((c) => c.id),
      );
      return {
        ...state,
        vehicles: state.vehicles.filter((v) => v.id !== action.payload),
        cases: state.cases.filter((c) => c.vehicleId !== action.payload),
        payments: state.payments.filter((p) => !removedCaseIds.has(p.caseId)),
        activityLog: state.activityLog.filter(
          (l) => !removedCaseIds.has(l.caseId),
        ),
      };
    }
    case "SET_CASES":
      return { ...state, cases: action.payload };
    case "ADD_CASE":
      return { ...state, cases: [...state.cases, action.payload] };
    case "UPDATE_CASE":
      return {
        ...state,
        cases: state.cases.map((c) =>
          c.id === action.payload.id ? action.payload : c,
        ),
      };
    case "PATCH_CASE":
      return {
        ...state,
        cases: state.cases.map((c) =>
          c.id === action.payload.id ? action.payload.updater(c) : c,
        ),
      };
    case "DELETE_CASE":
      return {
        ...state,
        cases: state.cases.filter((c) => c.id !== action.payload),
        payments: state.payments.filter((p) => p.caseId !== action.payload),
        activityLog: state.activityLog.filter(
          (l) => l.caseId !== action.payload,
        ),
      };
    case "SET_PAYMENTS":
      return { ...state, payments: action.payload };
    case "ADD_PAYMENT":
      return { ...state, payments: [...state.payments, action.payload] };
    case "UPDATE_PAYMENT":
      return {
        ...state,
        payments: state.payments.map((p) =>
          p.id === action.payload.id ? action.payload : p,
        ),
      };
    case "DELETE_PAYMENT":
      return {
        ...state,
        payments: state.payments.filter((p) => p.id !== action.payload),
      };
    case "SET_LOGS":
      return { ...state, activityLog: action.payload };
    case "ADD_LOG":
      return { ...state, activityLog: [action.payload, ...state.activityLog] };
    case "UPDATE_LOG":
      return {
        ...state,
        activityLog: state.activityLog.map((l) =>
          l.id === action.payload.id ? action.payload : l,
        ),
      };
    case "DELETE_LOG":
      return {
        ...state,
        activityLog: state.activityLog.filter((l) => l.id !== action.payload),
      };
    case "SET_STATUSES":
      return { ...state, statuses: action.payload };
    case "SET_DROPDOWNS":
      return { ...state, dropdowns: action.payload };
    case "ADD_SHIFT": {
      const exists = state.schedules.find(
        (s) => s.agentId === action.payload.agentId,
      );
      if (exists) {
        return {
          ...state,
          schedules: state.schedules.map((s) =>
            s.agentId === action.payload.agentId
              ? { ...s, shifts: [...s.shifts, action.payload.shift] }
              : s,
          ),
        };
      }
      return {
        ...state,
        schedules: [
          ...state.schedules,
          { agentId: action.payload.agentId, shifts: [action.payload.shift] },
        ],
      };
    }
    case "UPDATE_SHIFT":
      return {
        ...state,
        schedules: state.schedules.map((s) =>
          s.agentId === action.payload.agentId
            ? {
                ...s,
                shifts: s.shifts.map((sh) =>
                  sh.id === action.payload.shift.id ? action.payload.shift : sh,
                ),
              }
            : s,
        ),
      };
    case "DELETE_SHIFT":
      return {
        ...state,
        schedules: state.schedules.map((s) =>
          s.agentId === action.payload.agentId
            ? {
                ...s,
                shifts: s.shifts.filter(
                  (sh) => sh.id !== action.payload.shiftId,
                ),
              }
            : s,
        ),
      };
    case "UPSERT_INSPECTION": {
      const exists = state.inspections.find((i) => i.id === action.payload.id);
      if (exists)
        return {
          ...state,
          inspections: state.inspections.map((i) =>
            i.id === action.payload.id ? action.payload : i,
          ),
        };
      return { ...state, inspections: [...state.inspections, action.payload] };
    }
    case "DELETE_INSPECTION":
      return {
        ...state,
        inspections: state.inspections.filter((i) => i.id !== action.payload),
      };
    case "SET_VEHICLE_EVENTS":
      return { ...state, vehicleEvents: action.payload };
    case "ADD_VEHICLE_EVENT":
      return { ...state, vehicleEvents: [action.payload, ...state.vehicleEvents] };
    case "DELETE_VEHICLE_EVENT":
      return {
        ...state,
        vehicleEvents: state.vehicleEvents.filter((e) => e.id !== action.payload),
      };
    case "SET_INSPECTION_STATUSES":
      return { ...state, inspectionStatuses: action.payload };
    default:
      return state;
  }
}

// All data lives in Supabase. localStorage is only used to detect/migrate legacy data once.
const LOCAL_KEY = "fleet-mgmt-local";
const LEGACY_KEY = "fleet-mgmt-state";
const MIGRATION_FLAG = "fleet-mgmt-cloud-migrated-v1";
const CONFIG_MIGRATION_FLAG = "fleet-mgmt-cloud-config-migrated-v1";

const DROPDOWN_KEYS = [
  "paymentMethods",
  "categories",
  "responsibleParties",
  "vehicleStatuses",
  "leaseProviders",
  "truckModels",
  "trailerModels",
  "shopServices",
] as const;
type DropdownKey = (typeof DROPDOWN_KEYS)[number];

/* ── Config row mappers ── */
const statusFromRow = (r: any): WorkflowStatus => ({
  id: r.id,
  name: r.name,
  color: r.color,
  order: r.order,
  isFinal: !!r.is_final,
});
const statusToRow = (s: WorkflowStatus) => ({
  id: s.id,
  name: s.name,
  color: s.color,
  order: s.order,
  is_final: !!s.isFinal,
});
const inspStatusFromRow = (r: any): InspectionStatus => ({
  id: r.id,
  name: r.name,
  color: r.color,
  isFinal: !!r.is_final,
});
const inspStatusToRow = (s: InspectionStatus) => ({
  id: s.id,
  name: s.name,
  color: s.color,
  is_final: !!s.isFinal,
});
/* ── Week-start normalization (YYYY-MM-DD) ── */
function normalizeWeekStart(raw: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const d = new Date(raw);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const inspectionFromRow = (r: any): WeeklyInspection => ({
  id: r.id,
  vehicleId: r.vehicle_id,
  weekStart: normalizeWeekStart(r.week_start),
  statusId: r.status_id,
  notes: r.notes || undefined,
  attachments: r.attachments || [],
  completedAt: r.completed_at || undefined,
  updatedAt: r.updated_at || r.created_at,
  createdBy: r.created_by || undefined,
});
const inspectionToRow = (i: WeeklyInspection) => ({
  id: i.id,
  vehicle_id: i.vehicleId,
  week_start: i.weekStart,
  status_id: i.statusId,
  notes: i.notes || null,
  attachments: i.attachments || [],
  completed_at: i.completedAt || null,
  created_by: i.createdBy || null,
});

/* ── Row mappers (DB ⇆ app) ── */
const companyFromRow = (r: any): Company => ({
  id: r.id,
  name: r.name,
  state: r.state || "",
  address: r.address || undefined,
  description: r.description || undefined,
  mc: r.mc || undefined,
  dot: r.dot || undefined,
  notes: r.notes || undefined,
  supportedPaymentMethods: r.supported_payment_methods || [],
  attachments: r.attachments || [],
  logoUrl: r.logo_url || undefined,
  logoStoragePath: r.logo_storage_path || undefined,
  contacts: r.contacts || [],
  createdAt: r.created_at,
});
const companyToRow = (c: Partial<Company>) => ({
  ...(c.id ? { id: c.id } : {}),
  name: c.name,
  state: c.state || "",
  address: c.address || null,
  description: c.description || null,
  mc: c.mc || null,
  dot: c.dot || null,
  notes: c.notes || null,
  supported_payment_methods: c.supportedPaymentMethods || [],
  attachments: c.attachments || [],
  logo_url: c.logoUrl || null,
  logo_storage_path: c.logoStoragePath || null,
  contacts: c.contacts || [],
  ...(c.createdAt ? { created_at: c.createdAt } : {}),
});

const vehicleFromRow = (r: any): Vehicle => ({
  id: r.id,
  companyId: r.company_id,
  type: r.type,
  unitNumber: r.unit_number || "",
  vin: r.vin || undefined,
  model: r.model || undefined,
  year: r.year ?? undefined,
  assignedDriver: r.assigned_driver || undefined,
  ownershipType: r.ownership_type || undefined,
  leaseProvider: r.lease_provider || undefined,
  domicileAddress: r.domicile_address || undefined,
  ownerName: r.owner_name || undefined,
  stateRegistered: r.state_registered || undefined,
  linkedTruckId: r.linked_truck_id || undefined,
  status: r.status || undefined,
  notes: r.notes || undefined,
  attachments: r.attachments || [],
  maintenanceEnabled: r.maintenance_enabled || undefined,
  oilType: r.oil_type || undefined,
  currentMileage: r.current_mileage ?? undefined,
  oilChangeInterval: r.oil_change_interval ?? undefined,
  lastOilChangeMileage: r.last_oil_change_mileage ?? undefined,
  currentMileageDate: r.current_mileage_date || undefined,
  lastOilChangeDate: r.last_oil_change_date || undefined,
  complianceInspections: r.compliance_inspections || [],
  createdBy: r.created_by || undefined,
  createdAt: r.created_at || undefined,
  currentMileageUpdatedBy: r.current_mileage_updated_by || undefined,
  lastOilChangePerformedBy: r.last_oil_change_performed_by || undefined,
});
const vehicleToRow = (v: Partial<Vehicle>) => ({
  ...(v.id ? { id: v.id } : {}),
  company_id: v.companyId,
  type: v.type,
  unit_number: v.unitNumber || "",
  vin: v.vin || null,
  model: v.model || null,
  year: v.year ?? null,
  assigned_driver: v.assignedDriver || null,
  ownership_type: v.ownershipType || null,
  lease_provider: v.leaseProvider || null,
  domicile_address: v.domicileAddress || null,
  owner_name: v.ownerName || null,
  state_registered: v.stateRegistered || null,
  linked_truck_id: v.linkedTruckId || null,
  status: v.status || null,
  notes: v.notes || null,
  attachments: v.attachments || [],
  maintenance_enabled: v.maintenanceEnabled || false,
  oil_type: v.oilType || null,
  current_mileage: v.currentMileage ?? null,
  oil_change_interval: v.oilChangeInterval ?? null,
  last_oil_change_mileage: v.lastOilChangeMileage ?? null,
  current_mileage_date: v.currentMileageDate || null,
  last_oil_change_date: v.lastOilChangeDate || null,
  compliance_inspections: v.complianceInspections || [],
  created_by: v.createdBy || null,
  current_mileage_updated_by: v.currentMileageUpdatedBy || null,
  last_oil_change_performed_by: v.lastOilChangePerformedBy || null,
});

const caseFromRow = (r: any, stops: ServiceStop[] = []): Case => ({
  id: r.id,
  caseNumber: r.case_number,
  companyId: r.company_id,
  vehicleId: r.vehicle_id,
  driverName: r.driver_name || "",
  category: r.category || "",
  issueDescription: r.issue_description || "",
  statusId: r.status_id,
  agentId: r.agent_id || undefined,
  address: r.address || undefined,
  responsibleParty: r.responsible_party || undefined,
  resolutionMethodId: r.resolution_method_id || undefined,
  operationalOutcomeId: r.operational_outcome_id || undefined,
  attachments: r.attachments || [],
  serviceStops: stops,
  openDate: r.open_date,
  doneDate: r.done_date || undefined,
  createdAt: r.created_at,
});
const caseToRow = (c: Partial<Case>) => ({
  ...(c.id ? { id: c.id } : {}),
  case_number: c.caseNumber,
  company_id: c.companyId,
  vehicle_id: c.vehicleId,
  driver_name: c.driverName || "",
  category: c.category || "",
  issue_description: c.issueDescription || "",
  status_id: c.statusId,
  agent_id: c.agentId || null,
  address: c.address || null,
  responsible_party: c.responsibleParty || null,
  resolution_method_id: c.resolutionMethodId || null,
  operational_outcome_id: c.operationalOutcomeId || null,
  attachments: c.attachments || [],
  ...(c.openDate ? { open_date: c.openDate } : {}),
  done_date: c.doneDate || null,
  ...(c.createdAt ? { created_at: c.createdAt } : {}),
});

const stopFromRow = (r: any): ServiceStop => ({
  id: r.id,
  caseId: r.case_id,
  shopName: r.shop_name || "",
  address: r.address || "",
  phone: r.phone || undefined,
  note: r.note || undefined,
  createdAt: r.created_at,
});
/** Detect meaningful field changes between two Case snapshots and produce a human-readable summary. */
function getCaseChanges(prev: Case, next: Case): { fields: string[]; summary: string } {
  const fieldLabels: Record<string, string> = {
    companyId: 'Company',
    vehicleId: 'Vehicle',
    driverName: 'Driver',
    category: 'Category',
    issueDescription: 'Description',
    statusId: 'Status',
    agentId: 'Agent',
    responsibleParty: 'Responsible party',
    resolutionMethodId: 'Resolution',
    operationalOutcomeId: 'Outcome',
    address: 'Address',
    caseNumber: 'Case number',
  };
  const changed: string[] = [];
  for (const key of Object.keys(fieldLabels)) {
    const a = (prev as any)[key];
    const b = (next as any)[key];
    if (a !== b) changed.push(fieldLabels[key]);
  }
  return { fields: changed, summary: changed.join(', ') };
}

const paymentFromRow = (r: any): Payment => ({
  id: r.id,
  caseId: r.case_id,
  amount: Number(r.amount),
  method: r.method || "",
  originalAmount: r.original_amount != null ? Number(r.original_amount) : undefined,
  paidAmount: r.paid_amount != null ? Number(r.paid_amount) : undefined,
  savingsAmount: r.savings_amount != null ? Number(r.savings_amount) : undefined,
  savingsReason: r.savings_reason || undefined,
  createdAt: r.created_at,
});
const logFromRow = (r: any): ActivityLogEntry => ({
  id: r.id,
  caseId: r.case_id,
  type: r.type,
  message: r.message || "",
  metadata: r.metadata || undefined,
  replyToId: r.reply_to_id || undefined,
  attachmentId: r.attachment_id || undefined,
  attachmentIds: r.attachment_ids || undefined,
  pinned: r.pinned || undefined,
  caption: r.caption || undefined,
  editedAt: r.edited_at || undefined,
  status: r.status || undefined,
  createdAt: r.created_at,
  actorId: r.actor_id || undefined,
  actorSnapshot: r.actor_snapshot || undefined,
});
const logToRow = (l: Partial<ActivityLogEntry>) => ({
  ...(l.id ? { id: l.id } : {}),
  case_id: l.caseId,
  type: l.type,
  message: l.message || "",
  metadata: l.metadata || null,
  reply_to_id: l.replyToId || null,
  attachment_id: l.attachmentId || null,
  attachment_ids: l.attachmentIds || null,
  pinned: l.pinned || false,
  caption: l.caption || null,
  edited_at: l.editedAt || null,
  status: l.status || null,
  actor_id: l.actorId || null,
  actor_snapshot: l.actorSnapshot ? (l.actorSnapshot as any) : null,
  ...(l.createdAt ? { created_at: l.createdAt } : {}),
});

interface FleetContextValue {
  state: State;
  shops: Shop[];
  dropdowns: DynamicDropdowns;
  loading: boolean;
  refetch: () => Promise<void>;
  addCompany: (data: Omit<Company, "id" | "createdAt">) => Promise<Company>;
  updateCompany: (company: Company) => void;
  deleteCompany: (id: string) => void;
  addVehicle: (data: Omit<Vehicle, "id">) => Promise<Vehicle>;
  updateVehicle: (vehicle: Vehicle) => Promise<boolean>;
  deleteVehicle: (id: string) => void;
  addCase: (
    data: Omit<
      Case,
      | "id"
      | "openDate"
      | "createdAt"
      | "attachments"
      | "doneDate"
      | "serviceStops"
    >,
  ) => Promise<Case | null>;
  updateCase: (c: Case) => Promise<boolean>;
  patchCase: (id: string, updater: (c: Case) => Case) => Promise<boolean>;
  deleteCase: (id: string) => void;
  updateCaseStatus: (caseId: string, statusId: string) => Promise<boolean>;
  /** Change a vehicle's operational status with concurrency guard, vehicle history, and case activity. */
  changeVehicleStatus: (args: {
    vehicleId: string;
    newStatus: string;
    reason: string;
    caseId?: string;
    caseNumber?: string;
    expectedStatus?: string | null;
  }) => Promise<{ ok: boolean; conflict?: boolean }>;
  setAutoStatusSync: (config: AutoStatusSyncConfig) => Promise<boolean>;
  setShopCompanyPrefs: (prefs: Record<string, string[]>) => Promise<boolean>;
  setCaseWorkScope: (
    caseId: string,
    patch: { includePm?: boolean; includeDot?: boolean },
  ) => Promise<boolean>;
  addAttachment: (
    caseId: string,
    attachment: Omit<Attachment, "id" | "createdAt">,
  ) => void;
  addAttachmentGroup: (
    caseId: string,
    attachments: (Omit<Attachment, "createdAt"> & { id?: string })[],
    caption?: string,
  ) => ActivityLogEntry | null;
  deleteAttachment: (caseId: string, attachmentId: string) => void;
  addPayment: (data: Omit<Payment, "id" | "createdAt">) => Promise<Payment>;
  updatePayment: (payment: Payment) => void;
  deletePayment: (id: string) => void;
  addNote: (caseId: string, message: string, replyToId?: string) => void;
  addLog: (
    caseId: string,
    type: ActivityLogEntry["type"],
    message: string,
    metadata?: Record<string, string>,
    replyToId?: string,
    attachmentId?: string,
  ) => void;
  updateLog: (log: ActivityLogEntry) => void;
  deleteLog: (id: string) => void;
  togglePinLog: (id: string) => void;
  addServiceStop: (
    caseId: string,
    stop: Omit<ServiceStop, "id" | "caseId" | "createdAt">,
  ) => void;
  setStatuses: (statuses: WorkflowStatus[]) => void;
  setDropdowns: (dropdowns: DynamicDropdowns) => void;
  addShift: (agentId: string, shift: Omit<Shift, "id">) => void;
  updateShift: (agentId: string, shift: Shift) => void;
  deleteShift: (agentId: string, shiftId: string) => void;
  upsertInspection: (inspection: WeeklyInspection) => void;
  deleteInspection: (id: string) => void;
  setInspectionStatuses: (statuses: InspectionStatus[]) => void;
  setResolutionMethods: (methods: ResolutionMethod[]) => void;
  setOperationalOutcomes: (outcomes: OperationalOutcome[]) => void;
  setPartyMethodMap: (map: PartyMethodMap) => void;
  /** Globally delete an attachment: DB row + storage + strip from any case/company/vehicle attachments JSON arrays. */
  deleteAttachmentEverywhere: (target: {
    id?: string;
    url?: string;
    storagePath?: string | null;
  }) => Promise<void>;
  addShop: (data: Omit<Shop, "id" | "createdAt">) => Promise<Shop>;
  updateShop: (shop: Shop) => void;
  deleteShop: (id: string) => Promise<void>;
  /** Restore a soft-deleted row from the Bin. */
  restoreEntity: (table: BinTable, id: string) => Promise<void>;
  /** Permanently delete a row already in the Bin (removes its storage files too). */
  permanentlyDeleteEntity: (table: BinTable, id: string) => Promise<void>;
  toggleShopPin: (id: string) => Promise<void>;
  addCaseShop: (caseId: string, shop: Shop) => Promise<boolean>;
  updateCaseShopNote: (id: string, note: string) => void;
  removeCaseShop: (id: string) => void;
  removeServiceStop: (id: string) => Promise<void>;
  writeVehicleEvent: (event: {
    id?: string;
    vehicleId: string;
    action: string;
    field?: string;
    previousValue?: string;
    newValue?: string;
    metadata?: Record<string, unknown>;
  }) => void;
}

const FleetContext = createContext<FleetContextValue | null>(null);

function logErr(label: string, err: any) {
  console.error(`[Fleet] ${label}:`, err?.message || err);
}

/** One-time push of legacy localStorage data into Supabase (only if cloud is empty). */
async function maybeMigrateLegacy(): Promise<void> {
  if (localStorage.getItem(MIGRATION_FLAG)) return;
  const raw = localStorage.getItem(LEGACY_KEY);
  if (!raw) {
    localStorage.setItem(MIGRATION_FLAG, "1");
    return;
  }
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    localStorage.setItem(MIGRATION_FLAG, "1");
    return;
  }

  // Only migrate if cloud is empty for companies (best heuristic).
  // Intentionally unscoped: the legacy import belongs to the primary tenant
  // only and must never fire again just because a different tenant is empty.
  const { count } = await supabase.from("companies")
    .select("*", { count: "exact", head: true });
  if ((count ?? 0) > 0) {
    localStorage.setItem(MIGRATION_FLAG, "1");
    return;
  }

  const companies: Company[] = parsed.companies || [];
  const vehicles: Vehicle[] = parsed.vehicles || [];
  const cases: Case[] = parsed.cases || [];
  const payments: Payment[] = parsed.payments || [];
  const logs: ActivityLogEntry[] = parsed.activityLog || [];

  if (companies.length)
    await supabase.from("companies").insert(companies.map(companyToRow));
  if (vehicles.length)
    await supabase.from("vehicles").insert(vehicles.map(vehicleToRow));
  if (cases.length) {
    await supabase.from("cases").insert(cases.map((c) => caseToRow(c)));
    const stops: any[] = [];
    cases.forEach((c) =>
      (c.serviceStops || []).forEach((s) =>
        stops.push({
          id: s.id,
          case_id: c.id,
          shop_name: s.shopName,
          address: s.address,
          phone: s.phone || null,
          note: s.note || null,
          created_at: s.createdAt,
        }),
      ),
    );
    if (stops.length) await supabase.from("service_stops").insert(stops);
  }
  if (payments.length)
    await supabase.from("payments").insert(
      payments.map((p) => ({
        id: p.id,
        case_id: p.caseId,
        amount: p.amount,
        method: p.method,
        created_at: p.createdAt,
      })),
    );
  if (logs.length)
    await supabase.from("activity_logs").insert(logs.map(logToRow));

  localStorage.setItem(MIGRATION_FLAG, "1");
  // Keep legacy key around as a backup but stop using it.
}

/** One-time push of legacy localStorage CONFIG (statuses/dropdowns/schedules/inspections) to Supabase. */
async function maybeMigrateLegacyConfig(): Promise<void> {
  if (localStorage.getItem(CONFIG_MIGRATION_FLAG)) return;

  // Only migrate if cloud config is empty.
  const [
    { count: stCount },
    { count: isCount },
    { count: shCount },
    { count: wiCount },
    { count: cfgCount },
  ] = await Promise.all([
    supabase.from("workflow_statuses")
      .select("*", { count: "exact", head: true }),
    supabase.from("inspection_statuses")
      .select("*", { count: "exact", head: true }),
    supabase.from("shifts").select("*", { count: "exact", head: true }),
    supabase.from("weekly_inspections")
      .select("*", { count: "exact", head: true }),
    supabase.from("app_config").select("*", { count: "exact", head: true }),
  ]);

  // Pull source from new local key first, fall back to legacy.
  let local: any = null;
  try {
    const rawLocal = localStorage.getItem(LOCAL_KEY);
    if (rawLocal) local = JSON.parse(rawLocal);
  } catch {
    /* ignore */
  }
  if (!local) {
    try {
      const rawLegacy = localStorage.getItem(LEGACY_KEY);
      if (rawLegacy) local = JSON.parse(rawLegacy);
    } catch {
      /* ignore */
    }
  }

  // Statuses
  if ((stCount ?? 0) === 0) {
    const statuses: WorkflowStatus[] = local?.statuses?.length
      ? local.statuses
      : DEFAULT_STATUSES;
    await supabase.from("workflow_statuses").insert(statuses.map(statusToRow));
  }
  // Inspection statuses
  if ((isCount ?? 0) === 0) {
    const istats: InspectionStatus[] = local?.inspectionStatuses?.length
      ? local.inspectionStatuses
      : DEFAULT_INSPECTION_STATUSES;
    await supabase
      .from("inspection_statuses")
      .insert(istats.map(inspStatusToRow));
  }
  // Shifts (from legacy schedules)
  if ((shCount ?? 0) === 0 && Array.isArray(local?.schedules)) {
    const rows: any[] = [];
    for (const sch of local.schedules as AgentSchedule[]) {
      for (const sh of sch.shifts || []) {
        rows.push({
          id: sh.id,
          agent_id: sch.agentId,
          day: sh.day,
          start_time: sh.start,
          end_time: sh.end,
        });
      }
    }
    if (rows.length) await supabase.from("shifts").insert(rows);
  }
  // Weekly inspections
  if (
    (wiCount ?? 0) === 0 &&
    Array.isArray(local?.inspections) &&
    local.inspections.length
  ) {
    await supabase
      .from("weekly_inspections")
      .insert((local.inspections as WeeklyInspection[]).map(inspectionToRow));
  }
  // Dropdowns config
  if ((cfgCount ?? 0) === 0) {
    const dd = local?.dropdowns || {};
    const rows = DROPDOWN_KEYS.map((k) => ({
      key: k,
      value: dd[k] || (initialState.dropdowns as any)[k],
    }));
    await supabase.from("app_config").insert(rows);
  }

  localStorage.setItem(CONFIG_MIGRATION_FLAG, "1");
}

export function FleetProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [loading, setLoading] = React.useState(true);
  // Always-fresh state ref — used by async loops (e.g. multi-delete) so awaits
  // don't operate on a stale snapshot and overwrite each other's removals.
  const stateRef = useRef(state);
  stateRef.current = state;

  /* ── Tenant scoping ──────────────────────────────────────────────────────
     Organizations are the top-level tenants. Every table that carries an
     organization_id is read through `orgTable()` so a route can never see
     another tenant's rows, even if a component forgets to filter. Inserts are
     covered by the database triggers in the organizations migration. */
  const { organizationId } = useAuth();
  const organizationIdRef = useRef<string | null>(organizationId);
  organizationIdRef.current = organizationId;

  const orgTables = useMemo(
    () =>
      new Set([
        "companies",
        "vehicles",
        "cases",
        "service_stops",
        "payments",
        "activity_logs",
        "workflow_statuses",
        "inspection_statuses",
        "shifts",
        "weekly_inspections",
        "operational_outcomes",
        "shops",
        "case_shops",
        "vehicle_events",
        "attachments",
      ]),
    [],
  );

  const orgTable = useCallback(
    (table: string) => {
      const builder = supabase.from(table);
      const orgId = organizationIdRef.current;
      if (!orgId || !orgTables.has(table)) return builder;
      if (typeof builder.eq !== "function") return builder;
      return builder.eq("organization_id", orgId);
    },
    [orgTables],
  );

  const fetchAll = useCallback(async (skipGate = false) => {
      // Skip if a mutation is in-flight (unless explicitly called from initial load)
      if (!skipGate && refetchGateRef.current) {
        return;
      }
      const [
      comps,
      vehs,
      cs,
      sts,
      pays,
      logs,
      wstats,
      istats,
      shifts,
      insps,
      cfg,
      rms,
      oos,
      rpms,
      shopsRes,
      csRes,
      veRes
    ] = await Promise.all([
      orgTable("companies")
        .select("*")
        .is("deleted_at", null)
        .order("created_at", { ascending: true }),
      orgTable("vehicles")
        .select("*")
        .is("deleted_at", null)
        .order("created_at", { ascending: true }),
      orgTable("cases")
        .select("*")
        .is("deleted_at", null)
        .order("created_at", { ascending: true }),
      orgTable("service_stops")
        .select("*")
        .order("created_at", { ascending: true }),
      orgTable("payments")
        .select("*")
        .order("created_at", { ascending: true }),
      orgTable("activity_logs")
        .select("*")
        .order("created_at", { ascending: false }),
      orgTable("workflow_statuses")
        .select("*")
        .order("order", { ascending: true }),
      orgTable("inspection_statuses")
        .select("*")
        .order("created_at", { ascending: true }),
      orgTable("shifts")
        .select("*")
        .order("created_at", { ascending: true }),
      orgTable("weekly_inspections")
        .select("*")
        .order("week_start", { ascending: true }),
      supabase.from("app_config").select("*"),
      supabase
        .from("resolution_methods")
        .select("*")
        .order("created_at", { ascending: true }),
      orgTable("operational_outcomes")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase.from("responsible_party_methods").select("*"),
      orgTable("shops")
        .select("*")
        .is("deleted_at", null)
        .order("created_at", { ascending: true }),
      orgTable("case_shops")
        .select("*")
        .order("created_at", { ascending: true }),
      orgTable("vehicle_events")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200),
    ]);
    if (shopsRes.error) logErr("load shops", shopsRes.error);
    if (csRes.error) logErr("load case_shops", csRes.error);
    if (veRes.error) logErr("load vehicle_events", veRes.error);

    // Guard: if any critical query failed, skip dispatching to avoid clearing data
    const criticalError = comps.error || pays.error || logs.error;
    if (criticalError) {
      logErr("load companies", comps.error);
      logErr("load payments", pays.error);
      logErr("load activity_logs", logs.error);
      return; // Don't overwrite state with partial/empty data
    }
    // Log non-critical errors but proceed
    if (vehs.error) logErr("load vehicles", vehs.error);
    if (cs.error) logErr("load cases", cs.error);
    if (sts.error) logErr("load service_stops", sts.error);
    if (wstats.error) logErr("load workflow_statuses", wstats.error);
    if (istats.error) logErr("load inspection_statuses", istats.error);
    if (shifts.error) logErr("load shifts", shifts.error);
    if (insps.error) logErr("load weekly_inspections", insps.error);
    if (cfg.error) logErr("load app_config", cfg.error);

    const stopsByCase: Record<string, ServiceStop[]> = {};
    (sts.data || []).forEach((r: any) => {
      const s = stopFromRow(r);
      (stopsByCase[s.caseId] ||= []).push(s);
    });

    const schedMap: Record<string, AgentSchedule> = {};
    (shifts.data || []).forEach((r: any) => {
      const sched = (schedMap[r.agent_id] ||= {
        agentId: r.agent_id,
        shifts: [],
      });
      sched.shifts.push({
        id: r.id,
        day: r.day,
        start: r.start_time,
        end: r.end_time,
      });
    });

    const ddPayload = { ...initialState.dropdowns };
    (cfg.data || []).forEach((r: any) => {
      if (DROPDOWN_KEYS.includes(r.key) && Array.isArray(r.value)) {
        (ddPayload as any)[r.key] = r.value;
      }
    });

    // Organization-scoped settings live under org-prefixed app_config keys.
    const orgCfgValue = (key: OrgConfigKey): unknown => {
      const row = (cfg.data || []).find(
        (r: any) => r.key === orgConfigKey(key, organizationIdRef.current),
      );
      return row?.value;
    };
    const rawPrefs = orgCfgValue("shop_company_prefs");
    const shopCompanyPrefs: Record<string, string[]> =
      rawPrefs && typeof rawPrefs === "object" && !Array.isArray(rawPrefs)
        ? (Object.fromEntries(
            Object.entries(rawPrefs as Record<string, unknown>)
              .filter(([, v]) => Array.isArray(v))
              .map(([k, v]) => [k, (v as unknown[]).filter((x): x is string => typeof x === "string")]),
          ) as Record<string, string[]>)
        : {};
    const rawScopes = orgCfgValue("case_work_scopes");
    const caseWorkScopes: Record<string, CaseWorkScope> =
      rawScopes && typeof rawScopes === "object" && !Array.isArray(rawScopes)
        ? (rawScopes as Record<string, CaseWorkScope>)
        : {};
    const autoStatusSync = normalizeAutoStatusSync(orgCfgValue("auto_status_sync"));

    // Build party→methods map
    const partyMap: PartyMethodMap = {};
    (rpms.data || []).forEach((r: any) => {
      (partyMap[r.responsible_party] ||= []).push(r.method_id);
    });

    const resolutionMethods: ResolutionMethod[] = (rms.data || []).length
      ? (rms.data as any[]).map((r: any) => ({ id: r.id, name: r.name }))
      : DEFAULT_RESOLUTION_METHODS;
    const operationalOutcomes: OperationalOutcome[] = (oos.data || []).length
      ? (oos.data as any[]).map((r: any) => ({ id: r.id, name: r.name }))
      : DEFAULT_OPERATIONAL_OUTCOMES;

    // Tenant isolation: records whose carrier account is no longer active (for
    // example a soft-deleted company) must not resurface as orphaned trucks,
    // drivers, cases or payments in the shared workspace.
    const activeCompanyIds = new Set((comps.data || []).map((r: any) => r.id));
    const vehicleRows = (vehs.data || []).filter(
      (r: any) => !r.company_id || activeCompanyIds.has(r.company_id),
    );
    const caseRows = (cs.data || []).filter(
      (r: any) => !r.company_id || activeCompanyIds.has(r.company_id),
    );
    const activeCaseIds = new Set(caseRows.map((r: any) => r.id));
    const paymentRows = (pays.data || []).filter((r: any) =>
      activeCaseIds.has(r.case_id),
    );

    dispatch({
      type: "SET_COMPANIES",
      payload: (comps.data || []).map(companyFromRow),
    });
    dispatch({
      type: "SET_VEHICLES",
      payload: vehicleRows.map(vehicleFromRow),
    });
    dispatch({
      type: "SET_CASES",
      payload: caseRows.map((r: any) =>
        caseFromRow(r, stopsByCase[r.id] || []),
      ),
    });
    dispatch({
      type: "SET_PAYMENTS",
      payload: paymentRows.map(paymentFromRow),
    });
    dispatch({ type: "SET_LOGS", payload: (logs.data || []).map(logFromRow) });
    dispatch({
      type: "LOAD_STATE",
      payload: {
        statuses: (wstats.data || []).length
          ? (wstats.data as any[]).map(statusFromRow)
          : DEFAULT_STATUSES,
        inspectionStatuses: (istats.data || []).length
          ? (istats.data as any[]).map(inspStatusFromRow)
          : DEFAULT_INSPECTION_STATUSES,
        schedules: Object.values(schedMap),
        inspections: (insps.data || []).map(inspectionFromRow),
        dropdowns: ddPayload,
        resolutionMethods,
        operationalOutcomes,
        partyMethodMap: partyMap,
        autoStatusSync,
        shopCompanyPrefs,
        caseWorkScopes,
        // Never fall back to the in-memory list: when every shop has been
        // deleted or binned, the database is the source of truth (empty here).
        shops: shopsRes.error
          ? state.shops
          : (shopsRes.data || []).map((r: any) => ({
                id: r.id,
                name: r.name,
                logoUrl: r.logo_url || undefined,
                address: r.address || undefined,
                state: r.state || undefined,
                city: r.city || undefined,
                phone: r.phone || undefined,
                email: r.email || undefined,
                hourlyRate:
                  r.hourly_rate != null ? Number(r.hourly_rate) : undefined,
                discountNotes: r.discount_notes || undefined,
                internalNotes: r.internal_notes || undefined,
                status: (r.status || "Active") as any,
                services: r.services || [],
                attachments: r.attachments || [],
                isPinned: r.is_pinned || false,
                createdAt: r.created_at,
                updatedAt: r.updated_at,
                createdBy: r.created_by || undefined,
                updatedBy: r.updated_by || undefined,
              })),
        caseShops: (csRes.data || []).map((r: any) => ({
          id: r.id,
          caseId: r.case_id,
          shopId: r.shop_id || undefined,
          shopNameSnapshot: r.shop_name_snapshot || "",
          shopAddressSnapshot: r.shop_address_snapshot || "",
          shopPhoneSnapshot: r.shop_phone_snapshot || undefined,
          shopEmailSnapshot: r.shop_email_snapshot || undefined,
          note: r.note || undefined,
          createdAt: r.created_at,
        })),
        vehicleEvents: (veRes.data || []).map((r: any) => ({
          id: r.id,
          vehicleId: r.vehicle_id,
          action: r.action,
          field: r.field || undefined,
          previousValue: r.previous_value || undefined,
          newValue: r.new_value || undefined,
          metadata: r.metadata || undefined,
          actorId: r.actor_id || undefined,
          actorSnapshot: r.actor_snapshot || undefined,
          createdAt: r.created_at,
        })),
      },
    });
  }, []);

  /* Initial cloud load + one-time legacy migration. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        await maybeMigrateLegacy();
        await maybeMigrateLegacyConfig();
        if (!cancelled) await fetchAll(true /* skipGate */);
      } catch (e) {
        logErr("initial load", e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchAll]);

  /* Reload whenever the active tenant changes (sign-in or invite claim). */
  const lastOrganizationRef = useRef<string | null>(organizationIdRef.current);
  useEffect(() => {
    if (lastOrganizationRef.current === organizationId) return;
    lastOrganizationRef.current = organizationId;
    if (!organizationId) return;
    void fetchAll(true /* skipGate */);
  }, [organizationId, fetchAll]);

  /* ── Pending mutation tracking ── */
  const pendingMutationsRef = useRef(0);
  const refetchGateRef = useRef(false);
  /** Call this BEFORE any mutation that could be overwritten by a refetch. */
  const trackMutation = useCallback(() => {
    pendingMutationsRef.current++;
    refetchGateRef.current = true;
  }, []);

  /** Call this AFTER the mutation DB write resolves (success or fail). */
  const completeMutation = useCallback(() => {
    pendingMutationsRef.current = Math.max(0, pendingMutationsRef.current - 1);
    if (pendingMutationsRef.current === 0) {
      refetchGateRef.current = false;
    }
  }, []);

  /** Safe refetch that respects pending mutations — skips if any mutation is in-flight. */
  const safeRefetch = useCallback(async () => {
    if (refetchGateRef.current) {
      return;
    }
    await fetchAll();
  }, [fetchAll]);

  /* Refetch on focus/visibility for cross-device sync — with debounce. */
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefetch = () => {
      if (timeout) clearTimeout(timeout);
      timeout = setTimeout(() => {
        safeRefetch();
        timeout = null;
      }, 300);
    };
    window.addEventListener("focus", scheduleRefetch);
    document.addEventListener("visibilitychange", scheduleRefetch);
    return () => {
      if (timeout) clearTimeout(timeout);
      window.removeEventListener("focus", scheduleRefetch);
      document.removeEventListener("visibilitychange", scheduleRefetch);
    };
  }, [safeRefetch]);

  /* Helper: collect storage paths from attachments arrays for cleanup on hard delete. */
  const collectPaths = (...arrs: (any[] | undefined)[]) => {
    const paths: string[] = [];
    arrs.forEach((a) =>
      (a || []).forEach((x: any) => {
        if (x?.storagePath) paths.push(x.storagePath);
      }),
    );
    return paths;
  };
  const cleanupStorage = async (paths: string[]) => {
    for (const p of paths) {
      try {
        await deleteFile(p);
      } catch {
        /* ignore */
      }
    }
  };

  const addLog = useCallback(
    (
      caseId: string,
      type: ActivityLogEntry["type"],
      message: string,
      metadata?: Record<string, string>,
      replyToId?: string,
      attachmentId?: string,
    ) => {
      const actor = getCurrentActor();
      const log: ActivityLogEntry = {
        id: uuid(),
        caseId,
        type,
        message,
        createdAt: new Date().toISOString(),
        metadata,
        replyToId,
        attachmentId,
        actorId: actor?.id,
        actorSnapshot: actor?.snapshot,
      };
      dispatch({ type: "ADD_LOG", payload: log });
      supabase
        .from("activity_logs")
        .insert(logToRow(log))
        .then(({ error }) => {
          if (error) logErr("insert activity_log", error);
        });
    },
    [],
  );

  /**
   * Change one vehicle's operational status with a database-side concurrency
   * guard. No state, activity or history is written when the write fails or
   * when another edit changed the status first.
   */
  const changeVehicleStatus = useCallback(
    async ({
      vehicleId,
      newStatus,
      reason,
      caseId,
      caseNumber,
      expectedStatus,
    }: {
      vehicleId: string;
      newStatus: string;
      reason: string;
      caseId?: string;
      caseNumber?: string;
      expectedStatus?: string | null;
    }): Promise<{ ok: boolean; conflict?: boolean }> => {
      const latest = stateRef.current.vehicles.find((v) => v.id === vehicleId);
      if (!latest) return { ok: false };
      if (!stateRef.current.dropdowns.vehicleStatuses.includes(newStatus)) return { ok: false };
      const prev = latest.status ?? null;
      if (expectedStatus !== undefined && (prev ?? null) !== (expectedStatus ?? null)) {
        return { ok: false, conflict: true };
      }
      if (prev === newStatus) return { ok: true };
      trackMutation();
      try {
        let query = supabase
          .from("vehicles")
          .update({ status: newStatus })
          .eq("id", vehicleId);
        query = prev === null ? query.is("status", null) : query.eq("status", prev);
        const { data, error } = await query.select("id");
        if (error) throw error;
        if (!data || data.length === 0) {
          // Someone else changed the status between our read and write.
          return { ok: false, conflict: true };
        }
        dispatch({ type: "UPDATE_VEHICLE", payload: { ...latest, status: newStatus } });
        const actor = getCurrentActor();
        const now = new Date().toISOString();
        const event: VehicleEvent = {
          id: uuid(),
          vehicleId,
          action: "vehicle.status_changed",
          field: "status",
          previousValue: prev ?? undefined,
          newValue: newStatus,
          metadata: { reason, caseId, caseNumber, unit: latest.unitNumber },
          actorId: actor?.id,
          actorSnapshot: actor?.snapshot,
          createdAt: now,
        };
        dispatch({ type: "ADD_VEHICLE_EVENT", payload: event });
        supabase
          .from("vehicle_events")
          .insert({
            id: event.id,
            vehicle_id: event.vehicleId,
            action: event.action,
            field: event.field || null,
            previous_value: event.previousValue || null,
            new_value: event.newValue || null,
            metadata: (event.metadata || {}) as any,
            actor_id: event.actorId || null,
            actor_snapshot: (event.actorSnapshot as any) || null,
            created_at: event.createdAt,
          })
          .then(({ error: evErr }: any) => {
            if (evErr) logErr("insert vehicle_event (status)", evErr);
          });
        if (caseId) {
          addLog(
            caseId,
            "status_change",
            `Operational status for ${latest.type} ${latest.unitNumber} changed from "${prev ?? "Unset"}" to "${newStatus}" — ${reason}`,
            {
              vehicleId,
              from: prev ?? "Unset",
              to: newStatus,
              reason,
              ...(caseNumber ? { caseNumber } : {}),
            },
          );
        }
        logActivity({
          action: "vehicle.status_changed",
          entityType: "vehicle",
          entityId: vehicleId,
          metadata: {
            unit: latest.unitNumber,
            from: prev ?? "Unset",
            to: newStatus,
            reason,
            ...(caseNumber ? { caseNumber } : {}),
          },
        });
        return { ok: true };
      } catch (e) {
        logErr("change vehicle status", e);
        return { ok: false };
      } finally {
        completeMutation();
      }
    },
    [addLog, trackMutation, completeMutation],
  );

  /**
   * Apply the configured category → vehicle status mapping for a non-final
   * case. Final cases never auto-change; the dispatcher is offered a release.
   */
  const syncVehicleStatusForCase = useCallback(
    async (caseAfter: Case, trigger: string) => {
      const cfg = stateRef.current.autoStatusSync;
      if (!cfg.enabled) return;
      if (!caseAfter.vehicleId) return;
      const caseStatus = stateRef.current.statuses.find((s) => s.id === caseAfter.statusId);
      if (caseStatus?.isFinal) return;
      const vehicleStatuses = stateRef.current.dropdowns.vehicleStatuses;
      const target = mappedStatusForCategory(cfg, caseAfter.category, vehicleStatuses);
      if (!target) return;
      const vehicle = stateRef.current.vehicles.find((v) => v.id === caseAfter.vehicleId);
      if (!vehicle) return;
      // Only explicit assigned vehicle; linked truck/trailer is never touched.
      if (vehicle.status === target) return;
      const reason = `${autoSyncReason(caseAfter, target)} Trigger: ${trigger}.`;
      await changeVehicleStatus({
        vehicleId: vehicle.id,
        newStatus: target,
        reason,
        caseId: caseAfter.id,
        caseNumber: caseAfter.caseNumber,
      });
    },
    [changeVehicleStatus],
  );

  const value: FleetContextValue = {
    state,
    loading,

    shops: state.shops,
    dropdowns: state.dropdowns,

    refetch: fetchAll,

    changeVehicleStatus,
    setAutoStatusSync: async (config) => {
      const prev = stateRef.current.autoStatusSync;
      const normalized = normalizeAutoStatusSync(config);
      dispatch({ type: "LOAD_STATE", payload: { autoStatusSync: normalized } });
      const ok = await saveOrgConfig("auto_status_sync", organizationIdRef.current, normalized);
      if (!ok) dispatch({ type: "LOAD_STATE", payload: { autoStatusSync: prev } });
      return ok;
    },
    setShopCompanyPrefs: async (prefs) => {
      const prev = stateRef.current.shopCompanyPrefs;
      dispatch({ type: "LOAD_STATE", payload: { shopCompanyPrefs: prefs } });
      const ok = await saveOrgConfig("shop_company_prefs", organizationIdRef.current, prefs);
      if (!ok) dispatch({ type: "LOAD_STATE", payload: { shopCompanyPrefs: prev } });
      return ok;
    },
    setCaseWorkScope: async (caseId, patch) => {
      const prevMap = stateRef.current.caseWorkScopes;
      const prev = prevMap[caseId];
      const includePm = patch.includePm ?? prev?.includePm ?? false;
      const includeDot = patch.includeDot ?? prev?.includeDot ?? false;
      if (
        (prev?.includePm ?? false) === includePm &&
        (prev?.includeDot ?? false) === includeDot
      ) {
        // Repeated submission: no write, no duplicate activity entry.
        return true;
      }
      const actor = getCurrentActor();
      const nextEntry: CaseWorkScope = {
        includePm,
        includeDot,
        updatedAt: new Date().toISOString(),
        updatedBy: actor ? { id: actor.id, name: actor.snapshot.displayName } : undefined,
      };
      const nextMap = { ...prevMap, [caseId]: nextEntry };
      dispatch({ type: "LOAD_STATE", payload: { caseWorkScopes: nextMap } });
      const ok = await saveOrgConfig("case_work_scopes", organizationIdRef.current, nextMap);
      if (!ok) {
        dispatch({ type: "LOAD_STATE", payload: { caseWorkScopes: prevMap } });
        return false;
      }
      const added: string[] = [];
      const removed: string[] = [];
      if (includePm !== (prev?.includePm ?? false)) {
        (includePm ? added : removed).push("PM service");
      }
      if (includeDot !== (prev?.includeDot ?? false)) {
        (includeDot ? added : removed).push("Annual DOT inspection");
      }
      const parts = [
        added.length ? `included ${added.join(" and ")}` : "",
        removed.length ? `removed ${removed.join(" and ")}` : "",
      ]
        .filter(Boolean)
        .join("; ");
      const c = stateRef.current.cases.find((x) => x.id === caseId);
      addLog(
        caseId,
        "updated",
        `Work scope updated on Case ${c?.caseNumber || ""}: ${parts}`,
        {
          scope: "case_work_scope",
          includePm: String(includePm),
          includeDot: String(includeDot),
        },
      );
      return true;
    },

    addCompany: async (data) => {
      const company: Company = {
        ...data,
        id: uuid(),
        createdAt: new Date().toISOString(),
      };
      dispatch({ type: "ADD_COMPANY", payload: company });
      trackMutation();
      try {
        const { error } = await supabase
          .from("companies")
          .insert(companyToRow(company));
        if (error) throw error;
        logActivity({ action: "company.created", entityType: "company", entityId: company.id, metadata: { name: company.name } });
      } catch (e) {
        logErr("insert company", e);
        dispatch({ type: "DELETE_COMPANY", payload: company.id });
      } finally {
        completeMutation();
      }
      return company;
    },
    updateCompany: async (company) => {
      const existing = stateRef.current.companies.find((c) => c.id === company.id);
      dispatch({ type: "UPDATE_COMPANY", payload: company });
      const { id, ...patch } = companyToRow(company);
      trackMutation();
      try {
        const { error } = await supabase
          .from("companies")
          .update(patch)
          .eq("id", company.id);
        if (error) throw error;
        logActivity({ action: "company.updated", entityType: "company", entityId: company.id, metadata: { name: company.name } });
      } catch (e) {
        logErr("update company", e);
        if (existing) dispatch({ type: "UPDATE_COMPANY", payload: existing });
      } finally {
        completeMutation();
      }
    },
    deleteCompany: async (id) => {
      const company = stateRef.current.companies.find((c) => c.id === id);
      dispatch({ type: "DELETE_COMPANY", payload: id });
      trackMutation();
      try {
        const actor = getCurrentActor();
        const { error } = await supabase
          .from("companies")
          .update({
            deleted_at: new Date().toISOString(),
            deleted_by: actor
              ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl }
              : null,
          })
          .eq("id", id);
        if (error) throw error;
        logActivity({ action: "company.deleted", entityType: "company", entityId: id, metadata: { name: company?.name } });
      } catch (e) {
        logErr("delete company", e);
        if (company) dispatch({ type: "ADD_COMPANY", payload: company });
      } finally {
        completeMutation();
      }
    },

    addVehicle: async (data) => {
      const actor = getCurrentActor();
      const now = new Date().toISOString();
      const vehicle: Vehicle = {
        ...data,
        id: uuid(),
        createdAt: now,
        createdBy: actor ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl } : undefined,
      };
      dispatch({ type: "ADD_VEHICLE", payload: vehicle });
      trackMutation();
      try {
        const { error } = await supabase
          .from("vehicles")
          .insert(vehicleToRow(vehicle));
        if (error) throw error;
        logActivity({ action: "vehicle.created", entityType: "vehicle", entityId: vehicle.id, metadata: { unit: vehicle.unitNumber, type: vehicle.type } });
      } catch (e) {
        logErr("insert vehicle", e);
        dispatch({ type: "DELETE_VEHICLE", payload: vehicle.id });
      } finally {
        completeMutation();
      }
      return vehicle;
    },
    deleteVehicle: async (id) => {
      const vehicle = stateRef.current.vehicles.find((v) => v.id === id);
      dispatch({ type: "DELETE_VEHICLE", payload: id });
      trackMutation();
      try {
        const actor = getCurrentActor();
        const { error } = await supabase
          .from("vehicles")
          .update({
            deleted_at: new Date().toISOString(),
            deleted_by: actor
              ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl }
              : null,
          })
          .eq("id", id);
        if (error) throw error;
        logActivity({ action: "vehicle.deleted", entityType: "vehicle", entityId: id, metadata: { unit: vehicle?.unitNumber } });
      } catch (e) {
        logErr("delete vehicle", e);
        if (vehicle) dispatch({ type: "ADD_VEHICLE", payload: vehicle });
      } finally {
        completeMutation();
      }
    },

    addCase: async (data) => {
      const now = new Date().toISOString();
      const c: Case = {
        ...data,
        id: uuid(),
        openDate: now,
        createdAt: now,
        attachments: [],
        serviceStops: [],
        doneDate: undefined,
      };
      dispatch({ type: "ADD_CASE", payload: c });
      trackMutation();
      try {
        const { error } = await supabase
          .from("cases")
          .insert(caseToRow(c));
        if (error) throw error;
        addLog(c.id, "created", `Case ${c.caseNumber} created`, {
          caseNumber: c.caseNumber,
          companyId: c.companyId,
          vehicleId: c.vehicleId,
          driverName: c.driverName,
          category: c.category,
          issueDescription: c.issueDescription,
        });
        logActivity({ action: "case.created", entityType: "case", entityId: c.id, metadata: { caseNumber: c.caseNumber, companyId: c.companyId, vehicleId: c.vehicleId, driverName: c.driverName, category: c.category } });
        await syncVehicleStatusForCase(c, "case created");
        return c;
      } catch (e) {
        logErr("insert case", e);
        dispatch({ type: "DELETE_CASE", payload: c.id });
        return null;
      } finally {
        completeMutation();
      }
    },
    updateCase: async (c) => {
      const existing = stateRef.current.cases.find((x) => x.id === c.id);
      dispatch({ type: "UPDATE_CASE", payload: c });
      const { id, ...patch } = caseToRow(c);
      trackMutation();
      try {
        const { error } = await supabase
          .from("cases")
          .update(patch)
          .eq("id", c.id);
        if (error) throw error;
        // Detect meaningful field changes and log each as an activity entry
        if (existing) {
          const changes = getCaseChanges(existing, c);
          if (changes.fields.length > 0) {
            addLog(
              c.id,
              "updated",
              `Updated ${changes.summary} on Case ${c.caseNumber}`,
              { fields: changes.fields.join(','), caseNumber: c.caseNumber },
            );
          }
          if (
            existing.category !== c.category ||
            existing.vehicleId !== c.vehicleId ||
            existing.statusId !== c.statusId
          ) {
            // Re-evaluate the affected (new) unit only; never restore the old unit.
            await syncVehicleStatusForCase(c, "case updated");
          }
        }
        logActivity({ action: "case.updated", entityType: "case", entityId: c.id, metadata: { caseNumber: c.caseNumber } });
        return true;
      } catch (e) {
        logErr("update case", e);
        if (existing) dispatch({ type: "UPDATE_CASE", payload: existing });
        return false;
      } finally {
        completeMutation();
      }
    },
    patchCase: async (id, updater) => {
      const current = stateRef.current.cases.find((c) => c.id === id);
      if (!current) return false;
      const next = updater(current);
      dispatch({ type: "UPDATE_CASE", payload: next });
      const { id: _omit, ...patch } = caseToRow(next);
      trackMutation();
      try {
        const { error } = await supabase
          .from("cases")
          .update(patch)
          .eq("id", id);
        if (error) throw error;
        // Detect meaningful field changes and log each as an activity entry
        const changes = getCaseChanges(current, next);
        if (changes.fields.length > 0) {
          addLog(
            id,
            "updated",
            `Updated ${changes.summary} on Case ${current.caseNumber}`,
            { fields: changes.fields.join(','), caseNumber: current.caseNumber },
          );
        }
        if (
          current.category !== next.category ||
          current.vehicleId !== next.vehicleId ||
          current.statusId !== next.statusId
        ) {
          await syncVehicleStatusForCase(next, "case updated");
        }
        logActivity({ action: "case.updated", entityType: "case", entityId: id, metadata: { caseNumber: current.caseNumber } });
        return true;
      } catch (e) {
        logErr("patch case", e);
        dispatch({ type: "UPDATE_CASE", payload: current });
        return false;
      } finally {
        completeMutation();
      }
    },
    deleteCase: async (id) => {
      const c = stateRef.current.cases.find((x) => x.id === id);
      dispatch({ type: "DELETE_CASE", payload: id });
      trackMutation();
      try {
        const actor = getCurrentActor();
        const { error } = await supabase
          .from("cases")
          .update({
            deleted_at: new Date().toISOString(),
            deleted_by: actor
              ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl }
              : null,
          })
          .eq("id", id);
        if (error) throw error;
        logActivity({ action: "case.deleted", entityType: "case", entityId: id, metadata: { caseNumber: c?.caseNumber } });
      } catch (e) {
        logErr("delete case", e);
        if (c) dispatch({ type: "ADD_CASE", payload: c });
      } finally {
        completeMutation();
      }
    },
    updateCaseStatus: async (caseId, statusId) => {
      const c = stateRef.current.cases.find((x) => x.id === caseId);
      const newStatus = stateRef.current.statuses.find((s) => s.id === statusId);
      if (!c || !newStatus) return false;
      // Repeated submission of the same status: no duplicate write or log.
      if (c.statusId === statusId) return true;
      const oldStatus = stateRef.current.statuses.find((s) => s.id === c.statusId);
      const updated: Case = {
        ...c,
        statusId,
        doneDate: newStatus.isFinal ? new Date().toISOString() : undefined,
      };
      dispatch({ type: "UPDATE_CASE", payload: updated });
      trackMutation();
      try {
        const { error } = await supabase
          .from("cases")
          .update({ status_id: statusId, done_date: updated.doneDate || null })
          .eq("id", caseId);
        if (error) throw error;
        addLog(
          caseId,
          "status_change",
          `Status changed from "${oldStatus?.name || "Unknown"}" to "${newStatus.name}"`,
        );
        logActivity({ action: "case.status_changed", entityType: "case", entityId: caseId, metadata: { from: oldStatus?.name || "Unknown", to: newStatus.name } });
        // Final statuses never auto-change; the dispatcher is offered a release.
        if (!newStatus.isFinal) {
          await syncVehicleStatusForCase(updated, "case status changed");
        }
        return true;
      } catch (e) {
        logErr("update case status", e);
        dispatch({ type: "UPDATE_CASE", payload: c });
        return false;
      } finally {
        completeMutation();
      }
    },

    addAttachment: async (caseId, att) => {
      const c = stateRef.current.cases.find((x) => x.id === caseId);
      if (!c) return;
      const attachment: Attachment = {
        ...att,
        id: uuid(),
        createdAt: new Date().toISOString(),
      };
      const next = { ...c, attachments: [...c.attachments, attachment] };
      dispatch({ type: "UPDATE_CASE", payload: next });
      trackMutation();
      try {
        const { error } = await supabase
          .from("cases")
          .update({ attachments: next.attachments })
          .eq("id", caseId);
        if (error) throw error;
        addLog(
          caseId,
          "attachment",
          `Attachment "${att.name}" added`,
          undefined,
          undefined,
          attachment.id,
        );
        logActivity({ action: "file.uploaded", entityType: "case", entityId: caseId, metadata: { fileName: att.name, attachmentId: attachment.id } });
      } catch (e) {
        logErr("add attachment", e);
        dispatch({ type: "UPDATE_CASE", payload: c });
      } finally {
        completeMutation();
      }
    },
    updateVehicle: async (vehicle) => {
      const existing = stateRef.current.vehicles.find((v) => v.id === vehicle.id);
      const actor = getCurrentActor();
      const enriched = { ...vehicle };
      // Collect event data objects — do NOT write to DB or dispatch to state eagerly
      const pendingEvents: Array<{
        id: string;
        action: string;
        field?: string;
        previousValue?: string;
        newValue?: string;
        metadata?: Record<string, unknown>;
      }> = [];

      // Capture actor when mileage fields change + build event data
      if (actor && existing) {
        const mileageChanged =
          vehicle.currentMileage !== existing.currentMileage ||
          vehicle.currentMileageDate !== existing.currentMileageDate;
        const oilChanged =
          vehicle.lastOilChangeMileage !== existing.lastOilChangeMileage ||
          vehicle.lastOilChangeDate !== existing.lastOilChangeDate;

        if (mileageChanged) {
          enriched.currentMileageUpdatedBy = {
            id: actor.id,
            displayName: actor.snapshot.displayName,
            avatarUrl: actor.snapshot.avatarUrl,
          };
          pendingEvents.push({
            id: uuid(),
            action: vehicle.currentMileageDate !== existing.currentMileageDate && vehicle.currentMileage === existing.currentMileage
              ? "mileage.date_updated"
              : "mileage.updated",
            field: "currentMileage",
            previousValue: existing.currentMileage != null ? existing.currentMileage.toLocaleString() : undefined,
            newValue: vehicle.currentMileage != null ? vehicle.currentMileage.toLocaleString() : undefined,
            metadata: {
              date: vehicle.currentMileageDate || existing.currentMileageDate || "",
              unit: vehicle.unitNumber,
            },
          });
        }
        if (oilChanged) {
          enriched.lastOilChangePerformedBy = {
            id: actor.id,
            displayName: actor.snapshot.displayName,
            avatarUrl: actor.snapshot.avatarUrl,
          };
          pendingEvents.push({
            id: uuid(),
            action: "maintenance.oil_change_logged",
            field: "lastOilChange",
            previousValue: existing.lastOilChangeMileage != null
              ? `${existing.lastOilChangeMileage.toLocaleString()} mi`
              : undefined,
            newValue: vehicle.lastOilChangeMileage != null
              ? `${vehicle.lastOilChangeMileage.toLocaleString()} mi`
              : undefined,
            metadata: {
              unit: vehicle.unitNumber,
              mileage: vehicle.lastOilChangeMileage != null ? String(vehicle.lastOilChangeMileage) : "",
              date: vehicle.lastOilChangeDate || "",
            },
          });
        }

        if (vehicle.maintenanceEnabled !== existing.maintenanceEnabled) {
          pendingEvents.push({
            id: uuid(),
            action: vehicle.maintenanceEnabled ? "maintenance.enabled" : "maintenance.disabled",
            metadata: { unit: vehicle.unitNumber },
          });
        }

        if (vehicle.oilType !== existing.oilType) {
          pendingEvents.push({
            id: uuid(),
            action: "maintenance.oil_type_updated",
            field: "oilType",
            previousValue: existing.oilType || undefined,
            newValue: vehicle.oilType || undefined,
            metadata: { unit: vehicle.unitNumber },
          });
        }

        if (vehicle.oilChangeInterval !== existing.oilChangeInterval) {
          pendingEvents.push({
            id: uuid(),
            action: "maintenance.interval_updated",
            field: "oilChangeInterval",
            previousValue: existing.oilChangeInterval != null ? `${existing.oilChangeInterval.toLocaleString()} mi` : undefined,
            newValue: vehicle.oilChangeInterval != null ? `${vehicle.oilChangeInterval.toLocaleString()} mi` : undefined,
            metadata: { unit: vehicle.unitNumber },
          });
        }
      }

      // Manual status edits from vehicle forms are also recorded in vehicle history.
      if (existing && vehicle.status !== existing.status) {
        pendingEvents.push({
          id: uuid(),
          action: "vehicle.status_changed",
          field: "status",
          previousValue: existing.status || undefined,
          newValue: vehicle.status || undefined,
          metadata: { unit: vehicle.unitNumber, reason: "Manual status update" },
        });
      }

      // Optimistic vehicle state update (events NOT dispatched yet — only after DB confirmation)
      dispatch({ type: "UPDATE_VEHICLE", payload: enriched });

      // Persist to DB: vehicle first, then events only if vehicle succeeds
      const { id, ...patch } = vehicleToRow(enriched);
      trackMutation();
      try {
        const { error } = await supabase
          .from("vehicles")
          .update(patch)
          .eq("id", vehicle.id);
        if (error) throw error;

        // Only after vehicle DB write succeeds, persist events to DB and state
        if (pendingEvents.length > 0) {
          const actor2 = getCurrentActor();
          const now = new Date().toISOString();
          const eventRows = pendingEvents.map((ev) => ({
            id: ev.id,
            vehicle_id: vehicle.id,
            action: ev.action,
            field: ev.field || null,
            previous_value: ev.previousValue || null,
            new_value: ev.newValue || null,
            metadata: (ev.metadata || {}) as any,
            actor_id: actor2?.id || null,
            actor_snapshot: (actor2?.snapshot as any) || null,
            created_at: now,
          }));

          const { error: eventError } = await supabase
            .from("vehicle_events")
            .insert(eventRows);

          if (eventError) {
            logErr("insert vehicle_events batch", eventError);
          } else {
            // Only dispatch events to local state after DB success
            for (const ev of pendingEvents) {
              dispatch({
                type: "ADD_VEHICLE_EVENT",
                payload: {
                  id: ev.id,
                  vehicleId: vehicle.id,
                  action: ev.action,
                  field: ev.field,
                  previousValue: ev.previousValue,
                  newValue: ev.newValue,
                  metadata: ev.metadata,
                  actorId: actor2?.id,
                  actorSnapshot: actor2?.snapshot,
                  createdAt: now,
                },
              });
            }
          }
        }

        // Log activity INSIDE success path, before completeMutation
        logActivity({ action: "vehicle.updated", entityType: "vehicle", entityId: vehicle.id, metadata: { unit: vehicle.unitNumber } });
        return true;
      } catch (e) {
        logErr("update vehicle", e);
        // Rollback optimistic vehicle dispatch only (events were never dispatched)
        if (existing) {
          dispatch({ type: "UPDATE_VEHICLE", payload: existing });
        }
        toast.error("Failed to save vehicle changes — please try again");
        return false;
      } finally {
        completeMutation();
      }
    },
    addAttachmentGroup: (caseId, atts, caption) => {
      // Phase 3: attachments live in the `attachments` table only — DO NOT mutate
      // case.attachments. This helper now only emits ONE grouped activity log
      // referencing pre-existing attachment ids.
      if (atts.length === 0) return null;
      const now = new Date().toISOString();
      const ids = atts.map((a) => a.id || uuid());
      const actor = getCurrentActor();
      const log: ActivityLogEntry = {
        id: uuid(),
        caseId,
        type: "attachment",
        message:
          atts.length === 1
            ? `Attachment "${atts[0].name}" added`
            : `${atts.length} attachments added`,
        createdAt: now,
        attachmentId: ids[0],
        attachmentIds: ids,
        caption: caption?.trim() || undefined,
        actorId: actor?.id,
        actorSnapshot: actor?.snapshot,
      };
      dispatch({ type: "ADD_LOG", payload: log });
      supabase
        .from("activity_logs")
        .insert(logToRow(log))
        .then(({ error }) => {
          if (error) logErr("insert log group", error);
        });
      if (atts.length > 0) {
        logActivity({ action: "file.uploaded", entityType: "case", entityId: caseId, metadata: { fileCount: String(atts.length), firstFileName: atts[0].name } });
      }
      return log;
    },
    deleteAttachment: (caseId, attachmentId) => {
      const c = state.cases.find((x) => x.id === caseId);
      if (!c) return;
      const att = c.attachments.find((a) => a.id === attachmentId);
      const next = {
        ...c,
        attachments: c.attachments.filter((a) => a.id !== attachmentId),
      };
      dispatch({ type: "UPDATE_CASE", payload: next });
      supabase
        .from("cases")
        .update({ attachments: next.attachments })
        .eq("id", caseId)
        .then(({ error }) => {
          if (error) logErr("remove attachment", error);
        });
      if (att?.storagePath) deleteFile(att.storagePath).catch(() => {});
      addLog(
        caseId,
        "attachment",
        `Attachment "${att?.name || "unknown"}" removed`,
      );
      logActivity({ action: "file.deleted", entityType: "case", entityId: caseId, metadata: { fileName: att?.name || "unknown", attachmentId } });
    },

    addPayment: async (data) => {
      // Compute savings
      let savingsAmount: number | undefined;
      if (data.originalAmount != null && data.paidAmount != null) {
        savingsAmount = Math.max(0, data.originalAmount - data.paidAmount);
      }
      const payment: Payment = {
        ...data,
        savingsAmount,
        id: uuid(),
        createdAt: new Date().toISOString(),
      };
      dispatch({ type: "ADD_PAYMENT", payload: payment });
      trackMutation();
      try {
        const { error } = await supabase
          .from("payments")
          .insert({
            id: payment.id,
            case_id: payment.caseId,
            amount: payment.amount,
            method: payment.method,
            original_amount: payment.originalAmount ?? null,
            paid_amount: payment.paidAmount ?? null,
            savings_amount: payment.savingsAmount ?? null,
            savings_reason: payment.savingsReason ?? null,
            created_at: payment.createdAt,
          });
        if (error) throw error;

        // Build detailed activity message
        let activityMsg = `Payment of $${data.amount.toFixed(2)} via ${data.method} added`;
        if (payment.originalAmount != null && payment.paidAmount != null) {
          activityMsg += ` — Original: $${payment.originalAmount.toFixed(2)}, Paid: $${payment.paidAmount.toFixed(2)}`;
          if (payment.savingsAmount && payment.savingsAmount > 0) {
            activityMsg += `, Saved: $${payment.savingsAmount.toFixed(2)}`;
            if (payment.savingsReason) activityMsg += ` (${payment.savingsReason})`;
          }
        }
        addLog(data.caseId, "payment", activityMsg, {
          paymentId: payment.id,
          paymentAmount: String(payment.amount),
          paymentMethod: payment.method,
          originalAmount: payment.originalAmount != null ? String(payment.originalAmount) : "",
          paidAmount: payment.paidAmount != null ? String(payment.paidAmount) : "",
          savingsAmount: payment.savingsAmount != null ? String(payment.savingsAmount) : "",
          savingsReason: payment.savingsReason ?? "",
        });
        logActivity({
          action: "case.payment",
          entityType: "case",
          entityId: data.caseId,
          metadata: {
            amount: String(data.amount),
            method: data.method,
            action: "added",
            originalAmount: data.originalAmount != null ? String(data.originalAmount) : undefined,
            paidAmount: data.paidAmount != null ? String(data.paidAmount) : undefined,
            savingsAmount: savingsAmount != null ? String(savingsAmount) : undefined,
            savingsReason: data.savingsReason,
          },
        });
      } catch (e) {
        logErr("insert payment", e);
        dispatch({ type: "DELETE_PAYMENT", payload: payment.id });
        toast.error("Failed to save payment — please try again");
      } finally {
        completeMutation();
      }
      return payment;
    },
    updatePayment: async (payment) => {
      const existing = stateRef.current.payments.find((x) => x.id === payment.id);
      // Re-compute savings on update
      let savingsAmount: number | undefined;
      if (payment.originalAmount != null && payment.paidAmount != null) {
        savingsAmount = Math.max(0, payment.originalAmount - payment.paidAmount);
      }
      const updated: Payment = { ...payment, savingsAmount };
      dispatch({ type: "UPDATE_PAYMENT", payload: updated });
      trackMutation();
      try {
        const { error } = await supabase
          .from("payments")
          .update({
            amount: updated.amount,
            method: updated.method,
            original_amount: updated.originalAmount ?? null,
            paid_amount: updated.paidAmount ?? null,
            savings_amount: updated.savingsAmount ?? null,
            savings_reason: updated.savingsReason ?? null,
          })
          .eq("id", payment.id);
        if (error) throw error;

        // Build detailed activity message
        let activityMsg = `Payment updated to $${updated.amount.toFixed(2)} via ${updated.method}`;
        if (updated.originalAmount != null && updated.paidAmount != null) {
          activityMsg += ` — Original: $${updated.originalAmount.toFixed(2)}, Paid: $${updated.paidAmount.toFixed(2)}`;
          if (updated.savingsAmount && updated.savingsAmount > 0) {
            activityMsg += `, Saved: $${updated.savingsAmount.toFixed(2)}`;
            if (updated.savingsReason) activityMsg += ` (${updated.savingsReason})`;
          }
        }
        addLog(payment.caseId, "payment", activityMsg, { paymentId: payment.id });
        logActivity({ action: "case.payment", entityType: "case", entityId: payment.caseId, metadata: { amount: String(payment.amount), method: payment.method, action: "updated", originalAmount: updated.originalAmount != null ? String(updated.originalAmount) : undefined, paidAmount: updated.paidAmount != null ? String(updated.paidAmount) : undefined, savingsAmount: savingsAmount != null ? String(savingsAmount) : undefined, savingsReason: updated.savingsReason } });
      } catch (e) {
        logErr("update payment", e);
        if (existing) dispatch({ type: "UPDATE_PAYMENT", payload: existing });
        toast.error("Failed to update payment — please try again");
      } finally {
        completeMutation();
      }
    },
    deletePayment: async (id) => {
      const p = stateRef.current.payments.find((x) => x.id === id);
      dispatch({ type: "DELETE_PAYMENT", payload: id });
      trackMutation();
      try {
        const { error } = await supabase
          .from("payments")
          .delete()
          .eq("id", id);
        if (error) throw error;

        if (p) {
          // Remove the original green payment-added activity
          // Only the gray audit/removal entry should remain
          const origLog = stateRef.current.activityLog.find(
            (l) => l.caseId === p.caseId && l.type === "payment" && l.metadata?.paymentId === id
          );
          if (origLog) {
            dispatch({ type: "DELETE_LOG", payload: origLog.id });
            const { error: logErr2 } = await supabase
              .from("activity_logs")
              .delete()
              .eq("id", origLog.id);
            if (logErr2) logErr("delete original payment log", logErr2);
          }

          const actor = getCurrentActor();
          const actorPrefix = actor ? `${actor.snapshot.displayName} ` : '';
          let msg = `${actorPrefix}removed payment of $${p.amount.toFixed(2)} via ${p.method}`;
          if (p.savingsAmount && p.savingsAmount > 0) {
            msg += ` (Saved $${p.savingsAmount.toFixed(2)} — ${p.savingsReason || "no reason given"})`;
          }
          addLog(p.caseId, "system", msg, { paymentId: p.id });
          logActivity({ action: "case.payment", entityType: "case", entityId: p.caseId, metadata: { amount: String(p.amount), method: p.method, action: "deleted", savingsAmount: p.savingsAmount != null ? String(p.savingsAmount) : undefined, savingsReason: p.savingsReason } });
        }
      } catch (e) {
        logErr("delete payment", e);
        if (p) dispatch({ type: "ADD_PAYMENT", payload: p });
        toast.error("Failed to delete payment — please try again");
      } finally {
        completeMutation();
      }
    },

    addNote: (caseId, message, replyToId) => {
      addLog(caseId, "note", message, undefined, replyToId);
      logActivity({ action: "note.added", entityType: "case", entityId: caseId, metadata: { hasReply: String(!!replyToId) } });
    },
    addLog,
    updateLog: (log) => {
      dispatch({ type: "UPDATE_LOG", payload: log });
      const { id, ...patch } = logToRow(log);
      supabase
        .from("activity_logs")
        .update(patch)
        .eq("id", log.id)
        .then(({ error }) => {
          if (error) logErr("update log", error);
        });
      if (log.type === "note")
        logActivity({ action: "note.edited", entityType: "case", entityId: log.caseId, metadata: { logId: log.id } });
    },
    deleteLog: (id) => {
      dispatch({ type: "DELETE_LOG", payload: id });
      supabase
        .from("activity_logs")
        .delete()
        .eq("id", id)
        .then(({ error }) => {
          if (error) logErr("delete log", error);
        });
    },
    togglePinLog: (id) => {
      const log = state.activityLog.find((l) => l.id === id);
      if (!log) return;
      const next = { ...log, pinned: !log.pinned };
      dispatch({ type: "UPDATE_LOG", payload: next });
      supabase
        .from("activity_logs")
        .update({ pinned: !!next.pinned })
        .eq("id", id)
        .then(({ error }) => {
          if (error) logErr("toggle pin", error);
        });
    },

    addServiceStop: (caseId, stop) => {
      const c = state.cases.find((x) => x.id === caseId);
      if (!c) return;
      const serviceStop: ServiceStop = {
        ...stop,
        id: uuid(),
        caseId,
        createdAt: new Date().toISOString(),
      };
      dispatch({
        type: "UPDATE_CASE",
        payload: { ...c, serviceStops: [...c.serviceStops, serviceStop] },
      });
      supabase
        .from("service_stops")
        .insert({
          id: serviceStop.id,
          case_id: caseId,
          shop_name: stop.shopName,
          address: stop.address,
          phone: stop.phone || null,
          note: stop.note || null,
          created_at: serviceStop.createdAt,
        })
        .then(({ error }) => {
          if (error) logErr("insert service stop", error);
        });
      addLog(
        caseId,
        "service_stop",
        `Service stop added: ${stop.shopName} — ${stop.address}`,
        {
          refId: serviceStop.id,
          shopName: stop.shopName,
          address: stop.address,
          ...(stop.phone ? { phone: stop.phone } : {}),
          ...(stop.note ? { note: stop.note } : {}),
        },
      );
      logActivity({ action: "case.service_stop", entityType: "case", entityId: caseId, metadata: { shopName: stop.shopName, address: stop.address, stopId: serviceStop.id } });
    },

    setStatuses: (statuses) => {
      const prev = state.statuses;
      dispatch({ type: "SET_STATUSES", payload: statuses });
      // Diff-based sync: delete removed, upsert current.
      const nextIds = new Set(statuses.map((s) => s.id));
      const removed = prev.filter((s) => !nextIds.has(s.id)).map((s) => s.id);
      (async () => {
        if (removed.length) {
          const { error } = await supabase
            .from("workflow_statuses")
            .delete()
            .in("id", removed);
          if (error) logErr("delete workflow_statuses", error);
        }
        if (statuses.length) {
          const { error } = await supabase
            .from("workflow_statuses")
            .upsert(statuses.map(statusToRow));
          if (error) logErr("upsert workflow_statuses", error);
        }
      })();
    },
    setDropdowns: (dropdowns) => {
      dispatch({ type: "SET_DROPDOWNS", payload: dropdowns });
      const rows = DROPDOWN_KEYS.map((k) => ({
        key: k,
        value: (dropdowns as any)[k] || [],
      }));
      supabase
        .from("app_config")
        .upsert(rows)
        .then(({ error }: any) => {
          if (error) logErr("upsert app_config", error);
        });
    },
    addShift: (agentId, shift) => {
      const newShift: Shift = { ...shift, id: uuid() };
      dispatch({ type: "ADD_SHIFT", payload: { agentId, shift: newShift } });
      supabase
        .from("shifts")
        .insert({
          id: newShift.id,
          agent_id: agentId,
          day: newShift.day,
          start_time: newShift.start,
          end_time: newShift.end,
        })
        .then(({ error }: any) => {
          if (error) logErr("insert shift", error);
        });
    },
    updateShift: (agentId, shift) => {
      dispatch({ type: "UPDATE_SHIFT", payload: { agentId, shift } });
      supabase
        .from("shifts")
        .update({
          day: shift.day,
          start_time: shift.start,
          end_time: shift.end,
        })
        .eq("id", shift.id)
        .then(({ error }: any) => {
          if (error) logErr("update shift", error);
        });
    },
    deleteShift: (agentId, shiftId) => {
      dispatch({ type: "DELETE_SHIFT", payload: { agentId, shiftId } });
      supabase
        .from("shifts")
        .delete()
        .eq("id", shiftId)
        .then(({ error }: any) => {
          if (error) logErr("delete shift", error);
        });
    },
    upsertInspection: async (inspection) => {
      const actor = getCurrentActor();
      const normalizedInsp = { ...inspection, weekStart: normalizeWeekStart(inspection.weekStart) };
      const existingInsp = stateRef.current.inspections.find((i) => i.id === normalizedInsp.id);
      const isNew = !existingInsp;
      const next: WeeklyInspection = {
        ...normalizedInsp,
        updatedAt: new Date().toISOString(),
        createdBy: isNew && actor
          ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl }
          : inspection.createdBy,
      };
      dispatch({ type: "UPSERT_INSPECTION", payload: next });
      trackMutation();
      try {
        const { error }: any = await supabase
          .from("weekly_inspections")
          .upsert(inspectionToRow(next), { onConflict: "id" });
        if (error) throw error;
        logActivity({ action: isNew ? "inspection.uploaded" : "inspection.renewed", entityType: "vehicle", entityId: inspection.vehicleId, metadata: { inspectionId: inspection.id, weekStart: inspection.weekStart, statusId: inspection.statusId } });
      } catch (e) {
        logErr("upsert weekly_inspection", e);
        // Rollback: for updates restore original, for new inspections remove
        if (existingInsp) {
          dispatch({ type: "UPSERT_INSPECTION", payload: existingInsp });
        } else {
          dispatch({ type: "DELETE_INSPECTION", payload: next.id });
        }
      } finally {
        completeMutation();
      }
    },
    deleteInspection: async (id) => {
      const insp = stateRef.current.inspections.find((i) => i.id === id);
      const paths = collectPaths(insp?.attachments);
      dispatch({ type: "DELETE_INSPECTION", payload: id });
      trackMutation();
      try {
        const { error }: any = await supabase
          .from("weekly_inspections")
          .delete()
          .eq("id", id);
        if (error) throw error;
        await cleanupStorage(paths);
        if (insp)
          logActivity({ action: "inspection.deleted", entityType: "vehicle", entityId: insp.vehicleId, metadata: { inspectionId: id, weekStart: insp.weekStart } });
      } catch (e) {
        logErr("delete weekly_inspection", e);
        if (insp) dispatch({ type: "UPSERT_INSPECTION", payload: insp });
      } finally {
        completeMutation();
      }
    },
    setInspectionStatuses: (statuses) => {
      const prev = state.inspectionStatuses;
      dispatch({ type: "SET_INSPECTION_STATUSES", payload: statuses });
      const nextIds = new Set(statuses.map((s) => s.id));
      const removed = prev.filter((s) => !nextIds.has(s.id)).map((s) => s.id);
      (async () => {
        if (removed.length) {
          const { error } = await supabase
            .from("inspection_statuses")
            .delete()
            .in("id", removed);
          if (error) logErr("delete inspection_statuses", error);
        }
        if (statuses.length) {
          const { error } = await supabase
            .from("inspection_statuses")
            .upsert(statuses.map(inspStatusToRow));
          if (error) logErr("upsert inspection_statuses", error);
        }
      })();
    },
    setResolutionMethods: (methods) => {
      const prev = state.resolutionMethods;
      dispatch({ type: "LOAD_STATE", payload: { resolutionMethods: methods } });
      const nextIds = new Set(methods.map((m) => m.id));
      const removed = prev.filter((m) => !nextIds.has(m.id)).map((m) => m.id);
      (async () => {
        if (removed.length) {
          const { error } = await supabase
            .from("resolution_methods")
            .delete()
            .in("id", removed);
          if (error) logErr("delete resolution_methods", error);
        }
        if (methods.length) {
          const { error } = await supabase
            .from("resolution_methods")
            .upsert(methods.map((m) => ({ id: m.id, name: m.name })));
          if (error) logErr("upsert resolution_methods", error);
        }
      })();
    },
    setOperationalOutcomes: (outcomes) => {
      const prev = state.operationalOutcomes;
      dispatch({
        type: "LOAD_STATE",
        payload: { operationalOutcomes: outcomes },
      });
      const nextIds = new Set(outcomes.map((o) => o.id));
      const removed = prev.filter((o) => !nextIds.has(o.id)).map((o) => o.id);
      (async () => {
        if (removed.length) {
          const { error } = await supabase
            .from("operational_outcomes")
            .delete()
            .in("id", removed);
          if (error) logErr("delete operational_outcomes", error);
        }
        if (outcomes.length) {
          const { error } = await supabase
            .from("operational_outcomes")
            .upsert(outcomes.map((o) => ({ id: o.id, name: o.name })));
          if (error) logErr("upsert operational_outcomes", error);
        }
      })();
    },
    setPartyMethodMap: (map) => {
      dispatch({ type: "LOAD_STATE", payload: { partyMethodMap: map } });
      (async () => {
        const { error: delErr } = await supabase
          .from("responsible_party_methods")
          .delete()
          .neq("responsible_party", "__none__");
        if (delErr) logErr("clear rpm", delErr);
        const rows: any[] = [];
        Object.entries(map).forEach(([party, methodIds]) => {
          (methodIds || []).forEach((mid) =>
            rows.push({ responsible_party: party, method_id: mid }),
          );
        });
        if (rows.length) {
          const { error } = await supabase
            .from("responsible_party_methods")
            .insert(rows);
          if (error) logErr("insert rpm", error);
        }
      })();
    },
    addShop: async (data) => {
      const actor = getCurrentActor();
      const shop: Shop = {
        ...data,
        id: uuid(),
        createdAt: new Date().toISOString(),
        createdBy: actor ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl } : undefined,
      };
      dispatch({
        type: "LOAD_STATE",
        payload: { shops: [...stateRef.current.shops, shop] },
      });
      trackMutation();
      try {
        const { error }: any = await supabase
          .from("shops")
          .insert({
            id: shop.id,
            name: shop.name,
            logo_url: shop.logoUrl || null,
            address: shop.address || null,
            state: shop.state || null,
            city: shop.city || null,
            phone: shop.phone || null,
            email: shop.email || null,
            hourly_rate: shop.hourlyRate ?? null,
            discount_notes: shop.discountNotes || null,
            internal_notes: shop.internalNotes || null,
            status: shop.status,
            services: shop.services || [],
            attachments: shop.attachments || [],
                is_pinned: false,
            created_by: shop.createdBy || null,
          });
        if (error) throw error;
        logActivity({ action: "shop.created", entityType: "shop", entityId: shop.id, metadata: { name: shop.name } });
      } catch (e) {
        logErr("insert shop", e);
        dispatch({
          type: "LOAD_STATE",
          payload: { shops: stateRef.current.shops.filter((s) => s.id !== shop.id) },
        });
      } finally {
        completeMutation();
      }
      return shop;
    },
    updateShop: async (shop) => {
      const actor = getCurrentActor();
      const existing = stateRef.current.shops.find((s) => s.id === shop.id);
      const updatedShop = {
        ...shop,
        updatedAt: new Date().toISOString(),
        updatedBy: actor ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl } : undefined,
      };
      dispatch({
        type: "LOAD_STATE",
        payload: {
          shops: stateRef.current.shops.map((s) => (s.id === shop.id ? updatedShop : s)),
        },
      });
      trackMutation();
      try {
        const { error }: any = await supabase
          .from("shops")
          .update({
            name: updatedShop.name,
            logo_url: updatedShop.logoUrl || null,
            address: updatedShop.address || null,
            state: updatedShop.state || null,
            city: updatedShop.city || null,
            phone: updatedShop.phone || null,
            email: updatedShop.email || null,
            hourly_rate: updatedShop.hourlyRate ?? null,
            discount_notes: updatedShop.discountNotes || null,
            internal_notes: updatedShop.internalNotes || null,
            status: updatedShop.status,
            services: updatedShop.services || [],
            attachments: updatedShop.attachments || [],
            updated_by: updatedShop.updatedBy || null,
            updated_at: updatedShop.updatedAt,
                is_pinned: updatedShop.isPinned || false,
          })
          .eq("id", shop.id);
        if (error) throw error;
        logActivity({ action: "shop.updated", entityType: "shop", entityId: shop.id, metadata: { name: shop.name } });
      } catch (e) {
        logErr("update shop", e);
        if (existing) {
          dispatch({
            type: "LOAD_STATE",
            payload: { shops: stateRef.current.shops.map((s) => (s.id === shop.id ? existing : s)) },
          });
        }
      } finally {
        completeMutation();
      }
    },
    deleteShop: async (id: string) => {
      const existing = stateRef.current.shops.find((s) => s.id === id);
      dispatch({
        type: "LOAD_STATE",
        payload: {
          shops: stateRef.current.shops.filter((s) => s.id !== id),
          caseShops: stateRef.current.caseShops.filter((cs) => cs.shopId !== id),
        },
      });
      trackMutation();
      try {
        const actor = getCurrentActor();
        const { error } = await supabase
          .from("shops")
          .update({
            deleted_at: new Date().toISOString(),
            deleted_by: actor
              ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl }
              : null,
          })
          .eq("id", id);
        if (error) throw error;
        logActivity({ action: "shop.deleted", entityType: "shop", entityId: id });
      } catch (e) {
        logErr("delete shop", e);
        if (existing) {
          dispatch({
            type: "LOAD_STATE",
            payload: {
              shops: [...stateRef.current.shops, existing],
            },
          });
        }
      } finally {
        completeMutation();
      }
    },
    restoreEntity: async (table: BinTable, id: string) => {
      const { error } = await supabase
        .from(table)
        .update({ deleted_at: null, deleted_by: null })
        .eq("id", id);
      if (error) {
        logErr("restore from bin", error);
        toast.error("Could not restore item");
        throw error;
      }
      logActivity({ action: `${table}.restored`, entityType: table, entityId: id });
      toast.success("Restored from Bin");
      await fetchAll();
    },
    permanentlyDeleteEntity: async (table: BinTable, id: string) => {
      // Gather storage paths before the row disappears so files are cleaned up too.
      let paths: string[] = [];
      try {
        const { data: row } = await supabase
          .from(table)
          .select(table === "attachments" ? "storage_path" : "attachments")
          .eq("id", id)
          .maybeSingle();
        if (row) {
          if (table === "attachments") {
            if (row.storage_path) paths = [row.storage_path];
          } else {
            paths = collectPaths(row.attachments);
          }
        }
      } catch (e) {
        logErr("collect paths before purge", e);
      }
      const { error } = await supabase.from(table).delete().eq("id", id);
      if (error) {
        logErr("permanent delete", error);
        toast.error("Could not delete permanently");
        throw error;
      }
      if (paths.length) await cleanupStorage(paths);
      logActivity({ action: `${table}.purged`, entityType: table, entityId: id });
      toast.success("Deleted forever");
      await fetchAll();
    },
    toggleShopPin: async (id: string) => {
      const shop = stateRef.current.shops.find((s) => s.id === id);
      if (!shop) return;
      const next = { ...shop, isPinned: !shop.isPinned };
      dispatch({
        type: "LOAD_STATE",
        payload: {
          shops: stateRef.current.shops.map((s) =>
            s.id === id ? next : s
          ),
        },
      });
      trackMutation();
      try {
        const { error }: any = await supabase
          .from("shops")
          .update({ is_pinned: !!next.isPinned })
          .eq("id", id);
        if (error) throw error;
        logActivity({ action: shop.isPinned ? "shop.unpinned" : "shop.pinned", entityType: "shop", entityId: id, metadata: { name: shop.name } });
      } catch (e) {
        logErr("toggle shop pin", e);
        dispatch({
          type: "LOAD_STATE",
          payload: {
            shops: stateRef.current.shops.map((s) =>
              s.id === id ? shop : s
            ),
          },
        });
      } finally {
        completeMutation();
      }
    },
    addCaseShop: async (caseId, shop) => {
      // Repeated clicks / duplicate assignment: no duplicate row or activity.
      if (
        stateRef.current.caseShops.some(
          (x) => x.caseId === caseId && x.shopId === shop.id,
        )
      ) {
        return true;
      }
      const cs: CaseShop = {
        id: uuid(),
        caseId,
        shopId: shop.id,
        shopNameSnapshot: shop.name,
        shopAddressSnapshot: shop.address || "",
        shopPhoneSnapshot: shop.phone || undefined,
        shopEmailSnapshot: shop.email || undefined,
        note: undefined,
        createdAt: new Date().toISOString(),
      };
      dispatch({
        type: "LOAD_STATE",
        payload: { caseShops: [...stateRef.current.caseShops, cs] },
      });
      trackMutation();
      try {
        const { error }: any = await supabase
          .from("case_shops")
          .insert({
            id: cs.id,
            case_id: cs.caseId,
            shop_id: cs.shopId,
            shop_name_snapshot: cs.shopNameSnapshot,
            shop_address_snapshot: cs.shopAddressSnapshot,
            shop_phone_snapshot: cs.shopPhoneSnapshot || null,
            shop_email_snapshot: cs.shopEmailSnapshot || null,
            note: cs.note || null,
          });
        if (error) throw error;
        addLog(
          caseId,
          "service_stop",
          `Shop linked: ${cs.shopNameSnapshot}${cs.shopAddressSnapshot ? ` — ${cs.shopAddressSnapshot}` : ""}`,
          {
            refId: cs.id,
            shopName: cs.shopNameSnapshot,
            address: cs.shopAddressSnapshot,
            ...(cs.shopPhoneSnapshot ? { phone: cs.shopPhoneSnapshot } : {}),
          },
        );
        logActivity({ action: "case.shop_linked", entityType: "case", entityId: caseId, metadata: { caseShopId: cs.id, shopName: cs.shopNameSnapshot, shopId: cs.shopId } });
        return true;
      } catch (e) {
        logErr("insert case_shop", e);
        dispatch({
          type: "LOAD_STATE",
          payload: {
            caseShops: stateRef.current.caseShops.filter((x) => x.id !== cs.id),
          },
        });
        return false;
      } finally {
        completeMutation();
      }
    },
    updateCaseShopNote: (id: string, note: string) => {
      dispatch({
        type: "LOAD_STATE",
        payload: {
          caseShops: state.caseShops.map((cs) =>
            cs.id === id ? { ...cs, note } : cs,
          ),
        },
      });
      supabase
        .from("case_shops")
        .update({ note: note || null })
        .eq("id", id)
        .then(({ error }: any) => {
          if (error) logErr("update case_shop note", error);
        });
    },
    removeCaseShop: (id) => {
      const cs = stateRef.current.caseShops.find((x) => x.id === id);
      dispatch({
        type: "LOAD_STATE",
        payload: { caseShops: stateRef.current.caseShops.filter((c) => c.id !== id) },
      });
      supabase
        .from("case_shops")
        .delete()
        .eq("id", id)
        .then(({ error }: any) => {
          if (error) logErr("delete case_shop", error);
        });
      if (cs) {
        // Remove the original "Shop linked" activity bubble (matched by refId)
        const orig = stateRef.current.activityLog.find(
          (l) => l.caseId === cs.caseId && l.metadata?.refId === cs.id,
        );
        if (orig) {
          dispatch({ type: "DELETE_LOG", payload: orig.id });
          supabase
            .from("activity_logs")
            .delete()
            .eq("id", orig.id)
            .then(({ error }) => {
              if (error) logErr("delete linked-shop log", error);
            });
        }
        addLog(
          cs.caseId,
          "system",
          `Linked shop removed: ${cs.shopNameSnapshot}`,
        );
        logActivity({ action: "case.shop_unlinked", entityType: "case", entityId: cs.caseId, metadata: { caseShopId: cs.id, shopName: cs.shopNameSnapshot } });
      }
    },
    removeServiceStop: async (id: string) => {
      const existingCases = stateRef.current.cases;
      let owningCaseId: string | null = null;
      let stopName = "";
      const nextCases = existingCases.map((c) => {
        const found = (c.serviceStops || []).find((s) => s.id === id);
        if (found) {
          owningCaseId = c.id;
          stopName = found.shopName;
          return {
            ...c,
            serviceStops: c.serviceStops.filter((s) => s.id !== id),
          };
        }
        return c;
      });
      if (!owningCaseId) return;
      const owning = nextCases.find((c) => c.id === owningCaseId)!;
      const existingCase = existingCases.find((c) => c.id === owningCaseId)!;
      dispatch({ type: "UPDATE_CASE", payload: owning });
      trackMutation();
      try {
        const { error } = await supabase
          .from("service_stops")
          .delete()
          .eq("id", id);
        if (error) throw error;
        // Remove the original "Service stop added" activity bubble (matched by refId)
        const orig = stateRef.current.activityLog.find(
          (l) => l.caseId === owningCaseId && l.metadata?.refId === id,
        );
        if (orig) {
          dispatch({ type: "DELETE_LOG", payload: orig.id });
          supabase
            .from("activity_logs")
            .delete()
            .eq("id", orig.id)
            .then(({ error: e }) => {
              if (e) logErr("delete service-stop log", e);
            });
        }
        addLog(owningCaseId, "system", `Service stop deleted: ${stopName}`);
        logActivity({ action: "case.service_stop", entityType: "case", entityId: owningCaseId, metadata: { stopName, action: "deleted" } });
      } catch (e) {
        logErr("delete service stop", e);
        // Rollback: restore the original case with its service stops
        dispatch({ type: "UPDATE_CASE", payload: existingCase });
      } finally {
        completeMutation();
      }
    },
    writeVehicleEvent: async ({ id: eventId, vehicleId, action, field, previousValue, newValue, metadata }) => {
      try {
        const actor = getCurrentActor();
        const event: VehicleEvent = {
          id: eventId || uuid(),
          vehicleId,
          action,
          field,
          previousValue,
          newValue,
          metadata,
          actorId: actor?.id,
          actorSnapshot: actor?.snapshot,
          createdAt: new Date().toISOString(),
        };
        dispatch({ type: "ADD_VEHICLE_EVENT", payload: event });
        const { error } = await supabase
          .from("vehicle_events")
          .insert({
            id: event.id,
            vehicle_id: event.vehicleId,
            action: event.action,
            field: event.field || null,
            previous_value: event.previousValue || null,
            new_value: event.newValue || null,
            metadata: (event.metadata || {}) as any,
            actor_id: event.actorId || null,
            actor_snapshot: event.actorSnapshot as any || null,
            created_at: event.createdAt,
          });
        if (error) logErr("insert vehicle_event", error);
      } catch (e) {
        logErr("writeVehicleEvent threw", e);
      }
    },

    deleteAttachmentEverywhere: async ({ id, url, storagePath }) => {
      const normalize = (u?: string | null) => {
        if (!u) return "";
        try {
          return decodeURIComponent(u.split("?")[0]).trim();
        } catch {
          return u.split("?")[0].trim();
        }
      };

      const normalizedUrl = normalize(url);

      const matches = (a: any) => {
        if (!a) return false;

        const aUrl = normalize(a.url);
        const aStorage = a.storagePath || a.storage_path;

        return (
          (id && a.id === id) ||
          (storagePath && aStorage && aStorage === storagePath) ||
          (normalizedUrl && aUrl && aUrl === normalizedUrl)
        );
      };

      try {
        // Soft-delete DB rows (kept in the Bin until restored or purged)
        const actor = getCurrentActor();
        const softDelete = {
          deleted_at: new Date().toISOString(),
          deleted_by: actor
            ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl }
            : null,
        };
        if (id) {
          const { error } = await supabase
            .from("attachments")
            .update(softDelete)
            .eq("id", id);

          if (error) {
            console.error(
              "[deleteAttachmentEverywhere] DB soft-delete by id failed",
              error,
            );
          }
        } else if (storagePath) {
          const { error } = await supabase
            .from("attachments")
            .update(softDelete)
            .eq("storage_path", storagePath);

          if (error) {
            console.error(
              "[deleteAttachmentEverywhere] DB soft-delete by storage_path failed",
              error,
            );
          }
        } else if (url) {
          const { error } = await supabase
            .from("attachments")
            .update(softDelete)
            .eq("url", url);

          if (error) {
            console.error(
              "[deleteAttachmentEverywhere] DB soft-delete by url failed",
              error,
            );
          }
        }
      } catch (e) {
        console.error(
          "[deleteAttachmentEverywhere] attachment row soft-delete crashed",
          e,
        );
      }

      // Storage object is kept so the file can be restored from the Bin.

      // CASES
      for (const c of stateRef.current.cases) {
        try {
          if ((c.attachments || []).some(matches)) {
            const next = {
              ...c,
              attachments: (c.attachments || []).filter((a) => !matches(a)),
            };

            dispatch({ type: "UPDATE_CASE", payload: next });

            const { error } = await supabase
              .from("cases")
              .update({ attachments: next.attachments })
              .eq("id", c.id);

            if (error) {
              console.error(
                "[deleteAttachmentEverywhere] case cleanup failed",
                c.id,
                error,
              );
            }
          }
        } catch (e) {
          console.error(
            "[deleteAttachmentEverywhere] case loop crash",
            c.id,
            e,
          );
        }
      }

      // COMPANIES
      for (const co of stateRef.current.companies) {
        try {
          if ((co.attachments || []).some(matches)) {
            const next = {
              ...co,
              attachments: (co.attachments || []).filter((a) => !matches(a)),
            };

            dispatch({ type: "UPDATE_COMPANY", payload: next });

            const { error } = await supabase
              .from("companies")
              .update({ attachments: next.attachments })
              .eq("id", co.id);

            if (error) {
              console.error(
                "[deleteAttachmentEverywhere] company cleanup failed",
                co.id,
                error,
              );
            }
          }
        } catch (e) {
          console.error(
            "[deleteAttachmentEverywhere] company loop crash",
            co.id,
            e,
          );
        }
      }

      // VEHICLES
      for (const v of stateRef.current.vehicles) {
        try {
          if ((v.attachments || []).some(matches)) {
            const next = {
              ...v,
              attachments: (v.attachments || []).filter((a) => !matches(a)),
            };

            dispatch({ type: "UPDATE_VEHICLE", payload: next });

            const { error } = await supabase
              .from("vehicles")
              .update({ attachments: next.attachments })
              .eq("id", v.id);

            if (error) {
              console.error(
                "[deleteAttachmentEverywhere] vehicle cleanup failed",
                v.id,
                error,
              );
            }
          }
        } catch (e) {
          console.error(
            "[deleteAttachmentEverywhere] vehicle loop crash",
            v.id,
            e,
          );
        }
      }

      // SHOPS
      for (const shop of stateRef.current.shops) {
        try {
          if ((shop.attachments || []).some(matches)) {
            const next = {
              ...shop,
              attachments: (shop.attachments || []).filter((a) => !matches(a)),
            };

            dispatch({
              type: "LOAD_STATE",
              payload: {
                shops: stateRef.current.shops.map((s) =>
                  s.id === shop.id ? next : s,
                ),
              },
            });

            const { error: shopError } = await supabase
              .from("shops")
              .update({ attachments: next.attachments })
              .eq("id", shop.id);

            if (shopError) {
              console.error(
                "[deleteAttachmentEverywhere] shop cleanup failed",
                shop.id,
                shopError,
              );
            }
          }
        } catch (e) {
          console.error(
            "[deleteAttachmentEverywhere] shop loop crash",
            shop.id,
            e,
          );
        }
      }
    },
  };

  return (
    <FleetContext.Provider value={value}>{children}</FleetContext.Provider>
  );
}

export function useFleet() {
  const ctx = useContext(FleetContext);
  if (!ctx) throw new Error("useFleet must be used within FleetProvider");
  return ctx;
}
