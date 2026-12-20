import { useParams, useNavigate } from "react-router-dom";
import { useFleet } from "@/store/FleetContext";
import { useState, useRef, useMemo, useCallback, useEffect } from "react";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { formatActivityTimestamp } from "@/lib/utils";
import {
  ArrowLeft,
  Send,
  DollarSign,
  Paperclip,
  Trash2,
  MapPin,
  Reply,
  Pencil,
  Check,
  X,
  Phone,
  StickyNote,
  Pin,
  Search,
  AlertTriangle,
  Loader2,
  ReceiptText,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ActivityLogEntry, Vehicle } from "@/types";
import { getFileType, openInNewTab, triggerDownload } from "@/lib/fileUtils";
import { uploadFile } from "@/lib/storage";
import { CaseFormDialog } from "@/components/CaseFormDialog";
import { FileType2, FileText as FileTextIcon, ChevronDown as StatusChevron, Copy as CopyIcon } from "lucide-react";
import { toast as sonnerToast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  MessageBubble,
  type BubbleAttachment,
} from "@/components/MessageBubble";
import { AttachmentsBrowser } from "@/components/AttachmentsBrowser";
import {
  LightboxGallery,
  type LightboxItem,
} from "@/components/LightboxGallery";
import { SuggestionPopover } from "@/components/SuggestionPopover";
import { detectLang, getWordAtCaret, suggestWord } from "@/lib/spellcheck";
import { useAttachments } from "@/hooks/useAttachments";
import { useCompanyUsers } from "@/hooks/useCompanyUsers";
import { v4 as uuidv4 } from "uuid";
import { LinkShopModal } from "@/components/shops/LinkShopModal";
import { useFleetExtras } from "@/lib/fleetExtras";
import { ShopRecommendations } from "@/components/cases/ShopRecommendations";
import { ServiceRemindersPanel } from "@/components/cases/ServiceRemindersPanel";
import { SettlementStatementDialog } from "@/components/cases/SettlementStatementDialog";
import { evaluateReleaseEligibility } from "@/lib/vehicleStatusSync";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/* ── Linkify (used by service stop / address fields) ── */
function Linkify({ children }: { children: string }) {
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const phoneRegex = /(\+?1?[-.\s]?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4})/g;
  const combined = new RegExp(
    `(${urlRegex.source})|(${phoneRegex.source})`,
    "g",
  );
  const parts: (string | JSX.Element)[] = [];
  let lastIndex = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = combined.exec(children)) !== null) {
    if (m.index > lastIndex) parts.push(children.slice(lastIndex, m.index));
    const text = m[0];
    if (m[1]) {
      parts.push(
        <a
          key={key++}
          href={text}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary hover:underline break-all"
        >
          {text}
        </a>,
      );
    } else {
      parts.push(
        <a
          key={key++}
          href={`tel:${text.replace(/\D/g, "")}`}
          className="text-primary hover:underline"
        >
          {text}
        </a>,
      );
    }
    lastIndex = m.index + text.length;
  }
  if (lastIndex < children.length) parts.push(children.slice(lastIndex));
  return <>{parts}</>;
}

function formatShopAddress(address?: string, city?: string, state?: string) {
  if (!address) {
    return [city, state].filter(Boolean).join(", ");
  }

  const lower = address.toLowerCase();

  const cityIncluded = city && lower.includes(city.toLowerCase());

  const stateIncluded = state && lower.includes(state.toLowerCase());

  if (cityIncluded || stateIncluded) {
    return address;
  }

  return [address, city, state].filter(Boolean).join(", ");
}

/* ── Inline Editable Field ── */
function InlineEdit({
  value,
  onSave,
  className = "",
  type = "text",
}: {
  value: string;
  onSave: (v: string) => void;
  className?: string;
  type?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  if (!editing) {
    return (
      <span className={className}>
        {value || <span className="text-muted-foreground italic">—</span>}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1">
      <Input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            onSave(draft);
            setEditing(false);
          }
          if (e.key === "Escape") setEditing(false);
        }}
        autoFocus
        className="h-7 text-sm w-auto min-w-[80px]"
        type={type}
      />
      <button
        onClick={() => {
          onSave(draft);
          setEditing(false);
        }}
        className="text-primary hover:text-primary/80"
      >
        <Check className="h-3.5 w-3.5" />
      </button>
      <button
        onClick={() => setEditing(false)}
        className="text-muted-foreground hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </span>
  );
}

