export interface CompanyAttachment {
  id: string;
  name: string;
  url: string;
  storagePath?: string; // when uploaded to Supabase Storage
  type: 'image' | 'video' | 'file';
  mimeType?: string;
  description?: string;
  createdAt: string;
  status?: 'uploading' | 'done' | 'error';
}

export type ContactRole = 'owner' | 'manager' | 'employee';

export interface Contact {
  id: string;
  role: ContactRole;
  name: string;
  phone?: string;
  email?: string;
  title?: string;
}

export interface Company {
  id: string;
  name: string;
  state: string;
  address?: string;
  description?: string;
  mc?: string;
  dot?: string;
  notes?: string;
  supportedPaymentMethods: string[];
  attachments?: CompanyAttachment[];
  logoUrl?: string;
  logoStoragePath?: string;
  contacts?: Contact[];
  createdAt: string;
}

export type WeekDay = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface Shift {
  id: string;
  day: WeekDay;
  start: string; // "08:00"
  end: string;   // "17:00"
}

export interface AgentSchedule {
  agentId: string;
  shifts: Shift[];
}

export interface InspectionStatus {
  id: string;
  name: string;
  color: string;
  isFinal?: boolean;
}

export interface InspectionAttachment {
  id: string;
  name: string;
  url: string;
  storagePath?: string;
  type: 'image' | 'video' | 'file';
  mimeType?: string;
  createdAt: string;
}

export interface WeeklyInspection {
  id: string;
  vehicleId: string;
  weekStart: string; // ISO Monday date
  statusId: string;
  notes?: string;
  attachments: InspectionAttachment[];
  completedAt?: string;
  updatedAt: string;
  /** Actor attribution for who created/performed this inspection */
  createdBy?: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
  };
}

export const DEFAULT_INSPECTION_STATUSES: InspectionStatus[] = [
  { id: 'insp-pending', name: 'Pending', color: '#94a3b8', isFinal: false },
  { id: 'insp-done', name: 'Done', color: '#22c55e', isFinal: true },
  { id: 'insp-missed', name: 'Missed', color: '#ef4444', isFinal: true },
  { id: 'insp-review', name: 'Needs Review', color: '#f59e0b', isFinal: false },
];

export type OwnershipType = 'Company Owned' | 'Lease' | 'Owner Operator' | 'External Owner';

export interface VehicleAttachment {
  id: string;
  name: string;
  url: string;
  storagePath?: string;
  type: 'image' | 'video' | 'file';
  mimeType?: string;
  description?: string;
  createdAt: string;
  status?: 'uploading' | 'done' | 'error';
  /** Optional category to group within the vehicle Files area. */
  category?: 'compliance' | 'maintenance' | 'general';
  /** Actor attribution: who uploaded this file. */
  uploadedBy?: {
    displayName: string;
    avatarUrl: string | null;
    email: string;
  };
}

export type ComplianceDocKind = 'dot' | 'registration' | 'insurance';

export interface ComplianceInspection {
  id: string;
  /** Which compliance document this record covers. Missing = 'dot' (legacy rows). */
  kind?: ComplianceDocKind;
  performedDate: string;   // ISO
  expirationDate: string;  // ISO (defaults to performedDate + 1 year)
  notes?: string;
  /** IDs into vehicle.attachments — keeps compliance files in one shared store. */
  attachmentIds: string[];
  archived?: boolean;
  createdAt: string;
  /** Actor attribution for who performed/renewed this inspection */
  createdBy?: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
  };
}

