import React, {
  createContext,
  useContext,
  useReducer,
  useEffect,
  useCallback,
  useRef,
} from "react";
import { v4 as uuid } from "uuid";
import { supabase as supabaseTyped } from "@/integrations/supabase/client";
import { deleteFile } from "@/lib/storage";
import { logActivity, getCurrentActor } from "@/lib/activity";
import { toast } from "sonner";

// Cast to `any` to relax generated jsonb typing for nested attachment objects.
// Runtime payload is still JSON-serializable; this only skips compile-time checks.
const supabase = supabaseTyped as any;
import type {
  Company,
  Agent,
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
  resolutionMethods: ResolutionMethod[];
  operationalOutcomes: OperationalOutcome[];
  partyMethodMap: PartyMethodMap;
  shops: Shop[];
  caseShops: CaseShop[];
  vehicleEvents: VehicleEvent[];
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
};

type Action =
  | { type: "LOAD_STATE"; payload: Partial<State> }
  | { type: "SET_COMPANIES"; payload: Company[] }
  | { type: "ADD_COMPANY"; payload: Company }
  | { type: "UPDATE_COMPANY"; payload: Company }
  | { type: "DELETE_COMPANY"; payload: string }
  | { type: "SET_AGENTS"; payload: Agent[] }
  | { type: "ADD_AGENT"; payload: Agent }
  | { type: "DELETE_AGENT"; payload: string }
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
  | { type: "ADD_VEHICLE_EVENT"; payload: VehicleEvent };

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
    case "SET_AGENTS":
      return { ...state, agents: action.payload };
    case "ADD_AGENT":
      return { ...state, agents: [...state.agents, action.payload] };
    case "DELETE_AGENT":
      return {
        ...state,
        agents: state.agents.filter((a) => a.id !== action.payload),
      };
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
const inspectionFromRow = (r: any): WeeklyInspection => ({
  id: r.id,
  vehicleId: r.vehicle_id,
  weekStart: r.week_start,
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
  addCompany: (data: Omit<Company, "id" | "createdAt">) => Company;
  updateCompany: (company: Company) => void;
  deleteCompany: (id: string) => void;
  addAgent: (name: string) => Agent;
  deleteAgent: (id: string) => void;
  addVehicle: (data: Omit<Vehicle, "id">) => Vehicle;
  updateVehicle: (vehicle: Vehicle) => void;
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
  ) => Case;
  updateCase: (c: Case) => void;
  patchCase: (id: string, updater: (c: Case) => Case) => void;
  deleteCase: (id: string) => void;
  updateCaseStatus: (caseId: string, statusId: string) => void;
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
  addPayment: (data: Omit<Payment, "id" | "createdAt">) => Payment;
  updatePayment: (payment: Payment) => void;
  deletePayment: (id: string) => void;
  addNote: (caseId: string, message: string, replyToId?: string) => void;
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
  addShop: (data: Omit<Shop, "id" | "createdAt">) => Shop;
  updateShop: (shop: Shop) => void;
  deleteShop: (id: string) => Promise<void>;
  addCaseShop: (caseId: string, shop: Shop) => void;
  updateCaseShopNote: (id: string, note: string) => void;
  removeCaseShop: (id: string) => void;
  removeServiceStop: (id: string) => Promise<void>;
  writeVehicleEvent: (event: {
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
  // eslint-disable-next-line no-console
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
  const { count } = await supabase
    .from("companies")
    .select("*", { count: "exact", head: true });
  if ((count ?? 0) > 0) {
    localStorage.setItem(MIGRATION_FLAG, "1");
    return;
  }

  const companies: Company[] = parsed.companies || [];
  const agents: Agent[] = parsed.agents || [];
  const vehicles: Vehicle[] = parsed.vehicles || [];
  const cases: Case[] = parsed.cases || [];
  const payments: Payment[] = parsed.payments || [];
  const logs: ActivityLogEntry[] = parsed.activityLog || [];

  if (companies.length)
    await supabase.from("companies").insert(companies.map(companyToRow));
  if (agents.length)
    await supabase
      .from("agents")
      .insert(agents.map((a) => ({ id: a.id, name: a.name })));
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
    supabase
      .from("workflow_statuses")
      .select("*", { count: "exact", head: true }),
    supabase
      .from("inspection_statuses")
      .select("*", { count: "exact", head: true }),
    supabase.from("shifts").select("*", { count: "exact", head: true }),
    supabase
      .from("weekly_inspections")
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

  const fetchAll = useCallback(async () => {      const [
      comps,
      ags,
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
      supabase
        .from("companies")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("agents")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("vehicles")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("cases")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("service_stops")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("payments")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("activity_logs")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("workflow_statuses")
        .select("*")
        .order("order", { ascending: true }),
      supabase
        .from("inspection_statuses")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("shifts")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("weekly_inspections")
        .select("*")
        .order("week_start", { ascending: true }),
      supabase.from("app_config").select("*"),
      supabase
        .from("resolution_methods")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("operational_outcomes")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase.from("responsible_party_methods").select("*"),
      supabase
        .from("shops")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("case_shops")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("vehicle_events")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200),
    ]);
    if (shopsRes.error) logErr("load shops", shopsRes.error);
    if (csRes.error) logErr("load case_shops", csRes.error);
    if (veRes.error) logErr("load vehicle_events", veRes.error);

    if (comps.error) logErr("load companies", comps.error);
    if (ags.error) logErr("load agents", ags.error);
    if (vehs.error) logErr("load vehicles", vehs.error);
    if (cs.error) logErr("load cases", cs.error);
    if (sts.error) logErr("load service_stops", sts.error);
    if (pays.error) logErr("load payments", pays.error);
    if (logs.error) logErr("load activity_logs", logs.error);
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

    dispatch({
      type: "SET_COMPANIES",
      payload: (comps.data || []).map(companyFromRow),
    });
    dispatch({
      type: "SET_AGENTS",
      payload: (ags.data || []).map((r: any) => ({ id: r.id, name: r.name })),
    });
    dispatch({
      type: "SET_VEHICLES",
      payload: (vehs.data || []).map(vehicleFromRow),
    });
    dispatch({
      type: "SET_CASES",
      payload: (cs.data || []).map((r: any) =>
        caseFromRow(r, stopsByCase[r.id] || []),
      ),
    });
    dispatch({
      type: "SET_PAYMENTS",
      payload: (pays.data || []).map(paymentFromRow),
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
        shops:            (shopsRes.data || []).length > 0
            ? (shopsRes.data || []).map((r: any) => ({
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
                createdAt: r.created_at,
                updatedAt: r.updated_at,
                createdBy: r.created_by || undefined,
                updatedBy: r.updated_by || undefined,
              }))
            : state.shops,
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
        if (!cancelled) await fetchAll();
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

  /* Refetch on focus/visibility for cross-device sync. */
  useEffect(() => {
    const onFocus = () => {
      fetchAll();
    };
    const onVis = () => {
      if (document.visibilityState === "visible") fetchAll();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [fetchAll]);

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

  const value: FleetContextValue = {
    state,
    loading,

    shops: state.shops,
    dropdowns: state.dropdowns,

    refetch: fetchAll,

    addCompany: (data) => {
      const company: Company = {
        ...data,
        id: uuid(),
        createdAt: new Date().toISOString(),
      };
      dispatch({ type: "ADD_COMPANY", payload: company });
      supabase
        .from("companies")
        .insert(companyToRow(company))
        .then(({ error }) => {
          if (error) logErr("insert company", error);
        });
      logActivity({ action: "company.created", entityType: "company", entityId: company.id, metadata: { name: company.name } });
      return company;
    },
    updateCompany: (company) => {
      dispatch({ type: "UPDATE_COMPANY", payload: company });
      const { id, ...patch } = companyToRow(company);
      supabase
        .from("companies")
        .update(patch)
        .eq("id", company.id)
        .then(({ error }) => {
          if (error) logErr("update company", error);
        });
      logActivity({ action: "company.updated", entityType: "company", entityId: company.id, metadata: { name: company.name } });
    },
    deleteCompany: (id) => {
      const company = state.companies.find((c) => c.id === id);
      const childVehicles = state.vehicles.filter((v) => v.companyId === id);
      const childCases = state.cases.filter((c) => c.companyId === id);
      const paths = collectPaths(
        company?.attachments,
        ...childVehicles.map((v) => v.attachments),
        ...childCases.map((c) => c.attachments),
      );
      dispatch({ type: "DELETE_COMPANY", payload: id });
      supabase
        .from("companies")
        .delete()
        .eq("id", id)
        .then(({ error }) => {
          if (error) logErr("delete company", error);
        });
      cleanupStorage(paths);
      logActivity({ action: "company.deleted", entityType: "company", entityId: id, metadata: { name: company?.name } });
    },

    addAgent: (name) => {
      const agent: Agent = { id: uuid(), name };
      dispatch({ type: "ADD_AGENT", payload: agent });
      supabase
        .from("agents")
        .insert({ id: agent.id, name })
        .then(({ error }) => {
          if (error) logErr("insert agent", error);
        });
      return agent;
    },
    deleteAgent: (id) => {
      dispatch({ type: "DELETE_AGENT", payload: id });
      supabase
        .from("agents")
        .delete()
        .eq("id", id)
        .then(({ error }) => {
          if (error) logErr("delete agent", error);
        });
    },

    addVehicle: (data) => {
      const actor = getCurrentActor();
      const now = new Date().toISOString();
      const vehicle: Vehicle = {
        ...data,
        id: uuid(),
        createdAt: now,
        createdBy: actor ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl } : undefined,
      };
      dispatch({ type: "ADD_VEHICLE", payload: vehicle });
      supabase
        .from("vehicles")
        .insert(vehicleToRow(vehicle))
        .then(({ error }) => {
          if (error) logErr("insert vehicle", error);
        });
      logActivity({ action: "vehicle.created", entityType: "vehicle", entityId: vehicle.id, metadata: { unit: vehicle.unitNumber, type: vehicle.type } });
      return vehicle;
    },
    updateVehicle: (vehicle) => {
      const existing = state.vehicles.find((v) => v.id === vehicle.id);
      const actor = getCurrentActor();
      let enriched = { ...vehicle };

      // Capture actor when mileage fields change + write vehicle events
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
          // Write vehicle event for mileage change — use helper ref
          const writeEvent = value.writeVehicleEvent;
          writeEvent({
            vehicleId: vehicle.id,
            action: vehicle.currentMileageDate !== existing.currentMileageDate && vehicle.currentMileage === existing.currentMileage
              ? "mileage.date_updated"
              : "mileage.updated",
            field: "currentMileage",
            previousValue: existing.currentMileage != null ? String(existing.currentMileage) : undefined,
            newValue: vehicle.currentMileage != null ? String(vehicle.currentMileage) : undefined,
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
          // Write vehicle event for oil change
          const writeEvent = value.writeVehicleEvent;
          writeEvent({
            vehicleId: vehicle.id,
            action: "maintenance.oil_change_logged",
            field: "lastOilChange",
            previousValue: existing.lastOilChangeMileage != null
              ? `${existing.lastOilChangeMileage} mi${existing.lastOilChangeDate ? ` (${existing.lastOilChangeDate})` : ""}`
              : undefined,
            newValue: vehicle.lastOilChangeMileage != null
              ? `${vehicle.lastOilChangeMileage} mi${vehicle.lastOilChangeDate ? ` (${vehicle.lastOilChangeDate})` : ""}`
              : undefined,
            metadata: {
              unit: vehicle.unitNumber,
              mileage: vehicle.lastOilChangeMileage != null ? String(vehicle.lastOilChangeMileage) : "",
              date: vehicle.lastOilChangeDate || "",
            },
          });
        }

        // Track maintenance enable/disable
        if (vehicle.maintenanceEnabled !== existing.maintenanceEnabled) {
          const writeEvent = value.writeVehicleEvent;
          writeEvent({
            vehicleId: vehicle.id,
            action: vehicle.maintenanceEnabled ? "maintenance.enabled" : "maintenance.disabled",
            metadata: {
              unit: vehicle.unitNumber,
            },
          });
        }

        // Track oilType change
        if (vehicle.oilType !== existing.oilType) {
          const writeEvent = value.writeVehicleEvent;
          writeEvent({
            vehicleId: vehicle.id,
            action: "maintenance.oil_type_updated",
            field: "oilType",
            previousValue: existing.oilType || undefined,
            newValue: vehicle.oilType || undefined,
            metadata: { unit: vehicle.unitNumber },
          });
        }

        // Track oilChangeInterval change
        if (vehicle.oilChangeInterval !== existing.oilChangeInterval) {
          const writeEvent = value.writeVehicleEvent;
          writeEvent({
            vehicleId: vehicle.id,
            action: "maintenance.interval_updated",
            field: "oilChangeInterval",
            previousValue: existing.oilChangeInterval != null ? String(existing.oilChangeInterval) : undefined,
            newValue: vehicle.oilChangeInterval != null ? String(vehicle.oilChangeInterval) : undefined,
            metadata: { unit: vehicle.unitNumber },
          });
        }
      }

      dispatch({ type: "UPDATE_VEHICLE", payload: enriched });
      const { id, ...patch } = vehicleToRow(enriched);
      supabase
        .from("vehicles")
        .update(patch)
        .eq("id", vehicle.id)
        .then(({ error }) => {
          if (error) {
            logErr("update vehicle", error);
            toast.error("Failed to save vehicle changes — please try again");
          }
        });
      logActivity({ action: "vehicle.updated", entityType: "vehicle", entityId: vehicle.id, metadata: { unit: vehicle.unitNumber } });
    },
    deleteVehicle: (id) => {
      const vehicle = state.vehicles.find((v) => v.id === id);
      const childCases = state.cases.filter((c) => c.vehicleId === id);
      const paths = collectPaths(
        vehicle?.attachments,
        ...childCases.map((c) => c.attachments),
      );
      dispatch({ type: "DELETE_VEHICLE", payload: id });
      supabase
        .from("vehicles")
        .delete()
        .eq("id", id)
        .then(({ error }) => {
          if (error) logErr("delete vehicle", error);
        });
      cleanupStorage(paths);
      logActivity({ action: "vehicle.deleted", entityType: "vehicle", entityId: id, metadata: { unit: vehicle?.unitNumber } });
    },

    addCase: (data) => {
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
      supabase
        .from("cases")
        .insert(caseToRow(c))
        .then(({ error }) => {
          if (error) logErr("insert case", error);
        });
      addLog(c.id, "created", `Case ${c.caseNumber} created`);
      logActivity({ action: "case.created", entityType: "case", entityId: c.id, metadata: { caseNumber: c.caseNumber } });
      return c;
    },
    updateCase: (c) => {
      dispatch({ type: "UPDATE_CASE", payload: c });
      const { id, ...patch } = caseToRow(c);
      supabase
        .from("cases")
        .update(patch)
        .eq("id", c.id)
        .then(({ error }) => {
          if (error) logErr("update case", error);
        });
      logActivity({ action: "case.updated", entityType: "case", entityId: c.id, metadata: { caseNumber: c.caseNumber } });
    },
    patchCase: (id, updater) => {
      const current = state.cases.find((c) => c.id === id);
      if (!current) return;
      const next = updater(current);
      dispatch({ type: "UPDATE_CASE", payload: next });
      const { id: _omit, ...patch } = caseToRow(next);
      supabase
        .from("cases")
        .update(patch)
        .eq("id", id)
        .then(({ error }) => {
          if (error) logErr("patch case", error);
        });
      logActivity({ action: "case.updated", entityType: "case", entityId: id, metadata: { caseNumber: current.caseNumber } });
    },
    deleteCase: (id) => {
      const c = state.cases.find((x) => x.id === id);
      const paths = collectPaths(c?.attachments);
      dispatch({ type: "DELETE_CASE", payload: id });
      supabase
        .from("cases")
        .delete()
        .eq("id", id)
        .then(({ error }) => {
          if (error) logErr("delete case", error);
        });
      cleanupStorage(paths);
      logActivity({ action: "case.deleted", entityType: "case", entityId: id, metadata: { caseNumber: c?.caseNumber } });
    },
    updateCaseStatus: (caseId, statusId) => {
      const c = state.cases.find((x) => x.id === caseId);
      const newStatus = state.statuses.find((s) => s.id === statusId);
      if (!c || !newStatus) return;
      const oldStatus = state.statuses.find((s) => s.id === c.statusId);
      const updated: Case = {
        ...c,
        statusId,
        doneDate: newStatus.isFinal ? new Date().toISOString() : undefined,
      };
      dispatch({ type: "UPDATE_CASE", payload: updated });
      supabase
        .from("cases")
        .update({ status_id: statusId, done_date: updated.doneDate || null })
        .eq("id", caseId)
        .then(({ error }) => {
          if (error) logErr("update case status", error);
        });
      addLog(
        caseId,
        "status_change",
        `Status changed from "${oldStatus?.name || "Unknown"}" to "${newStatus.name}"`,
      );
      logActivity({ action: "case.status_changed", entityType: "case", entityId: caseId, metadata: { from: oldStatus?.name || "Unknown", to: newStatus.name } });
    },

    addAttachment: (caseId, att) => {
      const c = state.cases.find((x) => x.id === caseId);
      if (!c) return;
      const attachment: Attachment = {
        ...att,
        id: uuid(),
        createdAt: new Date().toISOString(),
      };
      const next = { ...c, attachments: [...c.attachments, attachment] };
      dispatch({ type: "UPDATE_CASE", payload: next });
      supabase
        .from("cases")
        .update({ attachments: next.attachments })
        .eq("id", caseId)
        .then(({ error }) => {
          if (error) logErr("add attachment", error);
        });
      addLog(
        caseId,
        "attachment",
        `Attachment "${att.name}" added`,
        undefined,
        undefined,
        attachment.id,
      );
      logActivity({ action: "file.uploaded", entityType: "case", entityId: caseId, metadata: { fileName: att.name, attachmentId: attachment.id } });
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

    addPayment: (data) => {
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
      supabase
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
        })
        .then(({ error }) => {
          if (error) {
            logErr("insert payment", error);
            toast.error("Failed to save payment — please try again");
          }
        });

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
        paymentAmount: payment.amount,
        paymentMethod: payment.method,
        originalAmount: payment.originalAmount,
        paidAmount: payment.paidAmount,
        savingsAmount: payment.savingsAmount,
        savingsReason: payment.savingsReason,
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
      return payment;
    },
    updatePayment: (payment) => {
      // Re-compute savings on update
      let savingsAmount: number | undefined;
      if (payment.originalAmount != null && payment.paidAmount != null) {
        savingsAmount = Math.max(0, payment.originalAmount - payment.paidAmount);
      }
      const updated: Payment = { ...payment, savingsAmount };
      dispatch({ type: "UPDATE_PAYMENT", payload: updated });
      supabase
        .from("payments")
        .update({
          amount: updated.amount,
          method: updated.method,
          original_amount: updated.originalAmount ?? null,
          paid_amount: updated.paidAmount ?? null,
          savings_amount: updated.savingsAmount ?? null,
          savings_reason: updated.savingsReason ?? null,
        })
        .eq("id", payment.id)
        .then(({ error }) => {
          if (error) {
            logErr("update payment", error);
            toast.error("Failed to update payment — please try again");
          }
        });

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
    },
    deletePayment: (id) => {
      const p = state.payments.find((x) => x.id === id);
      dispatch({ type: "DELETE_PAYMENT", payload: id });
      supabase
        .from("payments")
        .delete()
        .eq("id", id)
        .then(({ error }) => {
          if (error) {
            logErr("delete payment", error);
            toast.error("Failed to delete payment — please try again");
          }
        });
      if (p) {
        // CRITICAL: Remove the original green payment-added activity
        // Only the gray audit/removal entry should remain
        const origLog = state.activityLog.find(
          (l) => l.type === "payment" && l.metadata?.paymentId === id
        );
        if (origLog) {
          dispatch({ type: "DELETE_LOG", payload: origLog.id });
          supabase
            .from("activity_logs")
            .delete()
            .eq("id", origLog.id)
            .then(({ error }) => {
              if (error) {
                logErr("delete original payment log", error);
              }
            });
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
    },
    updatePayment: (payment) => {
      // Re-compute savings on update
      let savingsAmount: number | undefined;
      if (payment.originalAmount != null && payment.paidAmount != null) {
        savingsAmount = Math.max(0, payment.originalAmount - payment.paidAmount);
      }
      const updated: Payment = { ...payment, savingsAmount };
      dispatch({ type: "UPDATE_PAYMENT", payload: updated });
      supabase
        .from("payments")
        .update({
          amount: updated.amount,
          method: updated.method,
          original_amount: updated.originalAmount ?? null,
          paid_amount: updated.paidAmount ?? null,
          savings_amount: updated.savingsAmount ?? null,
          savings_reason: updated.savingsReason ?? null,
        })
        .eq("id", payment.id)
        .then(({ error }) => {
          if (error) logErr("update payment", error);
        });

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
    },
    deletePayment: (id) => {
      const p = state.payments.find((x) => x.id === id);
      dispatch({ type: "DELETE_PAYMENT", payload: id });
      supabase
        .from("payments")
        .delete()
        .eq("id", id)
        .then(({ error }) => {
          if (error) logErr("delete payment", error);
        });
      if (p) {
        // CRITICAL: Remove the original green payment-added activity
        // Only the gray audit/removal entry should remain
        const origLog = state.activityLog.find(
          (l) => l.type === "payment" && l.metadata?.paymentId === id
        );
        if (origLog) {
          dispatch({ type: "DELETE_LOG", payload: origLog.id });
          supabase
            .from("activity_logs")
            .delete()
            .eq("id", origLog.id)
            .then(({ error }) => {
              if (error) logErr("delete original payment log", error);
            });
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
    },

    addNote: (caseId, message, replyToId) => {
      addLog(caseId, "note", message, undefined, replyToId);
      logActivity({ action: "note.added", entityType: "case", entityId: caseId, metadata: { hasReply: String(!!replyToId) } });
    },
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
    upsertInspection: (inspection) => {
      const actor = getCurrentActor();
      const isNew = !state.inspections.find((i) => i.id === inspection.id);
      const next: WeeklyInspection = {
        ...inspection,
        updatedAt: new Date().toISOString(),
        createdBy: isNew && actor
          ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl }
          : inspection.createdBy,
      };
      dispatch({ type: "UPSERT_INSPECTION", payload: next });
      supabase
        .from("weekly_inspections")
        .upsert(inspectionToRow(next), { onConflict: "id" })
        .then(({ error }: any) => {
          if (error) logErr("upsert weekly_inspection", error);
        });
      logActivity({ action: isNew ? "inspection.uploaded" : "inspection.renewed", entityType: "vehicle", entityId: inspection.vehicleId, metadata: { inspectionId: inspection.id, weekStart: inspection.weekStart, statusId: inspection.statusId } });
    },
    deleteInspection: (id) => {
      const insp = state.inspections.find((i) => i.id === id);
      const paths = collectPaths(insp?.attachments);
      dispatch({ type: "DELETE_INSPECTION", payload: id });
      supabase
        .from("weekly_inspections")
        .delete()
        .eq("id", id)
        .then(({ error }: any) => {
          if (error) logErr("delete weekly_inspection", error);
        });
      cleanupStorage(paths);
      if (insp)
        logActivity({ action: "inspection.deleted", entityType: "vehicle", entityId: insp.vehicleId, metadata: { inspectionId: id, weekStart: insp.weekStart } });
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
    addShop: (data) => {
      const actor = getCurrentActor();
      const shop: Shop = {
        ...data,
        id: uuid(),
        createdAt: new Date().toISOString(),
        createdBy: actor ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl } : undefined,
      };
      dispatch({
        type: "LOAD_STATE",
        payload: { shops: [...state.shops, shop] },
      });
      supabase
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
          created_by: shop.createdBy || null,
        })
        .then(({ error }: any) => {
          if (error) logErr("insert shop", error);
        });
      logActivity({ action: "shop.created", entityType: "shop", entityId: shop.id, metadata: { name: shop.name } });
      return shop;
    },
    updateShop: (shop) => {
      const actor = getCurrentActor();
      const updatedShop = {
        ...shop,
        updatedAt: new Date().toISOString(),
        updatedBy: actor ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl } : undefined,
      };
      dispatch({
        type: "LOAD_STATE",
        payload: {
          shops: state.shops.map((s) => (s.id === shop.id ? updatedShop : s)),
        },
      });
      supabase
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
        })
        .eq("id", shop.id)
        .then(({ error }: any) => {
          if (error) logErr("update shop", error);
        });
      logActivity({ action: "shop.updated", entityType: "shop", entityId: shop.id, metadata: { name: shop.name } });
    },
    deleteShop: async (id: string) => {
      const { error } = await supabase.from("shops").delete().eq("id", id);

      if (error) {
        logErr("delete shop", error);
        return;
      }

      dispatch({
        type: "LOAD_STATE",
        payload: {
          shops: state.shops.filter((s) => s.id !== id),
          caseShops: state.caseShops.filter((cs) => cs.shopId !== id),
        },
      });
      logActivity({ action: "shop.deleted", entityType: "shop", entityId: id });
    },
    addCaseShop: (caseId, shop) => {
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
        payload: { caseShops: [...state.caseShops, cs] },
      });
      supabase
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
        })
        .then(({ error }: any) => {
          if (error) logErr("insert case_shop", error);
        });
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
      const cs = state.caseShops.find((x) => x.id === id);
      dispatch({
        type: "LOAD_STATE",
        payload: { caseShops: state.caseShops.filter((c) => c.id !== id) },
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
        const orig = state.activityLog.find(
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
      let owningCaseId: string | null = null;
      let stopName = "";
      const nextCases = state.cases.map((c) => {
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
      dispatch({ type: "UPDATE_CASE", payload: owning });
      const { error } = await supabase
        .from("service_stops")
        .delete()
        .eq("id", id);
      if (error) logErr("delete service stop", error);
      // Remove the original "Service stop added" activity bubble (matched by refId)
      const orig = state.activityLog.find(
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
    },
    writeVehicleEvent: ({ vehicleId, action, field, previousValue, newValue, metadata }) => {
      const actor = getCurrentActor();
      const event: VehicleEvent = {
        id: uuid(),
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
          actor_snapshot: event.actorSnapshot as any || null,
          created_at: event.createdAt,
        })
        .then(({ error }: any) => {
          if (error) logErr("insert vehicle_event", error);
        });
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
        // Delete DB rows
        if (id) {
          const { error } = await supabase
            .from("attachments")
            .delete()
            .eq("id", id);

          if (error) {
            console.error(
              "[deleteAttachmentEverywhere] DB delete by id failed",
              error,
            );
          }
        } else if (storagePath) {
          const { error } = await supabase
            .from("attachments")
            .delete()
            .eq("storage_path", storagePath);

          if (error) {
            console.error(
              "[deleteAttachmentEverywhere] DB delete by storage_path failed",
              error,
            );
          }
        } else if (url) {
          const { error } = await supabase
            .from("attachments")
            .delete()
            .eq("url", url);

          if (error) {
            console.error(
              "[deleteAttachmentEverywhere] DB delete by url failed",
              error,
            );
          }
        }
      } catch (e) {
        console.error(
          "[deleteAttachmentEverywhere] attachment row delete crashed",
          e,
        );
      }

      // Delete storage object
      if (storagePath) {
        try {
          await deleteFile(storagePath);
        } catch (e) {
          console.error(
            "[deleteAttachmentEverywhere] storage delete failed",
            e,
          );
        }
      }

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
