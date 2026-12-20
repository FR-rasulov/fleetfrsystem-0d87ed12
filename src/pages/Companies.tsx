import { EmptyState } from "@/components/common/EmptyState";
import { activationFocus, activationProps } from "@/lib/utils";
import { useState, useEffect } from "react";
import { useFleet } from "@/store/FleetContext";
import { useSearchParams } from "react-router-dom";
import {
  Plus,
  Building2,
  Search,
  ArrowLeft,
  Trash2,
  Pencil,
  FolderOpen,
  Wrench,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CompanyFormDialog } from "@/components/CompanyFormDialog";
import { VehicleFormDialog } from "@/components/VehicleFormDialog";
import { StatusBadge } from "@/components/StatusBadge";
import { Lightbox } from "@/components/Lightbox";
import { AttachmentTile } from "@/components/AttachmentTile";
import { NotesPreview } from "@/components/NotesPreview";
import { VinDisplay } from "@/components/VinDisplay";
import { NotesEditPopover } from "@/components/NotesEditPopover";
import { FilesTab } from "@/components/FilesTab";
import { WeeklyInspections } from "@/components/WeeklyInspections";
import { VehicleSummaryFooter } from "@/components/VehicleSummaryFooter";
import {
  computeMaintenance,
  remainingTone,
} from "@/components/MaintenancePanel";
import { VehicleAccordionTabs } from "@/components/vehicle/VehicleAccordionTabs";
import { computeComplianceStatus, complianceTone } from "@/lib/compliance";
import { ShieldCheck } from "lucide-react";
import { PullToRefresh } from "@/components/PullToRefresh";
import { useDebounce } from "@/hooks/useDebounce";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useNavigate } from "react-router-dom";
import type { Company, Vehicle, OwnershipType, Contact } from "@/types";
import { OWNERSHIP_TYPES } from "@/types";
import { formatModelYear } from "@/lib/vehicleFormat";
import { Phone, Mail } from "lucide-react";

function ContactRow({ contact }: { contact: Contact }) {
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">
        {contact.name || (
          <span className="italic text-muted-foreground">Unnamed</span>
        )}
      </p>
      {contact.phone && (
        <a
          href={`tel:${contact.phone}`}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary"
        >
          <Phone className="h-3 w-3" /> {contact.phone}
        </a>
      )}
      {contact.email && (
        <a
          href={`mailto:${contact.email}`}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary truncate"
        >
          <Mail className="h-3 w-3" /> {contact.email}
        </a>
      )}
    </div>
  );
}

type TabKey =
  | "overview"
  | "trucks"
  | "trailers"
  | "files"
  | "cases"
  | "inspections";

// Subtle, professional color mapping for vehicle status (HSL semantic).
function statusToneClass(status?: string): string {
  if (!status) return "bg-muted text-muted-foreground border-border";
  const s = status.toLowerCase();
  if (s.includes("not active"))
    return "bg-muted text-muted-foreground border-border";
  if (s.includes("out of service") || s.includes("inactive"))
    return "bg-rose-500/10 text-rose-600 border-rose-500/20 dark:text-rose-400";
  if (s.includes("in shop") || s.includes("breakdown") || s.includes("not ready"))
    return "bg-amber-500/10 text-amber-600 border-amber-500/20 dark:text-amber-400";
  if (s.startsWith("active"))
    return "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:text-emerald-400";
  return "bg-muted text-muted-foreground border-border";
}

function ownershipToneClass(o?: string): string {
  return o ? "text-foreground" : "text-muted-foreground";
}

function PaymentBadge({ method }: { method: string }) {
  return (
    <span className="text-[11px] px-2 py-0.5 rounded-md border border-border bg-muted/60 text-foreground">
      {method}
    </span>
  );
}