export interface Vehicle {
  id: string;
  type: 'Truck' | 'Trailer' | 'Truck&Trailer';
  unitNumber: string;
  companyId: string;
  vin?: string;
  model?: string;
  year?: number;
  assignedDriver?: string;
  ownershipType?: OwnershipType;
  leaseProvider?: string;       // when ownershipType === 'Lease'
  domicileAddress?: string;     // when ownershipType === 'Lease'
  ownerName?: string;           // when ownershipType === 'External Owner'
  stateRegistered?: string;
  linkedTruckId?: string;
  status?: string;              // dynamic vehicle status
  notes?: string;               // free multiline notes
  attachments?: VehicleAttachment[];
  // Maintenance tracking (oil change)
  maintenanceEnabled?: boolean;
  oilType?: string;
  currentMileage?: number;
  oilChangeInterval?: number;       // miles between changes
  lastOilChangeMileage?: number;
  currentMileageDate?: string;      // ISO date when currentMileage was recorded
  lastOilChangeDate?: string;       // ISO date of last oil change
  /** DOT / annual compliance inspection history (one active, rest archived). */
  complianceInspections?: ComplianceInspection[];
  /** Actor attribution for creation */
  createdBy?: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
  };
  /** Timestamp when the vehicle was created */
  createdAt?: string;
  /** Actor attribution for the last mileage update */
  currentMileageUpdatedBy?: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
  };
  /** Actor attribution for the last oil change */
  lastOilChangePerformedBy?: {
    id: string;
    displayName: string;    avatarUrl: string | null;
  };
}

export interface WorkflowStatus {
  id: string;
  name: string;
  color: string;
  order: number;
  isFinal: boolean;
}

export interface Attachment {
  id: string;
  name: string;
  url: string;
  type: 'image' | 'video' | 'file';
  mimeType?: string;
  storagePath?: string;
  createdAt: string;
  status?: 'uploading' | 'done' | 'error';
}

export interface Payment {
  id: string;
  caseId: string;
  amount: number;
  method: string;
  /** Original repair cost before savings — required when payment exists. */
  originalAmount?: number;
  /** Final paid amount (what was actually paid). Defaults to amount for backward compat. */
  paidAmount?: number;
  /** Auto-calculated: originalAmount - paidAmount. Stored for queryability. */
  savingsAmount?: number;
  /** Required if savings > 0. e.g. "negotiated labor discount" */
  savingsReason?: string;
  createdAt: string;
}

export interface ServiceStop {
  id: string;
  caseId: string;
  shopName: string;
  address: string;
  phone?: string;
  note?: string;
  createdAt: string;
}

export interface ActivityLogEntry {
  id: string;
  tempId?: string;
  caseId: string;
  type: 'status_change' | 'note' | 'payment' | 'attachment' | 'created' | 'updated' | 'service_stop' | 'system';
  message: string;
  createdAt: string;
  metadata?: Record<string, string>;
  replyToId?: string;
  attachmentId?: string;
  /** Multi-file upload: many attachments share one bubble. */
  attachmentIds?: string[];
  pinned?: boolean;
  caption?: string;
  editedAt?: string;
  status?: 'uploading' | 'done' | 'error';
  /** Actor attribution for historically-accurate display. */
  actorId?: string;
  actorSnapshot?: {
    displayName: string;
    avatarUrl: string | null;
    email: string;
  };
}

export interface Case {
  id: string;
  caseNumber: string;
  companyId: string;
  vehicleId: string;
  driverName: string;
  category: string;
  issueDescription: string;
  statusId: string;
  agentId?: string;
  address?: string;
  responsibleParty?: string;
  resolutionMethodId?: string;
  operationalOutcomeId?: string;
  attachments: Attachment[];
  serviceStops: ServiceStop[];
  openDate: string;
  doneDate?: string;
  createdAt: string;
}

export interface ResolutionMethod {
  id: string;
  name: string;
}

export interface OperationalOutcome {
  id: string;
  name: string;
}

/** Mapping: responsible party name → list of allowed resolution method ids. */
export type PartyMethodMap = Record<string, string[]>;

export const DEFAULT_RESOLUTION_METHODS: ResolutionMethod[] = [
  { id: 'efs', name: 'EFS' },
  { id: 'fleetone', name: 'FleetOne' },
  { id: 'credit-card', name: 'Credit Card' },
  { id: 'ta-national', name: 'TA National Account' },
  { id: 'loves-account', name: 'Loves Account' },
  { id: 'insurance-claim', name: 'Insurance Claim' },
  { id: 'dealer-warranty', name: 'Dealer Warranty' },
];

export const DEFAULT_OPERATIONAL_OUTCOMES: OperationalOutcome[] = [
  { id: 'planned-yard', name: 'Planned at Yard' },
  { id: 'no-expense', name: 'No Expense' },
  { id: 'driver-fixed', name: 'Driver Fixed' },
  { id: 'warranty-covered', name: 'Warranty Covered' },
];