/* ── Inline Select Edit ── */
function InlineSelectEdit({
  value,
  options,
  onSave,
  renderValue,
}: {
  value: string;
  options: { id: string; label: string }[];
  onSave: (v: string) => void;
  renderValue?: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);

  if (!editing) {
    return (
      <span>
        {renderValue || value || (
          <span className="text-muted-foreground italic">—</span>
        )}
      </span>
    );
  }

  return (
    <Select
      value={value}
      onValueChange={(v) => {
        onSave(v);
        setEditing(false);
      }}
    >
      <SelectTrigger className="h-7 text-sm w-auto min-w-[120px]" autoFocus>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.id} value={o.id}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/* ── Vehicle operational status tone (semantic HSL utilities) ── */
function statusToneClass(status?: string): string {
  if (!status) return "bg-muted text-muted-foreground border-border";
  const s = status.toLowerCase();
  if (s.includes("out of service") || s.includes("inactive"))
    return "bg-rose-500/10 text-rose-600 border-rose-500/20 dark:text-rose-400";
  if (s.includes("in shop") || s.includes("breakdown") || s.includes("not ready"))
    return "bg-amber-500/10 text-amber-600 border-amber-500/20 dark:text-amber-400";
  if (s.startsWith("active"))
    return "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:text-emerald-400";
  return "bg-muted text-muted-foreground border-border";
}

/* ── Compact vehicle status pill select ── */
function VehicleStatusSelect({
  vehicle,
  statuses,
  onChange,
}: {
  vehicle: Vehicle;
  statuses: string[];
  onChange: (targetVehicle: Vehicle, newStatus: string) => void;
}) {
  const value = vehicle.status || undefined;
  const options =
    value && !statuses.includes(value) ? [value, ...statuses] : statuses;
  return (
    <span
      className="inline-flex items-center"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <Select value={value} onValueChange={(v) => onChange(vehicle, v)}>
        <SelectTrigger
          aria-label={`Change operational status for ${vehicle.type} ${vehicle.unitNumber}`}
          onClick={(e) => e.stopPropagation()}
          className={`h-6 w-auto max-w-[150px] shrink-0 gap-1 rounded-md border px-2 py-0.5 text-xs font-medium shadow-none transition-all hover:brightness-110 active:scale-[0.98] focus:ring-1 focus:ring-ring [&>svg]:h-3 [&>svg]:w-3 ${statusToneClass(vehicle.status)}`}
        >
          <SelectValue placeholder="Set status" className="truncate" />
        </SelectTrigger>
        <SelectContent onClick={(e) => e.stopPropagation()}>
          {options.map((s) => (
            <SelectItem key={s} value={s}>
              {s}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </span>
  );
}

/* ── Inline system log row (status changes, case created) ── */
function SystemLog({ log }: { log: ActivityLogEntry }) {
  const actorName = log.actorSnapshot?.displayName;
  return (
    <div id={`msg-${log.id}`} className="flex items-center gap-1.5 py-1 px-3">
      <div className="h-1 w-1 rounded-full bg-muted-foreground/40 shrink-0" />
      <p className="text-[11px] text-muted-foreground/70 flex-1 min-w-0">
        {actorName && (
          <span className="font-medium text-muted-foreground/90">{actorName}</span>
        )}{" "}
        {log.message}
      </p>
      <span className="text-[11px] text-muted-foreground/40 whitespace-nowrap">
        {formatActivityTimestamp(log.createdAt)}
      </span>
    </div>
  );
}

/* ── Payment / service-stop bubble (right-aligned, distinct color) ── */
function MetaBubble({
  log,
  searchQuery,
  onReply,
}: {
  log: ActivityLogEntry;
  searchQuery: string;
  onReply: (log: any) => void;
}) {
  const isPayment = log.type === "payment";
  const md = log.metadata;
  const actorName = log.actorSnapshot?.displayName;
  const hl = (s: string) => {
    if (!searchQuery) return <Linkify>{s}</Linkify>;
    const idx = s.toLowerCase().indexOf(searchQuery.toLowerCase());
    if (idx === -1) return <Linkify>{s}</Linkify>;
    return (
      <>
        {s.slice(0, idx)}
        <mark className="bg-primary/30 text-foreground rounded px-0.5">
          {s.slice(idx, idx + searchQuery.length)}
        </mark>
        {s.slice(idx + searchQuery.length)}
      </>
    );
  };
  return (
    <div
      className="flex justify-end px-2 py-1"
      onDoubleClick={() => {
        onReply(log);
      }}
    >
      <div
        id={`msg-${log.id}`}
        className={`max-w-[70%] cursor-pointer rounded-xl px-3 py-2 border ${isPayment ? "bg-emerald-500/10 border-emerald-500/25" : "bg-violet-500/10 border-violet-500/25"} [overflow-wrap:anywhere]`}
      >
        {actorName && (
          <div className="text-[11px] font-medium text-muted-foreground/80 mb-1">
            {actorName}
          </div>
        )}
        {isPayment ? (
          <>
            <div className="flex items-center gap-2 mb-1">
              <DollarSign className="h-3.5 w-3.5 text-emerald-500" />
              <span className="text-[11px] font-medium text-emerald-500/80">
                Payment
              </span>
            </div>
            {/* PRIMARY: payment amount + method — large, high emphasis */}
            <p className="text-sm font-semibold leading-tight text-foreground">
              {md?.paymentAmount != null
                ? `Payment of $${Number(md.paymentAmount).toFixed(2)} via ${md.paymentMethod || "Unknown"} added`
                : hl(log.message)}
            </p>
            {/* SECONDARY: original/paid/saved breakdown — small, low emphasis */}
            {md?.originalAmount != null && md?.paidAmount != null && (
              <div className="mt-1.5 space-y-0.5">
                <p className="text-[11px] text-muted-foreground/60 leading-relaxed">
                  Original: <span className="text-muted-foreground/80">${Number(md.originalAmount).toFixed(2)}</span>
                </p>
                <p className="text-[11px] text-muted-foreground/60 leading-relaxed">
                  Paid: <span className="text-muted-foreground/80">${Number(md.paidAmount).toFixed(2)}</span>
                </p>
                {md?.savingsAmount != null && Number(md.savingsAmount) > 0 && (
                  <p className="text-[11px] text-emerald-400/70 leading-relaxed">
                    Saved: <span className="text-emerald-400">${Number(md.savingsAmount).toFixed(2)}</span>
                    {md?.savingsReason && (
                      <span className="text-emerald-400/60"> ({String(md.savingsReason)})</span>
                    )}
                  </p>
                )}
              </div>
            )}
          </>
        ) : md ? (
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 text-violet-500" />
              <span className="text-sm font-medium">
                {hl(md.shopName || "")}
              </span>
            </div>
            <p className="text-xs text-muted-foreground pl-5">
              <Linkify>
                {formatShopAddress(md.address, md.city, md.state)}
              </Linkify>
            </p>
            {md.phone && (
              <p className="text-xs text-muted-foreground pl-5 flex items-center gap-1">
                <Phone className="h-3 w-3" />
                <Linkify>{md.phone}</Linkify>
              </p>
            )}
            {md.note && (
              <p className="text-xs text-muted-foreground pl-5 flex items-center gap-1">
                <StickyNote className="h-3 w-3" />
                {hl(md.note)}
              </p>
            )}
          </div>
        ) : null}
        <div className="flex items-center justify-end gap-1.5 mt-1">
          <span className="text-[11px] text-muted-foreground/70">
            {formatActivityTimestamp(log.createdAt)}
          </span>
        </div>
      </div>
    </div>
  );
}
/* ── Attachments expandable container with "Show all" overflow toggle ── */
function AttachmentsExpandable({ children }: { children: React.ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const innerRef = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollHeight > 400);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="transition-colors duration-200 ease-out">
      <div
        className={`${expanded ? "" : "max-h-[400px]"} overflow-y-auto pr-1 transition-[max-height] duration-300 ease-out`}
      >
        <div ref={innerRef}>{children}</div>
      </div>
      {overflows && (
        <button
          onClick={() => setExpanded((e) => !e)}
          className="mt-2 w-full text-[11px] text-primary hover:text-primary/80 transition-colors py-1.5 rounded hover:bg-primary/5"
        >
          {expanded ? "Show less" : "Show all"}
        </button>
      )}
    </div>
  );
}

export default function CaseDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    state,
    updateCase,
    updateCaseStatus,
    addNote,
    addPayment,
    updatePayment,
    deletePayment,
    addAttachmentGroup,
    addServiceStop,
    removeServiceStop,
    addCaseShop,
    removeCaseShop,
    updateCaseShopNote,
    updateLog,
    deleteLog,
    togglePinLog,
    deleteCase,
    updateVehicle,
    changeVehicleStatus,
    addLog,
  } = useFleet();
  const { users: companyUsers } = useCompanyUsers();
  const [showLinkShopModal, setShowLinkShopModal] = useState(false);
  const [showSettlement, setShowSettlement] = useState(false);
  const [releasePrompt, setReleasePrompt] = useState<{
    offer: boolean;
    releaseStatus: string | null;
    blockers: { id: string; caseNumber: string }[];
    reason?: string;
    vehicleId: string;
    vehicleLabel: string;
    previousStatus: string | null;
  } | null>(null);
  const [releasing, setReleasing] = useState(false);
  const [deleteStopTarget, setDeleteStopTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [unlinkShopTarget, setUnlinkShopTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [showDeleteCase, setShowDeleteCase] = useState(false);
  const [showEditCase, setShowEditCase] = useState(false);
  const [note, setNote] = useState("");
  const [replyToId, setReplyToId] = useState<string | null>(null);
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setReplyToId(null);
      }
    };

    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, []);
  // Cost split used by the client-ready PDF/CSV expense reports.
  const { paymentBreakdowns, setPaymentBreakdown } = useFleetExtras();
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("");
  const [payParts, setPayParts] = useState("");
  const [payLabor, setPayLabor] = useState("");
  const [payTowing, setPayTowing] = useState("");
  const [payOther, setPayOther] = useState("");
  const [editPayParts, setEditPayParts] = useState("");
  const [editPayLabor, setEditPayLabor] = useState("");
  const [editPayTowing, setEditPayTowing] = useState("");
  const [editPayOther, setEditPayOther] = useState("");
  const [payOriginalAmount, setPayOriginalAmount] = useState("");
  const [payPaidAmount, setPayPaidAmount] = useState("");
  const [paySavingsReason, setPaySavingsReason] = useState("");
  const [showPayment, setShowPayment] = useState(false);
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [editPayAmount, setEditPayAmount] = useState("");
  const [editPayMethod, setEditPayMethod] = useState("");
  const [editPayOriginalAmount, setEditPayOriginalAmount] = useState("");
  const [editPayPaidAmount, setEditPayPaidAmount] = useState("");
  const [editPaySavingsReason, setEditPaySavingsReason] = useState("");
  const [showServiceStop, setShowServiceStop] = useState(false);
  const [stopShopName, setStopShopName] = useState("");
  const [stopAddress, setStopAddress] = useState("");
  const [stopPhone, setStopPhone] = useState("");
  const [stopNote, setStopNote] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  // Small screens split the case into two views instead of stacking 1,500px of
  // forms above the conversation.
  const [mobileView, setMobileView] = useState<"activity" | "details">("activity");
  const [caption, setCaption] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [lightbox, setLightbox] = useState<{
    items: LightboxItem[];
    startIndex: number;
  } | null>(null);
  /** (legacy) unused — uploads now go through optimisticAtts merged into allAttachments. */
  const fileRef = useRef<HTMLInputElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const noteInputRef = useRef<HTMLTextAreaElement>(null);
  const wasNearBottomRef = useRef(true);
  const [isDragging, setIsDragging] = useState(false);
  const [suggest, setSuggest] = useState<{
    x: number;
    y: number;
    word: string;
    range: [number, number];
    target: "note" | "caption";
    items: string[];
  } | null>(null);
  const previewUrlRef = useRef<Record<string, string>>({});

  const caseData = state.cases.find((c) => c.id === id);
  const logsForAutoScroll = state.activityLog.filter((l) => l.caseId === id);

  // DB attachments — single source of truth (Supabase `attachments` table).
  const {
    items: dbAttachments,
    refetch: refetchAttachments,
    remove: removeAttachment,
  } = useAttachments("case", id || null);
  // Optimistic in-flight attachments (object-URL previews) keyed by id. Merged with DB list for display.
  const [optimisticAtts, setOptimisticAtts] = useState<
    Record<
      string,
      {
        url: string;
        name: string;
        mimeType?: string;
        type: "image" | "video" | "file";
        status: "uploading" | "done" | "error";
      }
    >
  >({});

  /** Merged attachments view: DB rows + still-uploading optimistic ones. DB always wins by id. */
  const allAttachments = useMemo(() => {
    const dbIds = new Set(dbAttachments.map((a) => a.id));
    const merged: Array<{
      id: string;
      url: string;
      name: string;
      mimeType?: string;
      type: "image" | "video" | "file";
      status?: "uploading" | "done" | "error";
    }> = dbAttachments.map((a) => ({
      id: a.id,
      url: a.url,
      name: a.name,
      mimeType:
        a.file_type === "image"
          ? "image/*"
          : a.file_type === "video"
            ? "video/*"
            : undefined,
      type: a.file_type,
    }));
    Object.entries(optimisticAtts).forEach(([oid, o]) => {
      if (!dbIds.has(oid))
        merged.push({
          id: oid,
          url: o.url,
          name: o.name,
          mimeType: o.mimeType,
          type: o.type,
          status: o.status,
        });
    });
    return merged;
  }, [dbAttachments, optimisticAtts]);

  // Track scroll position so we know if user is near bottom BEFORE new messages arrive
  useEffect(() => {
    const el = timelineRef.current;
    if (!el) return;
    const onScroll = () => {
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
      wasNearBottomRef.current = distance < 100;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  // Auto-scroll to newest message ONLY if user was already near bottom
  // Smooth intelligent auto-scroll
  useEffect(() => {
    const el = timelineRef.current;
    if (!el) return;

    if (wasNearBottomRef.current) {
      requestAnimationFrame(() => {
        el.scrollTo({
          top: el.scrollHeight,
          behavior: "smooth",
        });
      });
    }
  }, [logsForAutoScroll.length]);

  useEffect(() => {
    const el = timelineRef.current;
    if (!el) return;

    const images = Array.from(el.querySelectorAll("img, video")) as (
      | HTMLImageElement
      | HTMLVideoElement
    )[];

    const handleLoad = () => {
      if (wasNearBottomRef.current) {
        el.scrollTo({
          top: el.scrollHeight,
          behavior: "smooth",
        });
      }
    };

    images.forEach((media) => {
      media.addEventListener("load", handleLoad);
      media.addEventListener("loadedmetadata", handleLoad);
    });

    return () => {
      images.forEach((media) => {
        media.removeEventListener("load", handleLoad);
        media.removeEventListener("loadedmetadata", handleLoad);
      });
    };
  }, [logsForAutoScroll.length]);

  // Global keyboard shortcuts: Ctrl+F (search), Ctrl+O (file picker)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const isMod = e.ctrlKey || e.metaKey;
      if (!isMod) return;
      if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        setShowSearch(true);
        setTimeout(() => searchInputRef.current?.focus(), 50);
      } else if (e.key === "o" || e.key === "O") {
        e.preventDefault();
        fileRef.current?.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const company = caseData
    ? state.companies.find((c) => c.id === caseData.companyId)
    : undefined;
  const vehicle = caseData
    ? state.vehicles.find((v) => v.id === caseData.vehicleId)
    : undefined;
  const linkedVehicle = vehicle
    ? vehicle.type === "Truck"
      ? state.vehicles.find(
          (v) => v.type === "Trailer" && v.linkedTruckId === vehicle.id,
        )
      : vehicle.type === "Trailer" && vehicle.linkedTruckId
        ? state.vehicles.find((v) => v.id === vehicle.linkedTruckId)
        : undefined
    : undefined;
  const agent = caseData
    ? companyUsers.find((u) => u.id === caseData.agentId)
    : undefined;
  const status = caseData
    ? state.statuses.find((s) => s.id === caseData.statusId)
    : undefined;
  const logs = caseData
    ? state.activityLog.filter((l) => l.caseId === caseData.id)
    : [];
  const payments = caseData
    ? state.payments.filter((p) => p.caseId === caseData.id)
    : [];
  const isFinal = status?.isFinal || false;
  const paymentMethods = state.dropdowns.paymentMethods;
  const categories = state.dropdowns.categories;
  const vehicleStatuses = state.dropdowns.vehicleStatuses;
  const parties = state.dropdowns.responsibleParties;

  const pinnedLogs = useMemo(() => logs.filter((l) => l.pinned), [logs]);
  const reversedLogs = useMemo(() => [...logs].reverse(), [logs]);
  const filteredLogs = useMemo(() => {
    if (!searchQuery) return reversedLogs;
    const q = searchQuery.toLowerCase();
    return reversedLogs.filter(
      (l) =>
        l.message.toLowerCase().includes(q) ||
        l.caption?.toLowerCase().includes(q) ||
        l.metadata?.shopName?.toLowerCase().includes(q) ||
        l.metadata?.address?.toLowerCase().includes(q) ||
        l.metadata?.note?.toLowerCase().includes(q),
    );
  }, [reversedLogs, searchQuery]);

  // Every image/video attached to this case, in display order — used by the
  // gallery lightbox so prev/next navigates across all media.
  const galleryItems = useMemo(() => {
    return allAttachments
      .map((a) => {
        const kind = getFileType({
          url: a.url,
          name: a.name,
          mimeType: a.mimeType,
        });
        if (kind !== "image" && kind !== "video") return null;
        return {
          id: a.id,
          url: a.url,
          name: a.name,
          type: kind as "image" | "video",
        };
      })
      .filter(
        (
          x,
        ): x is {
          id: string;
          url: string;
          name: string;
          type: "image" | "video";
        } => !!x,
      );
  }, [allAttachments]);

  const updateField = (field: string, value: string | undefined) => {
    updateCase({ ...caseData, [field]: value });
  };

  const handleVehicleStatusChange = useCallback(
    async (targetVehicle: Vehicle, newStatus: string) => {
      if (!caseData) return;
      if ((targetVehicle.status || null) === newStatus) return;
      const result = await changeVehicleStatus({
        vehicleId: targetVehicle.id,
        newStatus,
        reason: "Manual status update from case detail",
        caseId: caseData.id,
        caseNumber: caseData.caseNumber,
      });
      if (result.ok) {
        sonnerToast.success(
          `${targetVehicle.type} ${targetVehicle.unitNumber} status set to ${newStatus}`,
        );
      } else if (result.conflict) {
        sonnerToast.error(
          "Vehicle status changed by someone else. Review the current status and try again.",
        );
      } else {
        sonnerToast.error("Failed to update vehicle status. Please try again.");
      }
    },
    [caseData, changeVehicleStatus],
  );

  const handleCaseStatusChange = useCallback(
    async (val: string) => {
      if (!caseData) return;
      const ok = await updateCaseStatus(caseData.id, val);
      if (!ok) {
        sonnerToast.error("Could not update case status. Please try again.");
        return;
      }
      const newStatus = state.statuses.find((s) => s.id === val);
      if (!newStatus?.isFinal) return;
      if (!state.autoStatusSync.enabled) return;
      const updatedCase = { ...caseData, statusId: val };
      const eligibility = evaluateReleaseEligibility({
        caseItem: updatedCase,
        cases: state.cases.map((c) => (c.id === caseData.id ? updatedCase : c)),
        vehicles: state.vehicles,
        statuses: state.statuses,
        config: state.autoStatusSync,
        vehicleStatuses: state.dropdowns.vehicleStatuses,
      });
      const targetVehicle = state.vehicles.find((v) => v.id === caseData.vehicleId);
      if (targetVehicle && (eligibility.offer || eligibility.blockers.length > 0)) {
        setReleasePrompt({
          offer: eligibility.offer,
          releaseStatus: eligibility.releaseStatus,
          blockers: eligibility.blockers,
          reason: eligibility.reason,
          vehicleId: targetVehicle.id,
          vehicleLabel: `${targetVehicle.type} ${targetVehicle.unitNumber}`,
          previousStatus: targetVehicle.status ?? null,
        });
      }
    },
    [caseData, state.statuses, state.autoStatusSync, state.vehicles, state.dropdowns.vehicleStatuses, updateCaseStatus],
  );

  const confirmRelease = useCallback(async () => {
    if (!releasePrompt || !caseData || !releasePrompt.offer || !releasePrompt.releaseStatus) return;
    if (releasing) return;
    setReleasing(true);
    const result = await changeVehicleStatus({
      vehicleId: releasePrompt.vehicleId,
      newStatus: releasePrompt.releaseStatus,
      reason: `Case ${caseData.caseNumber} resolved — vehicle released by dispatcher`,
      caseId: caseData.id,
      caseNumber: caseData.caseNumber,
      expectedStatus: releasePrompt.previousStatus,
    });
    setReleasing(false);
    if (result.ok) {
      sonnerToast.success(
        `${releasePrompt.vehicleLabel} status set to ${releasePrompt.releaseStatus}`,
      );
      setReleasePrompt(null);
    } else if (result.conflict) {
      sonnerToast.error(
        "Vehicle status changed by someone else. Review the current status and try again.",
      );
      setReleasePrompt(null);
    } else {
      sonnerToast.error("Failed to update vehicle status. Save was not applied.");
    }
  }, [releasePrompt, caseData, releasing, changeVehicleStatus]);

  const resizeComposer = useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, []);

  const getPreviewUrl = useCallback((file: File) => {
    const key = `${file.name}-${file.size}-${file.lastModified}`;
    if (!previewUrlRef.current[key]) {
      previewUrlRef.current[key] = URL.createObjectURL(file);
    }
    return previewUrlRef.current[key];
  }, []);

  const clearPendingComposer = useCallback(() => {
    Object.values(previewUrlRef.current).forEach((url) =>
      URL.revokeObjectURL(url),
    );
    previewUrlRef.current = {};
    setPendingFiles([]);
    setCaption("");
    setSuggest(null);
  }, []);

  const handleNote = () => {
    if (!note.trim()) return;
    addNote(caseData.id, note.trim(), replyToId || undefined);
    setNote("");
    setReplyToId(null);
  };

  const parseMoneyInput = (v: string) => (v.trim() === "" ? undefined : Number(v));

  const handlePayment = async () => {
    const amount = parseFloat(payAmount);
    if (!amount || !payMethod) return;
    const originalAmount = payOriginalAmount ? parseFloat(payOriginalAmount) : undefined;
    const paidAmount = payPaidAmount ? parseFloat(payPaidAmount) : undefined;
    const created = await addPayment({
      caseId: caseData.id,
      amount,
      method: payMethod,
      originalAmount,
      paidAmount,
      savingsReason: paySavingsReason.trim() || undefined,
    });
    if (created?.id) {
      setPaymentBreakdown(created.id, {
        parts: parseMoneyInput(payParts),
        labor: parseMoneyInput(payLabor),
        towing: parseMoneyInput(payTowing),
        other: parseMoneyInput(payOther),
      });
    }
    setPayAmount("");
    setPayMethod("");
    setPayOriginalAmount("");
    setPayPaidAmount("");
    setPaySavingsReason("");
    setPayParts("");
    setPayLabor("");
    setPayTowing("");
    setPayOther("");
    setShowPayment(false);
  };

  const handleEditPayment = (p: (typeof payments)[0]) => {
    const amount = parseFloat(editPayAmount);
    if (!amount || !editPayMethod) return;
    const originalAmount = editPayOriginalAmount ? parseFloat(editPayOriginalAmount) : undefined;
    const paidAmount = editPayPaidAmount ? parseFloat(editPayPaidAmount) : undefined;
    updatePayment({
      ...p,
      amount,
      method: editPayMethod,
      originalAmount,
      paidAmount,
      savingsReason: editPaySavingsReason.trim() || undefined,
    });
    setPaymentBreakdown(p.id, {
      parts: parseMoneyInput(editPayParts),
      labor: parseMoneyInput(editPayLabor),
      towing: parseMoneyInput(editPayTowing),
      other: parseMoneyInput(editPayOther),
    });
    setEditingPaymentId(null);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    setPendingFiles((prev) => [...prev, ...Array.from(files)]);
    if (!caption) setCaption("");
    e.target.value = "";
  };

  // Telegram-style upload: one bubble with N attachments, instant preview,
  // background upload that inserts one row per file into Supabase `attachments`
  // (single source of truth) + ONE grouped activity log with attachmentIds.
  const handleUploadFiles = async (
    directFiles?: File[],
    directCaption?: string,
  ) => {
    const files =
      directFiles && directFiles.length > 0 ? directFiles : pendingFiles;
    if (!pendingFiles.length && !directFiles?.length) return;
    if (files.length === 0) return;
    const cap = (directCaption ?? caption).trim();
    if (!directFiles) clearPendingComposer();

    // 1) Pre-generate ids + object-URL previews. Same id is used for the DB row.
    const optimistic = files.map((f) => {
      const aid = uuidv4();
      const url = URL.createObjectURL(f);
      const mime = f.type || "";
      const kind: "image" | "video" | "file" = mime.startsWith("image/")
        ? "image"
        : mime.startsWith("video/")
          ? "video"
          : "file";
      return {
        id: aid,
        file: f,
        name: f.name,
        url,
        type: kind,
        mimeType: mime,
      };
    });

    // 2) Show optimistic previews immediately + create ONE grouped log referencing the ids.
    setOptimisticAtts((prev) => {
      const next = { ...prev };
      optimistic.forEach((o) => {
        next[o.id] = {
          url: o.url,
          name: o.name,
          mimeType: o.mimeType,
          type: o.type,
          status: "uploading",
        };
      });
      return next;
    });
    const ids = optimistic.map((o) => o.id);
    // Create ONE grouped activity log via context (handles local + DB insert).
    addAttachmentGroup(
      caseData.id,
      optimistic.map(
        (o) =>
          ({
            id: o.id,
            name: o.name,
            url: o.url,
            type: o.type,
            mimeType: o.mimeType,
          }) as any,
      ),
      cap,
    );

    // 3) Upload + insert one attachment row per file in parallel.
    await Promise.all(
      optimistic.map(async (o) => {
        try {
          const u = await uploadFile("cases", caseData.id, o.file);
          const { error } = await supabase.from("attachments").insert({
            id: o.id,
            entity_type: "case",
            entity_id: caseData.id,
            name: u.name,
            url: u.url,
            storage_path: u.path,
            file_type: u.type,
            description: cap || null,
          });
          if (error) throw error;
          setTimeout(() => URL.revokeObjectURL(o.url), 1000);
        } catch (err) {
          console.error("Case upload failed", err);
          setOptimisticAtts((prev) => ({
            ...prev,
            [o.id]: { ...prev[o.id], status: "error" },
          }));
        }
      }),
    );

    // 4) Refetch DB attachments → optimistic entries are dropped (DB wins by id).
    await refetchAttachments();
    setOptimisticAtts((prev) => {
      const next = { ...prev };
      ids.forEach((i) => {
        // Keep successful uploads as "done" so the bubble never unmounts;
        // DB rows take precedence by id once they arrive.
        if (next[i] && next[i].status !== "error") next[i] = { ...next[i], status: "done" };
      });
      return next;
    });
  };

  // Drag & drop handlers — open mini composer instead of auto-uploading.
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) {
      setPendingFiles((prev) => [...prev, ...files]);
      setCaption((prev) => prev || note.trim());
    }
  };
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.types.includes("Files")) setIsDragging(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setIsDragging(false);
  };

  // Paste image into note input -> open mini composer (use note as initial caption).
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const files = items
      .filter((i) => i.kind === "file" && i.type.startsWith("image/"))
      .map((i) => i.getAsFile())
      .filter((f): f is File => !!f);
    if (files.length > 0) {
      e.preventDefault();
      setPendingFiles((prev) => [...prev, ...files]);
      setCaption((prev) => prev || note.trim());
    }
  };

  // Ctrl+Space → fetch suggestions for word under caret in given input.
  const handleSuggestKey = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    target: "note" | "caption",
  ) => {
    if (!(e.ctrlKey || e.metaKey) || e.code !== "Space") return;
    e.preventDefault();
    const el = e.currentTarget;
    const { word, start, end } = getWordAtCaret(el);
    const items = suggestWord(word);
    if (items.length === 0) {
      setSuggest(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    const caret = el.selectionStart ?? end;
    const lines = el.value.slice(0, caret).split("\n");
    const currentLine = lines[lines.length - 1] || "";
    const style = window.getComputedStyle(el);
    const fontSize = Number.parseFloat(style.fontSize || "16") || 16;
    const lineHeight =
      Number.parseFloat(style.lineHeight || `${fontSize * 1.4}`) ||
      fontSize * 1.4;
    const approxCharWidth = fontSize * 0.55;
    setSuggest({
      x: Math.min(
        rect.right - 180,
        rect.left + 12 + currentLine.length * approxCharWidth,
      ),
      y: Math.min(
        window.innerHeight - 12,
        rect.top + 12 + (lines.length - 1) * lineHeight + 28,
      ),
      word,
      range: [start, end],
      target,
      items,
    });
  };

  const applySuggestion = (s: string) => {
    if (!suggest) return;
    const { range, target } = suggest;
    if (target === "note") {
      setNote((prev) => prev.slice(0, range[0]) + s + prev.slice(range[1]));
    } else {
      setCaption((prev) => prev.slice(0, range[0]) + s + prev.slice(range[1]));
    }
    setSuggest(null);
  };

  const handleAddServiceStop = () => {
    if (!stopShopName.trim() || !stopAddress.trim()) return;
    addServiceStop(caseData.id, {
      shopName: stopShopName.trim(),
      address: stopAddress.trim(),
      phone: stopPhone.trim() || undefined,
      note: stopNote.trim() || undefined,
    });
    setStopShopName("");
    setStopAddress("");
    setStopPhone("");
    setStopNote("");
    setShowServiceStop(false);
  };

  const scrollToMessage = useCallback((logId: string) => {
    const el = document.getElementById(`msg-${logId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("ring-2", "ring-primary/40");
      setTimeout(() => el.classList.remove("ring-2", "ring-primary/40"), 2000);
    }
  }, []);

  // Cross-reference payments with activity logs to get actor attribution
  const paymentActorMap = useMemo(() => {
    const map: Record<string, { actorName: string }> = {};
    logs.forEach(log => {
      if (log.metadata?.paymentId) {
        const actorName = log.actorSnapshot?.displayName;
        if (actorName) {
          map[log.metadata.paymentId] = { actorName };
        }
      }
    });
    return map;
  }, [logs]);

  const totalPayments = payments.reduce((sum, p) => sum + p.amount, 0);
  const replyToLog = replyToId ? logs.find((l) => l.id === replyToId) : null;

  if (!caseData)
    return (
      <div className="p-8 text-center text-muted-foreground">
        Case not found
      </div>
    );

  const categoryOptions = categories.includes(caseData.category)
    ? categories
    : [caseData.category, ...categories];

  const partyOptions =
    caseData.responsibleParty && !parties.includes(caseData.responsibleParty)
      ? [caseData.responsibleParty, ...parties]
      : parties;

  return (
    <div
      className="max-w-6xl mx-auto animate-fade-in lg:flex lg:flex-col lg:min-h-0 [@media(min-width:1024px)_and_(min-height:820px)]:h-[calc(100dvh-7.5rem)] [@media(min-width:1024px)_and_(min-height:820px)]:overflow-hidden"
    >
      {lightbox && (
        <LightboxGallery
          items={lightbox.items}
          startIndex={lightbox.startIndex}
          onClose={() => setLightbox(null)}
        />
      )}      <div className="flex items-center justify-between mb-4 shrink-0">
        <button
          onClick={() => navigate("/cases")}
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" /> <span className="hidden sm:inline">Back to Cases</span>
        </button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowEditCase(true)}
          className="text-muted-foreground hover:text-foreground ml-auto mr-1"
        >
          <Pencil className="h-3.5 w-3.5 mr-1" /> <span className="hidden sm:inline">Edit Info</span>
        </Button>
        <CaseFormDialog open={showEditCase} onOpenChange={setShowEditCase} editCase={caseData} />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowDeleteCase(true)}
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="h-3.5 w-3.5 mr-1" /> <span className="hidden sm:inline">Delete Case</span>
        </Button>
      </div>

      {showDeleteCase && (
        <div
          className="fixed inset-0 z-[100] bg-background/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowDeleteCase(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="surface-1 border border-border rounded-lg p-5 max-w-sm w-full shadow-xl"
          >
            <div className="flex items-center gap-2 mb-2">
              <AlertTriangle className="h-4 w-4 text-destructive" />
              <h3 className="text-base font-semibold">Delete this case?</h3>
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              Case{" "}
              <span className="font-mono text-foreground">
                {caseData.caseNumber}
              </span>{" "}
              and all its activity, payments, and attachments will be
              permanently removed.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowDeleteCase(false)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  deleteCase(caseData.id);
                  navigate("/cases");
                }}
              >
                Delete
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Redesigned Case Header ── */}
      <div className="mb-6 shrink-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground mb-1.5">
          <InlineEdit
            value={caseData.caseNumber}
            onSave={(v) => updateField("caseNumber", v)}
            className="font-mono font-semibold text-foreground"
          />
          <span className="text-border">·</span>
          {vehicle ? (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>
                {vehicle.type}{" "}
                <span className="font-mono font-semibold text-foreground">
                  {vehicle.unitNumber}
                </span>
              </span>
              <VehicleStatusSelect
                vehicle={vehicle}
                statuses={vehicleStatuses}
                onChange={handleVehicleStatusChange}
              />
              {linkedVehicle && (
                <span className="flex flex-wrap items-center gap-1">
                  <span className="text-xs text-muted-foreground">
                    + {linkedVehicle.type}{" "}
                    <span className="font-mono font-semibold text-foreground">
                      {linkedVehicle.unitNumber}
                    </span>
                  </span>
                  <VehicleStatusSelect
                    vehicle={linkedVehicle}
                    statuses={vehicleStatuses}
                    onChange={handleVehicleStatusChange}
                  />
                </span>
              )}
              {vehicle.model && (
                <span className="text-foreground/80">· {vehicle.model}</span>
              )}
              {vehicle.year && (
                <span className="text-foreground/80">· {vehicle.year}</span>
              )}
              {vehicle.vin && (
                <button
                  type="button"
                  title="Click to copy VIN"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(vehicle.vin!);
                      sonnerToast.success("VIN copied", { description: vehicle.vin });
                    } catch {
                      sonnerToast.error("Couldn't copy VIN");
                    }
                  }}
                  className="group inline-flex items-center gap-1 rounded px-1 font-mono text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                >
                  · VIN {vehicle.vin}
                  <CopyIcon className="h-3 w-3 text-muted-foreground/60 transition-colors" />
                </button>
              )}
            </span>
          ) : (
            "—"
          )}
          <span className="text-border">·</span>
          <InlineEdit
            value={caseData.driverName}
            onSave={(v) => updateField("driverName", v)}
            className="font-medium text-foreground"
          />
          <span className="text-border">·</span>
          <button
            onClick={() =>
              company && navigate(`/companies?company=${company.id}`)
            }
            className="font-medium text-primary hover:underline cursor-pointer"
          >
            {company?.name || "—"}
          </button>
          <span className="text-border">·</span>
          <Select
            value={caseData.statusId}
            onValueChange={(val) => void handleCaseStatusChange(val)}
          >
            <SelectTrigger
              aria-label="Change status"
              className="h-auto w-auto inline-flex gap-0 rounded-md border-0 bg-transparent p-0 shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&>svg:last-child]:hidden"
            >
              <span className="inline-flex items-center gap-1 hover:opacity-90 transition-opacity">
                {status && (
                  <StatusBadge name={status.name} color={status.color} size="md" />
                )}
                <StatusChevron className="h-3.5 w-3.5 text-muted-foreground" />
              </span>
            </SelectTrigger>
            <SelectContent>
              {state.statuses
                .sort((a, b) => a.order - b.order)
                .map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    <span className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: s.color }}
                      />
                      {s.name}
                    </span>
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
        <h1 className="text-2xl font-bold tracking-tight leading-tight">
          <InlineEdit
            value={caseData.issueDescription}
            onSave={(v) => updateField("issueDescription", v)}
          />
        </h1>
      </div>

      {/* Segmented view switch — mobile/tablet only */}
      <div
        role="group"
        aria-label="Case sections"
        className="flex lg:hidden p-1 bg-secondary/50 rounded-xl border border-border/60 mb-4"
      >
        {(
          [
            { id: "activity" as const, label: `Activity & Dispatch (${logs.length})` },
            { id: "details" as const, label: "Details, Stops & Costs" },
          ]
        ).map((tab) => {
          const active = mobileView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMobileView(tab.id)}
              aria-pressed={active}
              className={`relative flex-1 py-1.5 text-xs font-medium rounded-lg transition-colors duration-150 ${
                active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="case-mobile-view"
                  transition={{ type: "spring", stiffness: 280, damping: 26 }}
                  className="absolute inset-0 rounded-lg bg-background border border-border/60 shadow-sm"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 items-start lg:items-stretch lg:flex-1 lg:min-h-0">
        {/* Left: Info + Payments + Service Stops + Attachments */}
        <div
          className={`lg:col-span-1 flex-col gap-4 transition-colors duration-200 ease-out lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pr-1 ${
            mobileView === "details" ? "flex" : "hidden"
          } lg:flex`}
        >
          <div className="surface-1 rounded-xl border border-border/60 p-5">
            <h3 className="text-xs font-semibold text-muted-foreground mb-3">
              Details
            </h3>
            {vehicle && (
              <div className="mb-3 space-y-1.5 rounded-lg border border-border/60 bg-muted/10 p-2.5">
                <p className="text-[11px] font-semibold text-muted-foreground">
                  PM &amp; DOT reminders
                </p>
                <ServiceRemindersPanel vehicle={vehicle} caseId={caseData.id} compact />
                {(state.caseWorkScopes[caseData.id]?.includePm ||
                  state.caseWorkScopes[caseData.id]?.includeDot) && (
                  <p className="text-[11px] text-muted-foreground">
                    Case work scope:{" "}
                    {[
                      state.caseWorkScopes[caseData.id]?.includePm ? "PM service" : null,
                      state.caseWorkScopes[caseData.id]?.includeDot
                        ? "Annual DOT inspection"
                        : null,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                )}
              </div>
            )}
            <div className="space-y-2.5">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Company</span>
                <InlineSelectEdit
                  value={caseData.companyId}
                  options={state.companies.map((c) => ({
                    id: c.id,
                    label: c.name,
                  }))}
                  onSave={(v) => updateField("companyId", v)}
                  renderValue={
                    <span className="font-medium">{company?.name || "—"}</span>
                  }
                />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Vehicle</span>
                <InlineSelectEdit
                  value={caseData.vehicleId}
                  options={state.vehicles
                    .filter((v) => v.companyId === caseData.companyId)
                    .map((v) => ({
                      id: v.id,
                      label: `${v.type} — ${v.unitNumber}`,
                    }))}
                  onSave={(v) => {
                    updateField("vehicleId", v);
                    const selectedVehicle = state.vehicles.find(
                      (vh) => vh.id === v,
                    );
                    if (selectedVehicle?.assignedDriver) {
                      updateCase({
                        ...caseData,
                        vehicleId: v,
                        driverName: selectedVehicle.assignedDriver,
                      });
                    }
                  }}
                  renderValue={
                    <span className="font-medium">
                      {vehicle
                        ? `${vehicle.type} — ${vehicle.unitNumber}`
                        : "—"}
                    </span>
                  }
                />
              </div>
              {vehicle && (
                <div className="flex items-center justify-between gap-2 pl-2 text-sm">
                  <span className="text-xs text-muted-foreground">Status</span>
                  <VehicleStatusSelect
                    vehicle={vehicle}
                    statuses={vehicleStatuses}
                    onChange={handleVehicleStatusChange}
                  />
                </div>
              )}
              {linkedVehicle && (
                <div className="flex items-center justify-between gap-2 pl-2 text-sm">
                  <span className="flex min-w-0 items-center gap-1 truncate text-xs text-muted-foreground">
                    <span>+ {linkedVehicle.type}</span>
                    <span className="truncate font-mono font-semibold text-foreground">
                      {linkedVehicle.unitNumber}
                    </span>
                  </span>
                  <VehicleStatusSelect
                    vehicle={linkedVehicle}
                    statuses={vehicleStatuses}
                    onChange={handleVehicleStatusChange}
                  />
                </div>
              )}
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Driver</span>
                <InlineEdit
                  value={caseData.driverName}
                  onSave={(v) => updateField("driverName", v)}
                  className="font-medium text-right"
                />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Category</span>
                <InlineSelectEdit
                  value={caseData.category}
                  options={categoryOptions.map((c) => ({ id: c, label: c }))}
                  onSave={(v) => updateField("category", v)}
                  renderValue={
                    <span className="font-medium">{caseData.category}</span>
                  }
                />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Agent</span>
                <InlineSelectEdit
                  value={caseData.agentId || ""}
                  options={companyUsers.map((u) => ({
                    id: u.id,
                    label: u.name,
                  }))}
                  onSave={(v) => updateField("agentId", v || undefined)}
                  renderValue={
                    <span className="font-medium">{agent?.name || "—"}</span>
                  }
                />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Responsible</span>
                <InlineSelectEdit
                  value={caseData.responsibleParty || ""}
                  options={partyOptions.map((r) => ({ id: r, label: r }))}
                  onSave={(v) => {
                    updateField("responsibleParty", v || undefined);
                    // Clear resolution method if no longer allowed for new party
                    const allowed = state.partyMethodMap?.[v] || [];
                    if (
                      caseData.resolutionMethodId &&
                      allowed.length > 0 &&
                      !allowed.includes(caseData.resolutionMethodId)
                    ) {
                      updateField("resolutionMethodId", undefined);
                    }
                  }}
                  renderValue={
                    <span className="font-medium">
                      {caseData.responsibleParty || "—"}
                    </span>
                  }
                />
              </div>
              {(() => {
                const allowed = caseData.responsibleParty
                  ? state.partyMethodMap?.[caseData.responsibleParty] || []
                  : [];
                const methodOpts =
                  allowed.length > 0
                    ? state.resolutionMethods.filter((m) =>
                        allowed.includes(m.id),
                      )
                    : state.resolutionMethods;
                const currentMethod = state.resolutionMethods.find(
                  (m) => m.id === caseData.resolutionMethodId,
                );
                const currentOutcome = state.operationalOutcomes.find(
                  (o) => o.id === caseData.operationalOutcomeId,
                );
                return (
                  <>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Resolution</span>
                      <InlineSelectEdit
                        value={caseData.resolutionMethodId || ""}
                        options={methodOpts.map((m) => ({
                          id: m.id,
                          label: m.name,
                        }))}
                        onSave={(v) =>
                          updateField("resolutionMethodId", v || undefined)
                        }
                        renderValue={
                          <span className="font-medium">
                            {currentMethod?.name || "—"}
                          </span>
                        }
                      />
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Outcome</span>
                      <InlineSelectEdit
                        value={caseData.operationalOutcomeId || ""}
                        options={state.operationalOutcomes.map((o) => ({
                          id: o.id,
                          label: o.name,
                        }))}
                        onSave={(v) =>
                          updateField("operationalOutcomeId", v || undefined)
                        }
                        renderValue={
                          <span className="font-medium">
                            {currentOutcome?.name || "—"}
                          </span>
                        }
                      />
                    </div>
                  </>
                );
              })()}
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Address</span>
                <InlineEdit
                  value={caseData.address || ""}
                  onSave={(v) => updateField("address", v || undefined)}
                  className="font-medium text-right max-w-[60%]"
                />
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Opened</span>
                <span className="font-medium">
                  {format(new Date(caseData.openDate), "MMM d, yyyy h:mm a")}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Closed</span>
                <span className="font-medium">
                  {caseData.doneDate
                    ? format(new Date(caseData.doneDate), "MMM d, yyyy h:mm a")
                    : "—"}
                </span>
              </div>
            </div>
          </div>

          {/* Payments */}
          <div className="surface-1 rounded-xl border border-border/60 p-5">
            <div className="flex items-center justify-between mb-3 gap-2">
              <h3 className="text-xs font-semibold text-muted-foreground">
                Payments
              </h3>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowPayment(!showPayment)}
                  aria-label="Add payment"
                >
                  <DollarSign className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-[11px]"
                  onClick={() => setShowSettlement(true)}
                >
                  <ReceiptText className="h-3 w-3 mr-1" /> Generate Settlement Statement
                </Button>
              </div>
            </div>
            {showPayment && (
              <div className="space-y-2 mb-3 pb-3 border-b border-border">
                <Input
                  type="number"
                  placeholder="Amount"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                />
                <Select value={payMethod} onValueChange={setPayMethod}>
                  <SelectTrigger>
                    <SelectValue placeholder="Method" />
                  </SelectTrigger>
                  <SelectContent>
                    {paymentMethods.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="border-t border-border pt-2 mt-2 space-y-2">
                  <p className="text-[11px] font-semibold text-muted-foreground">Savings Tracking</p>
                  <Input
                    type="number"
                    placeholder="Original amount (e.g. 700)"
                    value={payOriginalAmount}
                    onChange={(e) => setPayOriginalAmount(e.target.value)}
                  />
                  <Input
                    type="number"
                    placeholder="Paid amount (e.g. 600)"
                    value={payPaidAmount}
                    onChange={(e) => setPayPaidAmount(e.target.value)}
                  />
                  {payOriginalAmount && payPaidAmount && (
                    <div className="text-xs font-medium">
                      {(() => {
                        const orig = parseFloat(payOriginalAmount);
                        const paid = parseFloat(payPaidAmount);
                        if (paid > orig) return <span className="text-destructive">Paid cannot exceed original</span>;
                        const saved = orig - paid;
                        return saved > 0
                          ? <span className="text-emerald-500">Savings: ${saved.toFixed(2)}</span>
                          : <span className="text-muted-foreground">No savings</span>;
                      })()}
                    </div>
                  )}
                  <Textarea
                    placeholder="Savings reason (required if savings > 0)"
                    value={paySavingsReason}
                    onChange={(e) => setPaySavingsReason(e.target.value)}
                    className="min-h-[60px] text-sm"
                  />
                </div>
                <div className="border-t border-border pt-2 mt-2 space-y-2">
                  <p className="text-[11px] font-semibold text-muted-foreground">Cost Split</p>
                  <div className="grid grid-cols-2 gap-2">
                    <Input type="number" placeholder="Parts $" value={payParts} onChange={(e) => setPayParts(e.target.value)} />
                    <Input type="number" placeholder="Labor $" value={payLabor} onChange={(e) => setPayLabor(e.target.value)} />
                    <Input type="number" placeholder="Towing $" value={payTowing} onChange={(e) => setPayTowing(e.target.value)} />
                    <Input type="number" placeholder="Other $" value={payOther} onChange={(e) => setPayOther(e.target.value)} />
                  </div>
                  <p className="text-[11px] text-muted-foreground">Optional — appears in client expense reports.</p>
                </div>
                <Button
                  size="sm"
                  onClick={handlePayment}
                  disabled={!payAmount || !payMethod}
                  className="w-full"
                >
                  Add Payment
                </Button>
              </div>
            )}
            {payments.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No payments recorded
              </p>
            ) : (
              <div className="space-y-2">
                {payments.map((p) => {
                  const paidActor = paymentActorMap[p.id];
                  const displayAmount = p.paidAmount ?? p.amount;
                  return (
                  <div key={p.id}>
                    {editingPaymentId === p.id ? (
                      <div className="space-y-2 p-2 rounded bg-accent/30">
                        <Input
                          type="number"
                          value={editPayAmount}
                          onChange={(e) => setEditPayAmount(e.target.value)}
                          className="h-7 text-sm"
                        />
                        <Select
                          value={editPayMethod}
                          onValueChange={setEditPayMethod}
                        >
                          <SelectTrigger className="h-7 text-sm">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(paymentMethods.includes(p.method)
                              ? paymentMethods
                              : [p.method, ...paymentMethods]
                            ).map((m) => (
                              <SelectItem key={m} value={m}>
                                {m}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <div className="border-t border-border pt-2 space-y-2">
                          <p className="text-[11px] font-semibold text-muted-foreground">Savings Tracking</p>
                          <Input
                            type="number"
                            placeholder="Original amount"
                            value={editPayOriginalAmount}
                            onChange={(e) => setEditPayOriginalAmount(e.target.value)}
                            className="h-7 text-sm"
                          />
                          <Input
                            type="number"
                            placeholder="Paid amount"
                            value={editPayPaidAmount}
                            onChange={(e) => setEditPayPaidAmount(e.target.value)}
                            className="h-7 text-sm"
                          />
                          {editPayOriginalAmount && editPayPaidAmount && (
                            <div className="text-xs font-medium">
                              {(() => {
                                const orig = parseFloat(editPayOriginalAmount);
                                const paid = parseFloat(editPayPaidAmount);
                                if (paid > orig) return <span className="text-destructive">Paid cannot exceed original</span>;
                                const saved = orig - paid;
                                return saved > 0
                                  ? <span className="text-emerald-500">Savings: ${saved.toFixed(2)}</span>
                                  : <span className="text-muted-foreground">No savings</span>;
                              })()}
                            </div>
                          )}
                          <Textarea
                            placeholder="Savings reason (required if savings > 0)"
                            value={editPaySavingsReason}
                            onChange={(e) => setEditPaySavingsReason(e.target.value)}
                            className="min-h-[50px] text-sm"
                          />
                        </div>
                                                <div className="border-t border-border pt-2 space-y-2">
                          <p className="text-[11px] font-semibold text-muted-foreground">Cost Split</p>
                          <div className="grid grid-cols-2 gap-2">
                            <Input type="number" placeholder="Parts $" value={editPayParts} onChange={(e) => setEditPayParts(e.target.value)} className="h-7 text-sm" />
                            <Input type="number" placeholder="Labor $" value={editPayLabor} onChange={(e) => setEditPayLabor(e.target.value)} className="h-7 text-sm" />
                            <Input type="number" placeholder="Towing $" value={editPayTowing} onChange={(e) => setEditPayTowing(e.target.value)} className="h-7 text-sm" />
                            <Input type="number" placeholder="Other $" value={editPayOther} onChange={(e) => setEditPayOther(e.target.value)} className="h-7 text-sm" />
                          </div>
                        </div>
                        <div className="flex gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setEditingPaymentId(null)}

                            className="h-6 text-xs"
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => handleEditPayment(p)}
                            className="h-6 text-xs"
                          >
                            Save
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="py-1">
                        {/* Actor attribution */}
                        {paidActor && (
                          <div className="text-[11px] font-medium text-muted-foreground/60 mb-0.5">
                            {paidActor.actorName}
                          </div>
                        )}
                        {/* Primary: paid amount dominant */}
                        <div className="flex items-center justify-between">
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-sm font-semibold">
                              ${displayAmount.toFixed(2)}
                            </span>
                            <span className="text-[11px] text-muted-foreground/50">
                              {p.method}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => {
                                setEditingPaymentId(p.id);
                                setEditPayAmount(String(p.amount));
                                setEditPayMethod(p.method);
                                setEditPayOriginalAmount(p.originalAmount != null ? String(p.originalAmount) : "");
                                setEditPayPaidAmount(p.paidAmount != null ? String(p.paidAmount) : "");
                                setEditPaySavingsReason(p.savingsReason || "");
                                const bd = paymentBreakdowns[p.id];
                                setEditPayParts(bd?.parts != null ? String(bd.parts) : "");
                                setEditPayLabor(bd?.labor != null ? String(bd.labor) : "");
                                setEditPayTowing(bd?.towing != null ? String(bd.towing) : "");
                                setEditPayOther(bd?.other != null ? String(bd.other) : "");
                              }}
                              className="text-muted-foreground hover:text-foreground transition-colors"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              onClick={() => deletePayment(p.id)}
                              className="text-muted-foreground hover:text-destructive transition-colors"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        {/* Secondary: savings/original details — compact */}
                        {p.savingsAmount != null && (
                          <div className="mt-1 flex items-center gap-2 flex-wrap">
                            {p.savingsAmount > 0 ? (
                              <>
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-emerald-500/25 bg-emerald-500/10 text-emerald-500 font-semibold text-[11px]">
                                  SAVED ${p.savingsAmount.toFixed(2)}
                                </span>
                                {p.savingsReason && (
                                  <span className="text-[11px] text-muted-foreground/50 truncate max-w-[180px]">
                                    {p.savingsReason}
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="text-[11px] text-muted-foreground/40 italic">No savings</span>
                            )}
                          </div>
                        )}
                        {p.originalAmount != null && (
                          <div className="text-[11px] text-muted-foreground/40 mt-0.5">
                            Original: ${p.originalAmount.toFixed(2)}
                          </div>
                        )}
                        {(() => {
                          const b = paymentBreakdowns[p.id];
                          if (!b) return null;
                          const bits = [
                            b.parts != null ? `Parts $${Number(b.parts).toFixed(2)}` : null,
                            b.labor != null ? `Labor $${Number(b.labor).toFixed(2)}` : null,
                            b.towing != null ? `Towing $${Number(b.towing).toFixed(2)}` : null,
                            b.other != null ? `Other $${Number(b.other).toFixed(2)}` : null,
                          ].filter(Boolean);
                          if (!bits.length) return null;
                          return (
                            <div className="text-[11px] text-muted-foreground/50 mt-0.5">
                              {bits.join(" · ")}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                </div>
              );
              })}
                <div className="pt-2 border-t border-border flex justify-between text-sm font-semibold">
                  <span>Total</span>
                  <span>${totalPayments.toFixed(2)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Service Stops */}
          <div className="surface-1 rounded-xl border border-border/60 p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground/70">
                Service Stops
              </h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowServiceStop(!showServiceStop)}
              >
                <MapPin className="h-3.5 w-3.5" />
              </Button>
            </div>
            {showServiceStop && (
              <div className="space-y-2 mb-3 pb-3 border-b border-border">
                <Input
                  placeholder="Shop name *"
                  value={stopShopName}
                  onChange={(e) => setStopShopName(e.target.value)}
                />
                <Input
                  placeholder="Address *"
                  value={stopAddress}
                  onChange={(e) => setStopAddress(e.target.value)}
                />
                <Input
                  placeholder="Phone (optional)"
                  value={stopPhone}
                  onChange={(e) => setStopPhone(e.target.value)}
                />
                <Input
                  placeholder="Note (optional)"
                  value={stopNote}
                  onChange={(e) => setStopNote(e.target.value)}
                />
                <Button
                  size="sm"
                  onClick={handleAddServiceStop}
                  disabled={!stopShopName.trim() || !stopAddress.trim()}
                  className="w-full"
                >
                  Add Stop
                </Button>
              </div>
            )}
            {(caseData.serviceStops || []).length === 0 ? (
              <p className="text-xs text-muted-foreground">No service stops</p>
            ) : (
              <div className="space-y-2">
                {caseData.serviceStops.map((s) => (
                  <div
                    key={s.id}
                    className="
                            group
                            relative
                            rounded-xl
                            border border-border/60
                            bg-card
                            px-4 py-3
                            text-sm
                            transition-colors duration-200
                            hover:border-primary/15
                            hover:bg-accent/40
                            space-y-2
                          "
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold tracking-tight text-foreground truncate">
                          {s.shopName}
                        </p>
                      </div>
                      <button
                        onClick={() =>
                          setDeleteStopTarget({ id: s.id, name: s.shopName })
                        }
                        className="text-muted-foreground/60 hover:text-destructive transition-colors"
                        aria-label="Delete service stop"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground/80 break-words">
                      <Linkify>{formatShopAddress(s.address)}</Linkify>
                    </p>
                    {s.phone && (
                      <div className="flex items-center gap-2 text-[12px] text-muted-foreground/75">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-primary/60" />
                        <Linkify>{s.phone}</Linkify>
                      </div>
                    )}
                    {s.note && (
                      <div
                        className="
                            flex items-start gap-2
                            rounded-lg
                            border border-border/60
                            bg-muted/40
                            px-2.5 py-2
                            text-[12px]
                            text-muted-foreground/85
                          "
                      >
                        <StickyNote className="h-3.5 w-3.5 mt-0.5 shrink-0 text-amber-400/70" />
                        {s.note}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Linked Shops (from Shops directory) */}
          <div className="surface-1 rounded-xl border border-border/60 p-5">
            <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
              <h3 className="text-xs font-semibold text-muted-foreground">
                Linked Shops
              </h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowLinkShopModal(true)}
              >
                <Search className="h-3.5 w-3.5 mr-1" /> Add from your shops
              </Button>
            </div>
            <div className="mb-4 space-y-2 border-b border-border pb-4">
              <p className="text-[11px] font-semibold text-muted-foreground">
                Recommended shops
              </p>
              <ShopRecommendations
                caseId={caseData.id}
                companyId={caseData.companyId}
                category={caseData.category}
                incidentLocation={caseData.address}
              />
            </div>
            {(() => {
              const links = state.caseShops.filter(
                (cs) => cs.caseId === caseData.id,
              );
              if (links.length === 0)
                return (
                  <p className="text-xs text-muted-foreground">
                    No linked shops
                  </p>
                );
              return (
                <div className="space-y-2">
                  {links.map((cs) => (
                    <div
                      key={cs.id}
                      className="
                          group
                          relative
                          rounded-xl
                          border border-border/60
                          bg-card
                          px-4 py-3
                          text-sm
                          transition-colors duration-200
                          hover:border-primary/15
                          hover:bg-accent/40
                          space-y-2
                        "
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-medium">{cs.shopNameSnapshot}</p>
                        <button
                          onClick={() =>
                            setUnlinkShopTarget({
                              id: cs.id,
                              name: cs.shopNameSnapshot,
                            })
                          }
                          className="text-muted-foreground/60 hover:text-destructive transition-colors"
                          aria-label="Unlink shop"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {cs.shopAddressSnapshot && (
                        <p className="text-xs text-muted-foreground">
                          <Linkify>
                            {formatShopAddress(cs.shopAddressSnapshot)}
                          </Linkify>
                        </p>
                      )}
                      {cs.shopPhoneSnapshot && (
                        <p className="text-xs text-muted-foreground flex items-center gap-1">
                          <Phone className="h-3 w-3" />
                          <Linkify>{cs.shopPhoneSnapshot}</Linkify>
                        </p>
                      )}
                      <Input
                        defaultValue={cs.note || ""}
                        placeholder="Add note..."
                        onBlur={(e) => {
                          if ((e.target.value || "") !== (cs.note || ""))
                            updateCaseShopNote(cs.id, e.target.value);
                        }}
                        className="
                                mt-1.5
                                h-8
                                rounded-md

                                border border-border/60
                                bg-muted/40

                                px-2.5

                                text-[12px]
                                text-muted-foreground

                                placeholder:text-muted-foreground/35

                                transition-colors duration-200

                                hover:border-border
                                hover:bg-accent/40

                                focus:bg-accent/60
                                focus:text-foreground
                              "
                      />
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>

          <LinkShopModal
            open={showLinkShopModal}
            onOpenChange={setShowLinkShopModal}
            caseId={caseData.id}
            onLink={(sh) => {
              void (async () => {
                const ok = await addCaseShop(caseData.id, sh);
                if (ok) {
                  sonnerToast.success(`${sh.name} assigned to this case`);
                } else {
                  sonnerToast.error("Could not assign shop. Please try again.");
                }
              })();
            }}
          />

          <AlertDialog
            open={!!deleteStopTarget}
            onOpenChange={(o) => !o && setDeleteStopTarget(null)}
          >
            <AlertDialogContent className="border-border">
              <AlertDialogHeader>
                <AlertDialogTitle>Delete service stop?</AlertDialogTitle>
                <AlertDialogDescription>
                  <span className="block font-medium text-foreground">
                    {deleteStopTarget?.name}
                  </span>
                  <span className="block mt-1 text-xs">
                    This action will update activity history.
                  </span>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={() => {
                    if (deleteStopTarget)
                      removeServiceStop(deleteStopTarget.id).catch(() => {});
                    setDeleteStopTarget(null);
                  }}
                >
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <AlertDialog
            open={!!unlinkShopTarget}
            onOpenChange={(o) => !o && setUnlinkShopTarget(null)}
          >
            <AlertDialogContent className="border-border">
              <AlertDialogHeader>
                <AlertDialogTitle>Remove linked shop?</AlertDialogTitle>
                <AlertDialogDescription>
                  <span className="block font-medium text-foreground">
                    {unlinkShopTarget?.name}
                  </span>
                  <span className="block mt-1 text-xs">
                    This action will update activity history.
                  </span>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={() => {
                    if (unlinkShopTarget) removeCaseShop(unlinkShopTarget.id);
                    setUnlinkShopTarget(null);
                  }}
                >
                  Remove
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          {/* Attachments */}
          <div className="surface-1 rounded-xl border border-border/60 p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-muted-foreground">
                Attachments
              </h3>
              {!isFinal && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => fileRef.current?.click()}
                >
                  <Paperclip className="h-3.5 w-3.5" />
                </Button>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="*/*"
                multiple
                className="hidden"
                onChange={handleFileSelect}
              />
            </div>
            {allAttachments.length === 0 ? (
              <p className="text-xs text-muted-foreground">No attachments</p>
            ) : (
              <AttachmentsExpandable>
                <AttachmentsBrowser
                  panelId="attachments-panel"
                  attachments={allAttachments.map((a) => ({
                    id: a.id,
                    url: a.url,
                    name: a.name,
                    mimeType: a.mimeType,
                    status: a.status,
                  }))}
                  onOpenMedia={(attId) => {
                    const idx = galleryItems.findIndex((g) => g.id === attId);
                    setLightbox({
                      items: galleryItems.map((g) => ({
                        url: g.url,
                        type: g.type,
                        name: g.name,
                      })),
                      startIndex: Math.max(0, idx),
                    });
                  }}
                  onRemove={(attId) => {
                    removeAttachment(attId).catch(() => {});
                  }}
                />
              </AttachmentsExpandable>
            )}
          </div>
        </div>

        {/* Right: Timeline */}
        {/*
          Conversation pane. Mobile keeps a bounded viewport-height chat; short
          laptops get a guaranteed 580px floor instead of a crushed timeline.
        */}
        <div
          className={`lg:col-span-2 transition-colors duration-200 ease-out h-[80dvh] lg:h-full lg:min-h-0 [@media(min-width:1024px)_and_(max-height:819px)]:h-auto [@media(min-width:1024px)_and_(max-height:819px)]:min-h-[580px] ${
            mobileView === "activity" ? "flex" : "hidden"
          } lg:flex`}
        >
          <div
            className={`surface-1 rounded-lg border flex flex-col w-full h-full relative ${isDragging ? "border-primary border-2" : "border-border"}`}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
          >
            {isDragging && (
              <div className="absolute inset-0 z-20 bg-primary/10 backdrop-blur-sm flex items-center justify-center pointer-events-none rounded-lg">
                <div className="bg-card border-2 border-dashed border-primary rounded-lg px-6 py-4 text-sm font-medium text-primary">
                  Drop files to upload
                </div>
              </div>
            )}
            {/* Header with search */}
            <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Activity</h3>
              <div className="flex items-center gap-1">
                {showSearch && (
                  <Input
                    ref={searchInputRef}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setShowSearch(false);
                        setSearchQuery("");
                      }
                    }}
                    placeholder="Search messages..."
                    className="h-7 w-40 text-xs sm:w-48"
                    autoFocus
                  />
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => {
                    setShowSearch(!showSearch);
                    if (showSearch) setSearchQuery("");
                  }}
                >
                  <Search className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* Pinned messages */}
            {pinnedLogs.length > 0 && (
              <div className="px-4 py-2 border-b border-border bg-primary/5 space-y-1">
                <span className="text-[11px] font-semibold text-primary/70 flex items-center gap-1">
                  <Pin className="h-3 w-3" /> Pinned
                </span>
                {pinnedLogs.map((pl) => (
                  <button
                    key={pl.id}
                    onClick={() => scrollToMessage(pl.id)}
                    className="block text-xs text-muted-foreground hover:text-foreground truncate w-full text-left transition-colors"
                  >
                    {pl.message.slice(0, 100)}
                  </button>
                ))}
              </div>
            )}

            {/* Messages */}
            <div
              ref={timelineRef}
              className="flex-1 min-h-0 overflow-y-auto px-2 py-3 space-y-0.5 scroll-smooth"
            >
              {filteredLogs.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">
                  {searchQuery ? "No matches found" : "No activity yet"}
                </p>
              ) : (
                filteredLogs.map((log, index) => {
                  if (
                    log.type === "status_change" ||
                    log.type === "created" ||
                    log.type === "updated" ||
                    log.type === "system"
                  ) {
                    return (
                      <motion.div
                        key={log.id}
                        initial={{ opacity: 0, y: 10, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ duration: 0.22, ease: "easeOut" }}
                      >
                        <SystemLog log={log} />
                      </motion.div>
                    );
                  }
                  if (log.type === "payment" || log.type === "service_stop") {
                    return (
                      <motion.div
                        key={log.id}
                        initial={{ opacity: 0, y: 10, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ duration: 0.22, ease: "easeOut" }}
                      >
                        <MetaBubble
                          log={log}
                          searchQuery={searchQuery}
                          onReply={(log) => setReplyToId(log.id)}
                        />
                      </motion.div>
                    );
                  }
                  const ids =
                    log.attachmentIds && log.attachmentIds.length > 0
                      ? log.attachmentIds
                      : log.attachmentId
                        ? [log.attachmentId]
                        : [];
                  const atts: BubbleAttachment[] = ids
                    .map((aid) => {
                      const a = allAttachments.find((x) => x.id === aid);
                      if (!a) return null;
                      return {
                        id: a.id,
                        url: a.url,
                        name: a.name,
                        mimeType: a.mimeType,
                        status: a.status,
                      } as BubbleAttachment;
                    })
                    .filter(
                      (x: BubbleAttachment | null): x is BubbleAttachment =>
                        x !== null,
                    );
                  // Skip empty bubbles: attachment log with ids but none resolved (loading/race).
                  if (
                    log.type === "attachment" &&
                    ids.length > 0 &&
                    atts.length === 0 &&
                    !log.caption
                  )
                    return null;
                  const replyTo = log.replyToId
                    ? logs.find((l) => l.id === log.replyToId)
                    : null;
                  return (
                    <motion.div
                      key={log.id}
                      initial={{ opacity: 0, y: 10, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.22, ease: "easeOut" }}
                    >
                      <MessageBubble
                        log={log}
                        attachments={atts}
                        replyTo={replyTo}
                        searchQuery={searchQuery}
                        onReply={setReplyToId}
                        onPin={togglePinLog}
                        onDelete={deleteLog}
                        onUpdate={updateLog}
                        onScrollTo={scrollToMessage}
                        isGroupedTop={
                          filteredLogs[index - 1]?.type === log.type
                        }
                        isGroupedBottom={
                          filteredLogs[index + 1]?.type === log.type
                        }
                        onOpenMedia={(attId) => {
                          const idx = galleryItems.findIndex(
                            (g) => g.id === attId,
                          );

                          setLightbox({
                            items: galleryItems.map((g) => ({
                              url: g.url,
                              type: g.type,
                              name: g.name,
                            })),
                            startIndex: Math.max(0, idx),
                          });
                        }}
                      />
                    </motion.div>
                  );
                })
              )}
            </div>

            {/* Mini composer for paste/drag/file-picker — files are NOT sent until user confirms */}
            {pendingFiles.length > 0 && (
              <div className="px-3 py-2 border-t border-border bg-accent/20">
                <div className="flex items-start gap-2 mb-2">
                  <div className="flex flex-wrap gap-1.5 flex-1">
                    {pendingFiles.map((f, i) => (
                      <div
                        key={i}
                        className="rounded border border-border overflow-hidden w-14 h-14 relative"
                      >
                        {f.type.startsWith("image/") ? (
                          <img
                            src={getPreviewUrl(f)}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        ) : f.type.startsWith("video/") ? (
                          <video
                            src={getPreviewUrl(f)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-accent text-[11px] text-muted-foreground p-1 text-center break-all">
                            {f.name.slice(0, 12)}
                          </div>
                        )}
                        <button
                          onClick={() =>
                            setPendingFiles((prev) =>
                              prev.filter((_, idx) => idx !== i),
                            )
                          }
                          className="absolute top-0.5 right-0.5 bg-background/80 rounded p-0.5 text-destructive hover:bg-background"
                          title="Remove"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex gap-2 items-end">
                  <Textarea
                    value={caption}
                    onChange={(e) => {
                      setCaption(e.target.value);
                      resizeComposer(e.currentTarget);
                    }}
                    placeholder="Add a caption (optional)..."
                    className="flex-1 min-h-[40px] max-h-40 resize-none text-sm leading-5"
                    autoFocus
                    spellCheck
                    autoCorrect="on"
                    autoCapitalize="on"
                    lang={detectLang(caption)}
                    rows={1}
                    onFocus={(e) => resizeComposer(e.currentTarget)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.code === "Space") {
                        handleSuggestKey(e, "caption");
                        return;
                      }
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleUploadFiles();
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        clearPendingComposer();
                      }
                    }}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={clearPendingComposer}
                    className="h-10"
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => handleUploadFiles()}
                    className="h-10"
                  >
                    Send
                  </Button>
                </div>
              </div>
            )}

            {/* Input bar */}
            <div className="border-t border-border p-2">
              {replyToLog && (
                <div
                  className="
    mb-2
    group
    relative
    overflow-hidden

    rounded-xl

    border border-primary/10
    bg-gradient-to-r from-primary/[0.08] via-primary/[0.03] to-transparent

    px-3 py-2.5

    backdrop-blur-sm

    transition-colors duration-200
  "
                >
                  {/* left accent */}
                  <div className="absolute left-0 top-0 bottom-0 w-[3px] bg-primary/80" />

                  <div className="flex items-start gap-3">
                    {/* reply icon */}
                    <div
                      className="
        mt-0.5
        flex h-8 w-8 shrink-0 items-center justify-center
        rounded-full
        bg-primary/10
        text-primary
      "
                    >
                      <Reply className="h-4 w-4" />
                    </div>

                    {/* content */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span
                          className="
            text-[11px]
            font-semibold
            tracking-[0.18em]
            text-primary/75
          "
                        >
                          Replying to message
                        </span>
                      </div>

                      <p
                        className="
          truncate
          text-sm
          leading-relaxed
          text-foreground/90
        "
                      >
                        {replyToLog.message}
                      </p>
                    </div>

                    {/* close */}
                    <button
                      onClick={() => setReplyToId(null)}
                      className="
        flex h-8 w-8 shrink-0 items-center justify-center
        rounded-full

        text-muted-foreground

        transition-colors duration-200

        hover:bg-accent/60
        hover:text-foreground
      "
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
              <div className="flex gap-2 items-end">
                <Textarea
                  ref={noteInputRef}
                  placeholder="Add a note..."
                  value={note}
                  onChange={(e) => {
                    setNote(e.target.value);
                    resizeComposer(e.currentTarget);
                  }}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.code === "Space") {
                      handleSuggestKey(e, "note");
                      return;
                    }
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleNote();
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      setReplyToId(null);
                    }
                  }}
                  onPaste={handlePaste}
                  spellCheck
                  autoCorrect="on"
                  autoCapitalize="on"
                  lang={detectLang(note)}
                  rows={1}
                  onFocus={(e) => resizeComposer(e.currentTarget)}
                  className="flex-1 min-h-[40px] max-h-40 resize-none text-sm leading-5"
                />
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => fileRef.current?.click()}
                  title="Attach file"
                >
                  <Paperclip className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  onClick={handleNote}
                  disabled={!note.trim()}
                >
                  <Send className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
      <SettlementStatementDialog
        open={showSettlement}
        onOpenChange={setShowSettlement}
        caseId={caseData.id}
      />

      <AlertDialog
        open={!!releasePrompt}
        onOpenChange={(o) => !o && setReleasePrompt(null)}
      >
        <AlertDialogContent className="border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {releasePrompt?.offer ? "Release vehicle status?" : "Vehicle release blocked"}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                {releasePrompt?.offer && releasePrompt.releaseStatus ? (
                  <p>
                    This case is now final. Mark{" "}
                    <span className="font-medium text-foreground">{releasePrompt.vehicleLabel}</span>{" "}
                    as{" "}
                    <span className="font-medium text-foreground">{releasePrompt.releaseStatus}</span>?
                    Choose “Keep current status” to leave the vehicle unchanged.
                  </p>
                ) : (
                  <>
                    <p>{releasePrompt?.reason || "Another unresolved grounding case affects this unit."}</p>
                    {releasePrompt?.blockers && releasePrompt.blockers.length > 0 && (
                      <p className="flex flex-wrap gap-x-2">
                        Blocking case{releasePrompt.blockers.length === 1 ? "" : "s"}:
                        {releasePrompt.blockers.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            className="font-medium text-primary underline"
                            onClick={() => {
                              setReleasePrompt(null);
                              navigate(`/cases/${b.id}`);
                            }}
                          >
                            Case {b.caseNumber}
                          </button>
                        ))}
                      </p>
                    )}
                    <p>The vehicle status will not be changed automatically.</p>
                  </>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep current status</AlertDialogCancel>
            {releasePrompt?.offer && releasePrompt.releaseStatus && (
              <Button
                size="sm"
                disabled={releasing}
                onClick={() => void confirmRelease()}
              >
                {releasing ? "Saving…" : `Mark vehicle ${releasePrompt.releaseStatus}`}
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {suggest && (
        <SuggestionPopover
          x={suggest.x}
          y={suggest.y}
          suggestions={suggest.items}
          onPick={applySuggestion}
          onClose={() => setSuggest(null)}
        />
      )}
    </div>
  );
}