// Search a vehicle list by Unit, VIN, Driver, Notes, file name/description.
function filterVehicles(list: Vehicle[], q: string): Vehicle[] {
  const query = q.trim().toLowerCase();
  if (!query) return list;
  return list.filter((v) => {
    const hay = [
      v.unitNumber,
      v.vin,
      v.model,
      v.year ? String(v.year) : "",
      v.assignedDriver,
      v.notes,
      v.ownershipType,
      v.leaseProvider,
      v.ownerName,
      v.stateRegistered,
      v.status,
      ...(v.attachments || []).flatMap((a) => [a.name, a.description || ""]),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(query);
  });
}

// Strict 8-column grid — header + every row identical. Files column REMOVED
// (files live in dedicated Files tab). First col = expand chevron, last = actions.
const ROW_GRID =
  "grid items-stretch gap-x-0 grid-cols-[28px_70px_140px_140px_180px_150px_60px_200px_minmax(200px,1fr)_70px]";
const CELL =
  "px-3 py-2.5 border-r border-border/60 last:border-r-0 min-w-0 flex items-center";

function VehicleHeader() {
  return (
    <div
      className={`${ROW_GRID} sticky top-0 z-10 bg-muted/40 backdrop-blur border-b border-border text-[11px] font-medium text-muted-foreground`}
    >
      <div className={`${CELL} py-2`} />
      <div className={`${CELL} py-2`}>Unit</div>
      <div className={`${CELL} py-2`}>Driver</div>
      <div className={`${CELL} py-2`}>Status</div>
      <div className={`${CELL} py-2`}>Model • Year</div>
      <div className={`${CELL} py-2`}>VIN</div>
      <div className={`${CELL} py-2`}>State</div>
      <div className={`${CELL} py-2`}>Ownership</div>
      <div className={`${CELL} py-2`}>Notes</div>
      <div className={`${CELL} py-2 text-right`}>Actions</div>
    </div>
  );
}

function VehicleRow({
  v,
  onEdit,
  onDelete,
  linkedTruck,
  statusOptions,
  leaseProviders,
  onUpdate,
  defaultExpanded,
}: {
  v: Vehicle;
  onEdit: () => void;
  onDelete: () => void;
  linkedTruck?: Vehicle | null;
  statusOptions: string[];
  leaseProviders: string[];
  onUpdate: (patch: Partial<Vehicle>) => void;
  defaultExpanded?: boolean;
}) {
  const driverDisplay =
    v.type === "Trailer"
      ? linkedTruck
        ? `→ ${linkedTruck.unitNumber}`
        : "—"
      : v.assignedDriver || "—";
  const [notesOpen, setNotesOpen] = useState(false);
  const [expanded, setExpanded] = useState(!!defaultExpanded);

  // Maintenance health pill (compact, only when enabled)
  const m = v.maintenanceEnabled ? computeMaintenance(v) : null;
  const tone = m ? remainingTone(m.remaining) : null;

  return (
    <>
      <div
        className={`${ROW_GRID} group border-b border-border last:border-b-0 hover:bg-accent/20 transition-colors`}
      >
        {/* EXPAND */}
        <div className={`${CELL} flex items-center justify-center`}>
          <button
            onClick={() => setExpanded((e) => !e)}
            className="text-muted-foreground hover:text-foreground p-0.5 rounded hover:bg-accent"
            title={expanded ? "Collapse" : "Show maintenance"}
            aria-label={expanded ? "Collapse vehicle details" : "Show vehicle maintenance details"}
            aria-expanded={expanded}
          >
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* UNIT — number on top, badges stacked below to prevent overlap */}
        <div
          className={`${CELL} font-mono text-sm font-semibold text-foreground truncate`}
          title={v.unitNumber}
        >
          <div className="flex flex-col gap-1 min-w-0">
            <span className="truncate">{v.unitNumber}</span>
            <div className="flex items-center gap-1 flex-wrap">
              {tone && (
                <span
                  className={`text-[11px] px-1 py-0.5 rounded border ${tone.cls}`}
                  title={`${tone.label} — ${m!.remaining.toLocaleString()} mi remaining`}
                >
                  <Wrench className="h-2.5 w-2.5 inline" />
                </span>
              )}
              {(() => {
                const c = computeComplianceStatus(v);
                const ct = complianceTone(c.kind);
                return (
                  <span
                    className={`text-[11px] px-1 py-0.5 rounded border ${ct.cls}`}
                    title={c.active ? `Compliance: ${c.label} (expires ${new Date(c.active.expirationDate).toLocaleDateString()})` : 'No inspection on file'}
                  >
                    <ShieldCheck className="h-2.5 w-2.5 inline" />
                  </span>
                );
              })()}
            </div>
          </div>
        </div>

        {/* DRIVER */}
        <div
          className={`${CELL} text-xs font-medium text-foreground truncate flex items-center`}
          title={driverDisplay}
        >
          {driverDisplay}
        </div>

        {/* STATUS */}
        <div className={CELL} onClick={(e) => e.stopPropagation()}>
          <Select
            value={v.status || ""}
            onValueChange={(s) => onUpdate({ status: s })}
          >
            <SelectTrigger
              className={`h-7 px-2 text-[13px] rounded border w-full justify-between gap-1 [&>svg]:h-3 [&>svg]:w-3 ${statusToneClass(v.status)}`}
            >
              <SelectValue placeholder="Set status" />
            </SelectTrigger>
            <SelectContent>
              {statusOptions.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* MODEL • YEAR */}
       <div
  className={`${CELL} min-w-0 flex items-center`}
  title={formatModelYear(v) || undefined}
>
  <div className="flex flex-col justify-center leading-tight min-w-0">
    <div className="flex items-center gap-1 min-w-0">
      <span
        className="text-sm text-foreground break-words"
        title={v.model || ""}
      >
        {v.model || "—"}
      </span>      
    </div>

    {v.year && (
      <span className="text-xs text-muted-foreground">
        {v.year}
      </span>
    )}
  </div>
</div>

        {/* VIN — hover-to-copy with toast feedback */}
        <div className={`${CELL} flex items-center min-w-0 group`}>
          <VinDisplay vin={v.vin} tail={8} />
        </div>

        {/* STATE */}
        <div
          className={`${CELL} text-xs text-muted-foreground flex items-center`}
        >
          {v.stateRegistered || "—"}
        </div>

        {/* OWNERSHIP — stacked vertically: type → provider → domicile, or owner name */}
        <div className={CELL} onClick={(e) => e.stopPropagation()}>                  <div className="flex flex-col gap-1 min-w-0">
            <Select
              value={v.ownershipType || ""}
              onValueChange={(val) => {
                const next: Partial<Vehicle> = {
                  ownershipType: val as OwnershipType,
                };
                if (val !== "Lease") {
                  next.leaseProvider = undefined;
                  next.domicileAddress = undefined;
                }
                if (val !== "External Owner") {
                  next.ownerName = undefined;
                }
                onUpdate(next);
              }}
            >
              <SelectTrigger
                className={`h-7 px-1.5 sm:px-2 text-[12px] sm:text-[13px] rounded border bg-muted/30 border-border w-full min-w-0 justify-between gap-1 [&>svg]:h-3 [&>svg]:w-3 ${ownershipToneClass(v.ownershipType)}`}
              >
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                {OWNERSHIP_TYPES.map((o) => (
                  <SelectItem key={o} value={o}>
                    {o}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {v.ownershipType === "Lease" && (
              <>
                <Select
                  value={v.leaseProvider || ""}
                  onValueChange={(val) => onUpdate({ leaseProvider: val })}
                >
                  <SelectTrigger className="h-7 px-2 text-[13px] rounded border bg-transparent border-border/70 w-full min-w-0 justify-between gap-1 [&>svg]:h-3 [&>svg]:w-3 text-foreground">
                    <SelectValue placeholder="Provider" />
                  </SelectTrigger>
                  <SelectContent>
                    {leaseProviders.map((p) => (
                      <SelectItem key={p} value={p}>
                        {p}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {v.leaseProvider && (
                  <Input
                    defaultValue={v.domicileAddress || ""}
                    onBlur={(e) => {
                      if (e.target.value !== (v.domicileAddress || ""))
                        onUpdate({
                          domicileAddress: e.target.value || undefined,
                        });
                    }}
                    placeholder="Domicile address"
                    className="h-7 text-[13px] px-2 w-full min-w-0 bg-transparent"
                  />
                )}
              </>
            )}

            {v.ownershipType === "External Owner" && (
              <Input
                defaultValue={v.ownerName || ""}
                onBlur={(e) => {
                  if (e.target.value !== (v.ownerName || ""))
                    onUpdate({ ownerName: e.target.value || undefined });
                }}
                placeholder="Owner name"
                className="h-6 text-[11px] px-2 w-full min-w-0 bg-transparent"
              />
            )}
          </div>
        </div>

        {/* NOTES */}
        <div className={CELL}>
          <NotesEditPopover
            open={notesOpen}
            onOpenChange={setNotesOpen}
            value={v.notes}
            onSave={(next) => onUpdate({ notes: next || undefined })}
            title={`Notes — Unit ${v.unitNumber}`}
            anchor={
              <span>
                <NotesPreview
                  notes={v.notes}
                  maxLines={5}
                  onEdit={() => setNotesOpen(true)}
                />
              </span>
            }
          />
        </div>

        {/* ACTIONS */}
        <div className={`${CELL} flex items-start justify-end gap-0.5`}>
          <button
            onClick={onEdit}
            className="text-muted-foreground/60 hover:text-foreground p-1 transition-colors"
            title="Edit"
            aria-label="Edit vehicle"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onDelete}
            className="text-muted-foreground/60 hover:text-destructive p-1 transition-colors"
            title="Delete"
            aria-label="Delete vehicle"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-b border-border bg-muted/10 p-4">
          <VehicleAccordionTabs vehicle={v} onUpdate={onUpdate} />
        </div>
      )}
    </>
  );
}

// Mobile card view — replaces the wide desktop grid on phones.
function VehicleCard({
  v,
  onEdit,
  onDelete,
  linkedTruck,
  statusOptions,
  onUpdate,
}: {
  v: Vehicle;
  onEdit: () => void;
  onDelete: () => void;
  linkedTruck?: Vehicle | null;
  statusOptions: string[];
  onUpdate: (patch: Partial<Vehicle>) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const driverDisplay =
    v.type === "Trailer"
      ? linkedTruck
        ? `→ ${linkedTruck.unitNumber}`
        : "—"
      : v.assignedDriver || "—";
  const m = v.maintenanceEnabled ? computeMaintenance(v) : null;
  const tone = m ? remainingTone(m.remaining) : null;
  const compliance = computeComplianceStatus(v);
  const ct = complianceTone(compliance.kind);

  return (
    <div className="p-3 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-mono text-sm font-semibold text-foreground">
              {v.unitNumber}
            </span>
            <span className="text-[11px] text-muted-foreground">{v.type}</span>
            {tone && (
              <span
                className={`text-[11px] px-1 py-0.5 rounded border ${tone.cls}`}
                title={`${tone.label} — ${m!.remaining.toLocaleString()} mi remaining`}
              >
                <Wrench className="h-2.5 w-2.5 inline" />
              </span>
            )}
            <span
              className={`text-[11px] px-1 py-0.5 rounded border ${ct.cls}`}
              title={
                compliance.active
                  ? `Compliance: ${compliance.label} (expires ${new Date(compliance.active.expirationDate).toLocaleDateString()})`
                  : "No inspection on file"
              }
            >
              <ShieldCheck className="h-2.5 w-2.5 inline" />
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1 truncate">
            {driverDisplay} · {formatModelYear(v) || "—"}
          </p>
          <div className="mt-1">
            <VinDisplay vin={v.vin} tail={8} />
          </div>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={onEdit}
            className="p-1.5 text-muted-foreground hover:text-foreground"
            title="Edit"
            aria-label="Edit vehicle"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            onClick={onDelete}
            className="p-1.5 text-muted-foreground hover:text-destructive"
            title="Delete"
            aria-label="Delete vehicle"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <Select
          value={v.status || ""}
          onValueChange={(s) => onUpdate({ status: s })}
        >
          <SelectTrigger
            className={`h-8 px-2 text-xs rounded border w-[150px] justify-between gap-1 [&>svg]:h-3 [&>svg]:w-3 ${statusToneClass(v.status)}`}
          >
            <SelectValue placeholder="Set status" />
          </SelectTrigger>
          <SelectContent>
            {statusOptions.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span
          className={`text-[11px] ${ownershipToneClass(v.ownershipType)}`}
        >
          {v.ownershipType || "No ownership set"}
        </span>
        {v.stateRegistered && (
          <span className="text-[11px] text-muted-foreground">
            {v.stateRegistered}
          </span>
        )}
      </div>

      {(v.leaseProvider || v.domicileAddress || v.ownerName) && (
        <div className="space-y-0.5 text-[11px] leading-snug">
          {v.leaseProvider && (
            <p className="flex gap-1.5">
              <span className="shrink-0 text-muted-foreground/70">Lease provider</span>
              <span className="truncate text-foreground">{v.leaseProvider}</span>
            </p>
          )}
          {v.domicileAddress && (
            <p className="flex gap-1.5">
              <span className="shrink-0 text-muted-foreground/70">Domicile</span>
              <span className="truncate text-foreground">{v.domicileAddress}</span>
            </p>
          )}
          {v.ownerName && (
            <p className="flex gap-1.5">
              <span className="shrink-0 text-muted-foreground/70">Owner</span>
              <span className="truncate text-foreground">{v.ownerName}</span>
            </p>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        {v.notes ? (
          <NotesPreview
            notes={v.notes}
            maxLines={2}
            onEdit={() => setNotesOpen(true)}
          />
        ) : (
          <p className="text-[11px] text-muted-foreground/60">No notes</p>
        )}
        <NotesEditPopover
          open={notesOpen}
          onOpenChange={setNotesOpen}
          value={v.notes}
          onSave={(next) => onUpdate({ notes: next || undefined })}
          title={`Notes — Unit ${v.unitNumber}`}
          anchor={
            <button
              type="button"
              className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground"
            >
              <Pencil className="h-3 w-3" /> Edit notes
            </button>
          }
        />
      </div>

      <button
        onClick={() => setExpanded((e) => !e)}
        className="flex w-full items-center gap-1 border-t border-border pt-2 text-[11px] font-medium text-muted-foreground"
        aria-expanded={expanded}
      >
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" />
        )}
        {expanded ? "Hide details" : "Maintenance, compliance & files"}
      </button>

      {expanded && <VehicleAccordionTabs vehicle={v} onUpdate={onUpdate} />}
    </div>
  );
}

export default function Companies() {
  const { state, deleteCompany, deleteVehicle, updateCompany, updateVehicle } =
    useFleet();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [editCompany, setEditCompany] = useState<Company | null>(null);
  const [showVehicle, setShowVehicle] = useState<{
    companyId: string;
    defaultType?: "Truck" | "Trailer";
  } | null>(null);
  const [editVehicle, setEditVehicle] = useState<Vehicle | null>(null);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(
    null,
  );
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [lightbox, setLightbox] = useState<{
    url: string;
    type: "image" | "video";
    name?: string;
  } | null>(null);
  const [vehicleSearchInput, setVehicleSearchInput] = useState("");
  const vehicleSearch = useDebounce(vehicleSearchInput, 300);
  const [filesSearchInput, setFilesSearchInput] = useState("");
  const filesSearch = useDebounce(filesSearchInput, 300);

  // Pull-to-refresh — visual gesture (data lives in localStorage so refresh
  // is effectively a re-render; will become a real Supabase refetch later).
  const onRefresh = async () => {
    await new Promise((r) => setTimeout(r, 350));
  };

  // Sync ?company=ID with selection (and ?tab=trucks|trailers + ?vehicle=ID for deep links)
  const focusVehicleId = searchParams.get("vehicle");
  useEffect(() => {
    const cid = searchParams.get("company");
    // Mirror the URL in BOTH directions: browser Back/Forward clears or swaps
    // the company, so the view can never show a stale company detail.
    if (cid !== selectedCompanyId) setSelectedCompanyId(cid);
    const t = searchParams.get("tab") as TabKey | null;
    if (t && ["overview", "trucks", "trailers", "files", "cases", "inspections"].includes(t)) {
      setActiveTab(t);
    } else if (searchParams.get("vehicle") && !t) {
      // default to trucks tab on deep link; will be overridden by trailer match below via row defaultExpanded
      setActiveTab("trucks");
    }
  }, [searchParams, selectedCompanyId]);

  // Auto-pick correct tab when a vehicle deep-link points to a trailer
  useEffect(() => {
    if (!focusVehicleId) return;
    const v = state.vehicles.find((x) => x.id === focusVehicleId);
    if (v && v.type === "Trailer" && !searchParams.get("tab")) {
      setActiveTab("trailers");
    }
  }, [focusVehicleId, state.vehicles, searchParams]);

  const filtered = state.companies.filter((c) =>
    c.name.toLowerCase().includes(search.toLowerCase()),
  );

  const selectedCompany = selectedCompanyId
    ? state.companies.find((c) => c.id === selectedCompanyId)
    : null;

  // Company Detail View
  if (selectedCompany) {
    const vehicles = state.vehicles.filter(
      (v) => v.companyId === selectedCompany.id,
    );
    const trucks = vehicles.filter(
      (v) => v.type === "Truck" || v.type === "Truck&Trailer",
    );
    const trailers = vehicles.filter((v) => v.type === "Trailer");
    const cases = state.cases.filter((c) => c.companyId === selectedCompany.id);

    const fileCount = vehicles.reduce(
      (n, v) => n + (v.attachments || []).length,
      0,
    );
    const tabs: { key: TabKey; label: string; count?: number }[] = [
      { key: "overview", label: "Overview" },
      { key: "trucks", label: "Trucks", count: trucks.length },
      { key: "trailers", label: "Trailers", count: trailers.length },
      { key: "inspections", label: "Inspections" },
      { key: "files", label: "Files", count: fileCount },
      { key: "cases", label: "Cases", count: cases.length },
    ];

    const renameCompanyAttachment = (id: string, name: string) => {
      updateCompany({
        ...selectedCompany,
        attachments: (selectedCompany.attachments || []).map((a) =>
          a.id === id ? { ...a, name } : a,
        ),
      });
    };
    const deleteCompanyAttachment = (id: string) => {
      updateCompany({
        ...selectedCompany,
        attachments: (selectedCompany.attachments || []).filter(
          (a) => a.id !== id,
        ),
      });
    };
    const replaceCompanyAttachment = (
      id: string,
      f: {
        name: string;
        url: string;
        type: "image" | "video" | "file";
        storagePath?: string;
      },
    ) => {
      updateCompany({
        ...selectedCompany,
        attachments: (selectedCompany.attachments || []).map((a) =>
          a.id === id
            ? {
                ...a,
                name: f.name,
                url: f.url,
                type: f.type,
                storagePath: f.storagePath,
              }
            : a,
        ),
      });
    };

    return (
      <PullToRefresh onRefresh={onRefresh}>
        <div className="max-w-6xl mx-auto animate-fade-in">
          {lightbox && (
            <Lightbox
              url={lightbox.url}
              type={lightbox.type}
              name={lightbox.name}
              onClose={() => setLightbox(null)}
            />
          )}

          {/* Top bar */}
          <div className="flex items-center justify-between mb-5">
            <button
              onClick={() => {
                setSelectedCompanyId(null);
                setSearchParams({});
              }}
              className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-4 w-4" /> Back to Companies
            </button>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditCompany(selectedCompany)}
              >
                <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
              </Button>
            </div>
          </div>

          {/* Company Header with logo */}
          <div className="surface-1 rounded-lg border border-border px-5 py-4 mb-5">
            <div className="flex items-start gap-4">
              <div className="h-16 w-16 rounded-lg border border-border bg-muted/40 flex items-center justify-center overflow-hidden shrink-0">
                {selectedCompany.logoUrl ? (
                  <img
                    src={selectedCompany.logoUrl}
                    alt={selectedCompany.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="text-lg font-semibold text-muted-foreground">
                    {selectedCompany.name
                      .split(" ")
                      .map((s) => s[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()}
                  </span>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h1 className="text-lg sm:text-xl font-semibold tracking-tight mb-1.5 truncate">
                  {selectedCompany.name}
                </h1>
                <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1 text-[11px] sm:text-xs text-muted-foreground">
                  <span>
                    State:{" "}
                    <span className="text-foreground font-medium">
                      {selectedCompany.state}
                    </span>
                  </span>
                  <span className="text-border">|</span>
                  <span>
                    MC:{" "}
                    <span className="text-foreground font-medium">
                      {selectedCompany.mc || "—"}
                    </span>
                  </span>
                  <span className="text-border">|</span>
                  <span>
                    DOT:{" "}
                    <span className="text-foreground font-medium">
                      {selectedCompany.dot || "—"}
                    </span>
                  </span>
                  <span className="text-border">|</span>
                  <span>
                    Trucks:{" "}
                    <span className="text-foreground font-semibold">
                      {trucks.length}
                    </span>
                  </span>
                  <span className="text-border">|</span>
                  <span>
                    Trailers:{" "}
                    <span className="text-foreground font-semibold">
                      {trailers.length}
                    </span>
                  </span>
                  <span className="text-border">|</span>
                  <span>
                    Cases:{" "}
                    <span className="text-foreground font-semibold">
                      {cases.length}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Heavy Tabs */}
          <div className="border-b border-border mb-5 flex items-center gap-1 overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setActiveTab(t.key)}
                className={`relative shrink-0 px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-medium transition-colors ${
                  activeTab === t.key
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
                {typeof t.count === "number" && (
                  <span
                    className={`ml-1 text-[11px] ${activeTab === t.key ? "text-primary" : "text-muted-foreground/70"}`}
                  >
                    ({t.count})
                  </span>
                )}
                {activeTab === t.key && (
                  <span className="absolute bottom-[-1px] left-0 right-0 h-0.5 bg-primary rounded-t" />
                )}
              </button>
            ))}
          </div>

          {/* OVERVIEW */}
          {activeTab === "overview" &&
            (() => {
              const owner = (selectedCompany.contacts || []).find(
                (c) => c.role === "owner",
              );
              const managers = (selectedCompany.contacts || []).filter(
                (c) => c.role === "manager",
              );
              const employees = (selectedCompany.contacts || []).filter(
                (c) => c.role === "employee",
              );
              return (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <div className="lg:col-span-2 space-y-4">
                    <div className="surface-1 rounded-lg border border-border p-5">
                      <h3 className="text-xs font-semibold text-muted-foreground mb-3">
                        Company Info
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <span className="text-xs text-muted-foreground">
                            Address
                          </span>
                          <p className="text-sm font-medium mt-0.5">
                            {selectedCompany.address || "—"}
                          </p>
                        </div>
                        <div>
                          <span className="text-xs text-muted-foreground">
                            State
                          </span>
                          <p className="text-sm font-medium mt-0.5">
                            {selectedCompany.state}
                          </p>
                        </div>
                        <div>
                          <span className="text-xs text-muted-foreground">
                            MC #
                          </span>
                          <p className="text-sm font-medium mt-0.5">
                            {selectedCompany.mc || "—"}
                          </p>
                        </div>
                        <div>
                          <span className="text-xs text-muted-foreground">
                            DOT #
                          </span>
                          <p className="text-sm font-medium mt-0.5">
                            {selectedCompany.dot || "—"}
                          </p>
                        </div>
                      </div>
                      {selectedCompany.description && (
                        <div className="mt-4">
                          <span className="text-xs text-muted-foreground">
                            Description
                          </span>
                          <p className="text-sm mt-0.5 line-clamp-3">
                            {selectedCompany.description}
                          </p>
                        </div>
                      )}
                      {selectedCompany.notes && (
                        <div className="mt-4">
                          <span className="text-xs text-muted-foreground">
                            Notes
                          </span>
                          <p className="text-sm mt-0.5 whitespace-pre-wrap">
                            {selectedCompany.notes}
                          </p>
                        </div>
                      )}
                    </div>

                    {selectedCompany.supportedPaymentMethods.length > 0 && (
                      <div className="surface-1 rounded-lg border border-border p-5">
                        <h3 className="text-xs font-semibold text-muted-foreground mb-3">
                          Payment Methods
                        </h3>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedCompany.supportedPaymentMethods.map((m) => (
                            <PaymentBadge key={m} method={m} />
                          ))}
                        </div>
                      </div>
                    )}

                    {(selectedCompany.attachments || []).length > 0 && (
                      <div className="surface-1 rounded-lg border border-border p-5">
                        <h3 className="text-xs font-semibold text-muted-foreground mb-3">
                          Attachments
                        </h3>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                          {selectedCompany.attachments!.map((att) => (
                            <AttachmentTile
                              key={att.id}
                              attachment={att}
                              scope="companies"
                              ownerId={selectedCompany.id}
                              onOpenLightbox={(url, type, name) =>
                                setLightbox({ url, type, name })
                              }
                              onRename={renameCompanyAttachment}
                              onDelete={deleteCompanyAttachment}
                              onReplace={replaceCompanyAttachment}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Contacts column */}
                  <div className="space-y-4">
                    <div className="surface-1 rounded-lg border border-border p-4">
                      <h3 className="text-xs font-semibold text-muted-foreground mb-3">
                        Owner
                      </h3>
                      {owner ? (
                        <ContactRow contact={owner} />
                      ) : (
                        <p className="text-xs text-muted-foreground italic">
                          No owner set
                        </p>
                      )}
                    </div>
                    <div className="surface-1 rounded-lg border border-border p-4">
                      <h3 className="text-xs font-semibold text-muted-foreground mb-3">
                        Managers
                      </h3>
                      {managers.length === 0 ? (
                        <p className="text-xs text-muted-foreground italic">
                          None
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {managers.map((c) => (
                            <ContactRow key={c.id} contact={c} />
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="surface-1 rounded-lg border border-border p-4">
                      <h3 className="text-xs font-semibold text-muted-foreground mb-3">
                        Employees
                      </h3>
                      {employees.length === 0 ? (
                        <p className="text-xs text-muted-foreground italic">
                          None
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {employees.map((c) => (
                            <ContactRow key={c.id} contact={c} />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}

          {/* TRUCKS */}
          {activeTab === "trucks" && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    aria-label="Search trucks"
                    placeholder="Search trucks — Unit, Driver, VIN, Notes, files…"
                    value={vehicleSearchInput}
                    onChange={(e) => setVehicleSearchInput(e.target.value)}
                    className="pl-8 h-8 text-xs"
                  />
                </div>
                <Button
                  size="sm"
                  onClick={() => {
                    setEditVehicle(null);
                    setShowVehicle({
                      companyId: selectedCompany.id,
                      defaultType: "Truck",
                    });
                  }}
                >
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Truck
                </Button>
              </div>
              {filterVehicles(trucks, vehicleSearch).length === 0 ? (
                <div className="surface-1 rounded-lg border border-border p-8 text-center">
                  <p className="text-sm text-muted-foreground">
                    {vehicleSearch
                      ? "No trucks match your search"
                      : "No trucks"}
                  </p>
                </div>
              ) : (
                <>
                  <div className="surface-1 rounded-lg border border-border divide-y divide-border md:hidden">
                    {filterVehicles(trucks, vehicleSearch).map((v) => (
                      <VehicleCard
                        key={v.id}
                        v={v}
                        statusOptions={state.dropdowns.vehicleStatuses}
                        onUpdate={(patch) => updateVehicle({ ...v, ...patch })}
                        onEdit={() => {
                          setEditVehicle(v);
                          setShowVehicle({ companyId: selectedCompany.id });
                        }}
                        onDelete={() => deleteVehicle(v.id)}
                      />
                    ))}
                  </div>
                  <div className="hidden md:block surface-1 rounded-lg border border-border overflow-x-auto">
                  <div className="min-w-[1100px]">
                    <VehicleHeader />
                    {filterVehicles(trucks, vehicleSearch).map((v) => (
                      <VehicleRow
                        key={v.id}
                        v={v}
                        statusOptions={state.dropdowns.vehicleStatuses}
                        leaseProviders={state.dropdowns.leaseProviders}
                        onUpdate={(patch) => updateVehicle({ ...v, ...patch })}
                        onEdit={() => {
                          setEditVehicle(v);
                          setShowVehicle({ companyId: selectedCompany.id });
                        }}
                        onDelete={() => deleteVehicle(v.id)}
                        defaultExpanded={focusVehicleId === v.id}
                      />
                    ))}
                    <VehicleSummaryFooter
                      list={filterVehicles(trucks, vehicleSearch)}
                      label="trucks"
                    />
                  </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TRAILERS */}
          {activeTab === "trailers" && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    aria-label="Search trailers"
                    placeholder="Search trailers — Unit, VIN, Notes, files…"
                    value={vehicleSearchInput}
                    onChange={(e) => setVehicleSearchInput(e.target.value)}
                    className="pl-8 h-8 text-xs"
                  />
                </div>
                <Button
                  size="sm"
                  onClick={() => {
                    setEditVehicle(null);
                    setShowVehicle({
                      companyId: selectedCompany.id,
                      defaultType: "Trailer",
                    });
                  }}
                >
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Trailer
                </Button>
              </div>
              {filterVehicles(trailers, vehicleSearch).length === 0 ? (
                <div className="surface-1 rounded-lg border border-border p-8 text-center">
                  <p className="text-sm text-muted-foreground">
                    {vehicleSearch
                      ? "No trailers match your search"
                      : "No trailers"}
                  </p>
                </div>
              ) : (
                <>
                  <div className="surface-1 rounded-lg border border-border divide-y divide-border md:hidden">
                    {filterVehicles(trailers, vehicleSearch).map((v) => {
                      const linkedTruck = v.linkedTruckId
                        ? state.vehicles.find((t) => t.id === v.linkedTruckId)
                        : null;
                      return (
                        <VehicleCard
                          key={v.id}
                          v={v}
                          linkedTruck={linkedTruck}
                          statusOptions={state.dropdowns.vehicleStatuses}
                          onUpdate={(patch) => updateVehicle({ ...v, ...patch })}
                          onEdit={() => {
                            setEditVehicle(v);
                            setShowVehicle({ companyId: selectedCompany.id });
                          }}
                          onDelete={() => deleteVehicle(v.id)}
                        />
                      );
                    })}
                  </div>
                  <div className="hidden md:block surface-1 rounded-lg border border-border overflow-x-auto">
                  <div className="min-w-[1100px]">
                    <VehicleHeader />
                    {filterVehicles(trailers, vehicleSearch).map((v) => {
                      const linkedTruck = v.linkedTruckId
                        ? state.vehicles.find((t) => t.id === v.linkedTruckId)
                        : null;
                      return (
                        <VehicleRow
                          key={v.id}
                          v={v}
                          linkedTruck={linkedTruck}
                          statusOptions={state.dropdowns.vehicleStatuses}
                          leaseProviders={state.dropdowns.leaseProviders}
                          onUpdate={(patch) =>
                            updateVehicle({ ...v, ...patch })
                          }
                          onEdit={() => {
                            setEditVehicle(v);
                            setShowVehicle({ companyId: selectedCompany.id });
                          }}
                          onDelete={() => deleteVehicle(v.id)}
                          defaultExpanded={focusVehicleId === v.id}
                        />
                      );
                    })}
                    <VehicleSummaryFooter
                      list={filterVehicles(trailers, vehicleSearch)}
                      label="trailers"
                    />
                  </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* FILES */}
          {activeTab === "files" && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  aria-label="Search files"
                  placeholder="Search files — name, description, unit, driver…"
                  value={filesSearchInput}
                  onChange={(e) => setFilesSearchInput(e.target.value)}
                  className="pl-8 h-8 text-xs"
                />
              </div>
              <FilesTab
                companyId={selectedCompany.id}
                search={filesSearch}
                onOpenLightbox={(url, type, name) =>
                  setLightbox({ url, type, name })
                }
              />
            </div>
          )}

          {/* INSPECTIONS */}
          {activeTab === "inspections" && (
            <WeeklyInspections companyId={selectedCompany.id} />
          )}

          {/* CASES */}
          {activeTab === "cases" &&
            (cases.length === 0 ? (
              <div className="surface-1 rounded-lg border border-border">
                <EmptyState
                  icon={FolderOpen}
                  title="No cases for this company yet"
                  description="When a truck or trailer needs repair, open a case to track it from start to finish."
                  actionLabel="Add first case"
                  onAction={() => navigate('/cases?new=1')}
                />
              </div>
            ) : (
              <div className="surface-1 rounded-lg border border-border overflow-x-auto">
                <table className="w-full min-w-[560px]">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left text-[11px] font-medium text-muted-foreground px-4 py-2.5">
                        Case #
                      </th>
                      <th className="text-left text-[11px] font-medium text-muted-foreground px-4 py-2.5">
                        Vehicle
                      </th>
                      <th className="text-left text-[11px] font-medium text-muted-foreground px-4 py-2.5">
                        Issue
                      </th>
                      <th className="text-left text-[11px] font-medium text-muted-foreground px-4 py-2.5">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {cases.map((c) => {
                      const st = state.statuses.find(
                        (s) => s.id === c.statusId,
                      );
                      const v = state.vehicles.find(
                        (v) => v.id === c.vehicleId,
                      );
                      return (
                        <tr
                          key={c.id}
                          {...activationProps<HTMLTableRowElement>(
                            () => navigate(`/cases/${c.id}`),
                            `Open case ${c.caseNumber}`,
                          )}
                          onClick={() => navigate(`/cases/${c.id}`)}
                          className={`hover:bg-accent/50 cursor-pointer transition-colors ${activationFocus}`}
                        >
                          <td className="px-4 py-2.5 text-xs font-mono">
                            {c.caseNumber}
                          </td>
                          <td className="px-4 py-2.5 text-sm">
                            {v ? `${v.type} ${v.unitNumber}` : "—"}
                          </td>
                          <td className="px-4 py-2.5 text-sm truncate max-w-[300px] text-muted-foreground">
                            {c.issueDescription}
                          </td>
                          <td className="px-4 py-2.5">
                            {st && (
                              <StatusBadge name={st.name} color={st.color} />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}

          <CompanyFormDialog
            open={!!editCompany}
            onOpenChange={(v) => {
              if (!v) setEditCompany(null);
            }}
            company={editCompany}
          />
          <VehicleFormDialog
            open={!!showVehicle}
            onOpenChange={(v) => {
              if (!v) {
                setShowVehicle(null);
                setEditVehicle(null);
              }
            }}
            companyId={showVehicle?.companyId || selectedCompany.id}
            vehicle={editVehicle}
            defaultType={showVehicle?.defaultType}
          />
        </div>
      </PullToRefresh>
    );
  }

  // Company List View
  return (
    <PullToRefresh onRefresh={onRefresh}>
      <div className="max-w-5xl mx-auto animate-fade-in">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">Companies</h1>
            <p className="text-sm text-muted-foreground mt-1">
              {state.companies.length} companies
            </p>
          </div>
          <Button onClick={() => setShowCreate(true)} size="sm" className="shrink-0 whitespace-nowrap">
            <Plus className="h-4 w-4 mr-1" /> Add Company
          </Button>
        </div>

        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            aria-label="Search companies"
            placeholder="Search companies..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="surface-1 rounded-lg border border-border p-12 text-center">
            <Building2 className="h-8 w-8 text-muted-foreground/40 mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">No companies yet</p>
          </div>
        ) : (
          <div className="surface-1 rounded-lg border border-border overflow-hidden">
            {filtered.map((company) => {
              const vehicles = state.vehicles.filter(
                (v) => v.companyId === company.id,
              );
              const cases = state.cases.filter(
                (c) => c.companyId === company.id,
              );
              return (
                <div
                  key={company.id}
                  className="group flex items-center gap-3 px-4 py-3 border-b border-border last:border-b-0 hover:bg-accent/40 transition-colors"
                >
                  <button
                    onClick={() => {
                      setSelectedCompanyId(company.id);
                      setActiveTab("overview");
                      setSearchParams({ company: company.id });
                    }}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="text-sm font-medium">{company.name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {company.state} · {vehicles.length} vehicle
                      {vehicles.length !== 1 ? "s" : ""} · {cases.length} case
                      {cases.length !== 1 ? "s" : ""}
                      {company.mc && ` · MC ${company.mc}`}
                    </p>
                  </button>
                  <div className="flex gap-0.5 shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditCompany(company)}
                      aria-label={`Edit ${company.name}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => deleteCompany(company.id)}
                      aria-label={`Delete ${company.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <CompanyFormDialog
          open={showCreate || !!editCompany}
          onOpenChange={(v) => {
            setShowCreate(false);
            if (!v) setEditCompany(null);
          }}
          company={editCompany}
        />
      </div>
    </PullToRefresh>
  );
}