export const OWNERSHIP_TYPES: OwnershipType[] = [
  'Company Owned', 'Lease', 'Owner Operator', 'External Owner'
];

export const DEFAULT_LEASE_PROVIDERS = ['Penske', 'Ryder', 'Compass', 'Idealease', 'Other'];

export const DEFAULT_VEHICLE_STATUSES = [
  'Active',
  'Not Active',
  'At Shop | Not Ready',
  'At Shop | Ready',
  'At Yard',
  'At Parking',
];

export const CASE_CATEGORIES = [
  'Engine', 'Transmission', 'Brakes', 'Electrical', 'Tires',
  'Suspension', 'Body/Frame', 'HVAC', 'Exhaust', 'Fuel System',
  'Coolant', 'Steering', 'Trailer Specific', 'Preventive Maintenance', 'Other'
];

export const RESPONSIBLE_PARTIES = [
  'Company', 'Driver', 'Insurance', 'Warranty', 'Third Party', 'Other'
];

export const PAYMENT_METHODS = [
  'Credit Card', 'Debit Card', 'Wire Transfer', 'Check', 'Cash',
  'ACH', 'Comchek', 'T-Chek', 'EFS', 'Fleet One', 'Other'
];

export const US_STATES = [
  'AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA',
  'KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ',
  'NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT',
  'VA','WA','WV','WI','WY','DC'
];

export type ShopStatus = 'Active' | 'Inactive' | 'Preferred' | 'Blocked';
export const SHOP_STATUSES: ShopStatus[] = ['Active', 'Inactive', 'Preferred', 'Blocked'];

export interface ShopAttachment {
  id: string;
  name: string;
  url: string;
  storagePath?: string;
  type: 'image' | 'video' | 'file';
  mimeType?: string;
  size?: number;
  createdAt: string;
  status?: 'uploading' | 'done' | 'error';
}

export interface Shop {
  id: string;
  name: string;
  logoUrl?: string;
  address?: string;
  state?: string;
  city?: string;
  phone?: string;
  email?: string;
  hourlyRate?: number;
  discountNotes?: string;
  internalNotes?: string;
  status: ShopStatus;
  services: string[];
  attachments?: ShopAttachment[];
  isPinned?: boolean;
  createdAt: string;
  updatedAt?: string;
  /** Actor attribution for creation */
  createdBy?: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
  };
  /** Actor attribution for last edit */
  updatedBy?: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
  };
}

export interface CaseShop {
  id: string;
  caseId: string;
  shopId?: string;          // optional — keeps link even if shop deleted
  shopNameSnapshot: string; // preserved historical data
  shopAddressSnapshot: string;
  shopPhoneSnapshot?: string;
  shopEmailSnapshot?: string;
  note?: string;            // case-specific note (editable)
  createdAt: string;
}

/**
 * Vehicle event — comprehensive audit trail for maintenance/compliance changes.
 * Stored in the vehicle_events table.
 */
export interface VehicleEvent {
  id: string;
  vehicleId: string;
  action: string;
  field?: string;
  previousValue?: string;
  newValue?: string;
  metadata?: Record<string, unknown>;
  actorId?: string;
  actorSnapshot?: {
    displayName: string;
    avatarUrl: string | null;
    email: string;
  };
  createdAt: string;
}

export const DEFAULT_SHOP_SERVICES = [
  'Tires', 'Brakes', 'Engine Diagnostics', 'Oil Change', 'Welding',
  'Trailer Repair', 'Tow Service', 'Electrical', 'DOT Inspection', 'Mobile Repair',
];

export const DEFAULT_STATUSES: WorkflowStatus[] = [
  { id: 'new', name: 'New', color: '#3b82f6', order: 0, isFinal: false },
  { id: 'in-progress', name: 'In Progress', color: '#f59e0b', order: 1, isFinal: false },
  { id: 'waiting', name: 'Waiting', color: '#8b5cf6', order: 2, isFinal: false },
  { id: 'done', name: 'Done', color: '#22c55e', order: 3, isFinal: true },
  { id: 'cancelled', name: 'Cancelled', color: '#ef4444', order: 4, isFinal: true },
];
