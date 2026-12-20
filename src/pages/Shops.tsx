import { useMemo, useState, useEffect } from "react";
import { format } from "date-fns";
import { JsonLd, shopsLocalBusiness } from "@/components/seo/JsonLd";

import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Phone,
  Mail,
  Wrench,
  Activity,
  DollarSign,
  Building2,
  FileText,
  Pin,
  PinOff,
  MapPin,
  type LucideIcon,
} from "lucide-react";

import { useFleet } from "@/store/FleetContext";
import { Link } from "react-router-dom";
import { useFleetExtras, type ShopExtra } from "@/lib/fleetExtras";

import { SHOP_STATUSES, type Shop, type ShopAttachment } from "@/types";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { activationFocus, activationProps, cn } from "@/lib/utils";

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

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { ShopModal } from "@/components/shops/ShopModal";
import { LightboxGallery, type LightboxItem } from "@/components/LightboxGallery";
import { openInNewTab, getFileType, isLegacyUrl, triggerDownload, attachmentAlt } from "@/lib/fileUtils";
import { toast } from "@/hooks/use-toast";

/** Resolve attachment kind regardless of whether `type` is short ('image') or a mime ('image/png'). */
const attachmentKind = (a: ShopAttachment): 'image' | 'video' | 'pdf' | 'other' => {
  if (a?.type === 'image' || a?.type === 'video') return a.type;
  const ft = getFileType({ url: a?.url, name: a?.name, mimeType: a?.mimeType || a?.type });
  return ft;
};

/** Open a non-media shop attachment safely. Legacy blob:/data: URLs from old sessions are dead — warn instead of crashing. */
const openShopFile = (a: ShopAttachment) => {
  if (!a?.url) return;
  if (isLegacyUrl(a.url)) {
    toast({
      title: 'Attachment unavailable',
      description: 'This file was uploaded in a previous session and can no longer be opened. Please re-upload it.',
      variant: 'destructive',
    });
    return;
  }
  const kind = attachmentKind(a);
  if (kind === 'other') triggerDownload(a.url, a.name || 'file');
  else openInNewTab(a.url, a.name);
};

export default function Shops() {
  const { shops, addShop, updateShop, deleteShop, toggleShopPin, dropdowns, state, setShopCompanyPrefs } = useFleet();
  const { shopExtras, setShopExtra } = useFleetExtras();
  const [lightbox, setLightbox] = useState<{ items: LightboxItem[]; startIndex: number } | null>(null);

  const [query, setQuery] = useState("");
  const [selectedState, setSelectedState] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [selectedService, setSelectedService] = useState("all");

  const [modalOpen, setModalOpen] = useState(false);

  const [editingShop, setEditingShop] = useState<Shop | null>(null);

  const [selectedShop, setSelectedShop] = useState<Shop | null>(null);

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedShop(null);
      }
    };

    window.addEventListener("keydown", handleEscape);

    return () => {
      window.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const [deleteTarget, setDeleteTarget] = useState<Shop | null>(null);

  const sorted = useMemo(() => {
    return [...shops].sort((a, b) => {
      // Pinned first, then by created_at DESC within each group
      const aPinned = a.isPinned ? 1 : 0;
      const bPinned = b.isPinned ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [shops]);

  const filtered = useMemo(() => {
    return sorted.filter((shop) => {
      const searchBlob = [
        shop.name,
        shop.city,
        shop.state,
        shop.phone,
        shop.email,
        shop.address,
        shop.status,
        shop.internalNotes,
        shop.discountNotes,
        ...(shop.services || []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesSearch = searchBlob.includes(query.toLowerCase());

      const matchesState =
        selectedState === "all" || shop.state === selectedState;

      const matchesStatus =
        selectedStatus === "all" || shop.status === selectedStatus;

      const matchesService =
        selectedService === "all" ||
        (shop.services || []).includes(selectedService);

      return matchesSearch && matchesState && matchesStatus && matchesService;
    });
  }, [sorted, query, selectedState, selectedStatus, selectedService]);

  // State-filtered average hourly rate — responds to the state dropdown
  const stateFilteredRate = useMemo(() => {
    const stateShops = selectedState === 'all'
      ? shops
      : shops.filter(s => s.state === selectedState);
    // Average only shops that actually saved a labor rate — unrated shops must
    // not be counted in the denominator or the average collapses toward zero.
    const rated = stateShops.filter(
      (s) => s.hourlyRate != null && Number(s.hourlyRate) > 0,
    );
    const total = rated.reduce((acc, s) => acc + Number(s.hourlyRate), 0);
    const count = rated.length;
    const avg = count > 0 ? Math.round(total / count) : 0;
    return { avg, count, state: selectedState };
  }, [shops, selectedState]);

  const totalServices = new Set(shops.flatMap((s) => s.services || [])).size;

  // Any shop that can still be dispatched work (preferred vendors included).
  const activeShops = shops.filter(
    (s) => s.status === "Active" || s.status === "Preferred",
  ).length;

  // Shop usage analytics — count linked cases per shop id (via case_shops)
  const shopUsage = useMemo(() => {
    const map = new Map<string, number>();
    for (const cs of state.caseShops) {
      if (!cs.shopId) continue;
      map.set(cs.shopId, (map.get(cs.shopId) || 0) + 1);
    }
    return map;
  }, [state.caseShops]);
  const selectedShopUsage = selectedShop ? shopUsage.get(selectedShop.id) || 0 : 0;
  const selectedShopExtra = selectedShop ? shopExtras[selectedShop.id] : undefined;

  const saveShopExtra = (patch: Partial<ShopExtra>) => {
    if (!selectedShop) return;
    setShopExtra(selectedShop.id, { ...(shopExtras[selectedShop.id] || {}), ...patch });
  };

  const saveServiceRate = (service: string, raw: string) => {
    if (!selectedShop) return;
    const current = shopExtras[selectedShop.id]?.serviceRates || [];
    const rate = Number(raw);
    const next = raw.trim() === "" || !Number.isFinite(rate) || rate <= 0
      ? current.filter((r) => r.service !== service)
      : [...current.filter((r) => r.service !== service), { service, rate }];
    saveShopExtra({ serviceRates: next });
  };
  const selectedShopCases = useMemo(() => {
    if (!selectedShop) return [];
    return state.caseShops
      .filter((cs) => cs.shopId === selectedShop.id)
      .map((cs) => state.cases.find((c) => c.id === cs.caseId))
      .filter(Boolean) as typeof state.cases;
  }, [selectedShop, state.caseShops, state.cases]);

  return (
    <>
    <div className="max-w-[1400px] mx-auto animate-fade-in">
      {/* HEADER */}

      <div className="flex flex-col sm:flex-row flex-wrap items-start sm:items-center justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Repair Shops</h1>
          <p className="text-sm text-muted-foreground mt-1">Manage repair vendors, pricing, contacts, and service operations.</p>
        </div>
        <Button size="sm" className="shrink-0 whitespace-nowrap" onClick={() => { setEditingShop(null); setModalOpen(true); }}>
          <Plus className="h-4 w-4 mr-1" />
          Add Shop
        </Button>
      </div>

      {/* STATS */}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <SummaryCard icon={Building2} label="Total Shops" value={shops.length} />
        <SummaryCard icon={Activity} label="Active Shops" value={activeShops} />
        <SummaryCard icon={DollarSign} label="Avg Hourly Rate" value={`$${stateFilteredRate.avg}`} description={stateFilteredRate.state === 'all' ? 'Across all shops' : `Based on ${stateFilteredRate.count} shop${stateFilteredRate.count === 1 ? '' : 's'} in ${stateFilteredRate.state}`} />
        <SummaryCard icon={Wrench} label="Total Services" value={totalServices} />
      </div>

      <JsonLd data={shopsLocalBusiness(shops)} />

      {/* FILTERS */}

      <div className="flex gap-2 mb-4 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-none sm:flex-wrap sm:overflow-visible sm:pb-0 sm:mx-0 sm:px-0">
        <div className="relative flex-1 min-w-[180px] sm:min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            aria-label="Search repair shops"
            placeholder="Search shops, contacts, services, notes…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9 h-9"
          />
        </div>
        <Select value={selectedState} onValueChange={setSelectedState}>
          <SelectTrigger className="w-[130px] shrink-0 h-9"><SelectValue placeholder="State" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All States</SelectItem>
            {[...new Set(shops.map((s) => s.state).filter(Boolean))].map((state) => (
              <SelectItem key={state} value={state}>{state}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={selectedStatus} onValueChange={setSelectedStatus}>
          <SelectTrigger className="w-[130px] shrink-0 h-9"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            {SHOP_STATUSES.map((status) => (
              <SelectItem key={status} value={status}>{status}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={selectedService} onValueChange={setSelectedService}>
          <SelectTrigger className="w-[160px] shrink-0 h-9"><SelectValue placeholder="Service" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Services</SelectItem>
            {dropdowns.shopServices.map((service) => (
              <SelectItem key={service} value={service}>{service}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* SERVICE CAPABILITY FILTER — one tap to isolate roadside specialties */}
      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        <span className="text-[11px] text-muted-foreground font-medium mr-1">Capability</span>
        {dropdowns.shopServices.map((service) => {
          const on = selectedService === service;
          const count = shops.filter(s => (s.services || []).includes(service)).length;
          return (
            <button
              key={service}
              type="button"
              onClick={() => setSelectedService(on ? "all" : service)}
              className={cn(
                "text-[11px] px-2 py-1 rounded-full border transition-colors inline-flex items-center gap-1",
                on
                  ? "border-primary bg-primary/10 text-primary font-medium"
                  : "border-border text-muted-foreground hover:text-foreground hover:bg-accent/40",
              )}
              aria-pressed={on}
            >
              {service}
              <span className={cn("tabular-nums", on ? "text-primary/70" : "text-muted-foreground/60")}>{count}</span>
            </button>
          );
        })}
        {selectedService !== "all" && (
          <button
            type="button"
            onClick={() => setSelectedService("all")}
            className="text-[11px] px-2 py-1 rounded-full text-muted-foreground hover:text-foreground underline underline-offset-2"
          >
            Clear
          </button>
        )}
      </div>

      {/* TABLE */}

      <div className="surface-1 rounded-lg border border-border overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Building2 className="h-8 w-8 text-muted-foreground/40 mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">No shops match your filters.</p>
          </div>
        ) : (
          <div className="overflow-x-auto -mx-3 sm:mx-0">
            <table className="w-full min-w-[800px]">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <Th>Shop</Th>
                  <Th>Location</Th>
                  <Th>Contact</Th>
                  <Th>Services</Th>
                  <Th>Notes</Th>
                  <Th>Rate</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((shop) => (
                  <tr
                    key={shop.id}
                    {...activationProps<HTMLTableRowElement>(
                      () => setSelectedShop(shop),
                      `Open ${shop.name} details`,
                    )}
                    onClick={() => setSelectedShop(shop)}
                    className={`group hover:bg-accent/30 transition-colors cursor-pointer ${activationFocus} ${selectedShop?.id === shop.id ? "bg-primary/[0.04]" : ""}`}
                  >
                    {/* SHOP */}
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold whitespace-nowrap">{shop.name}</span>
                      </div>
                    </td>

                    {/* LOCATION */}
                    <td className="px-3 py-2.5 text-sm text-muted-foreground">
                      <div className="flex flex-col">
                        <span>{shop.city || "—"}, {shop.state || "—"}</span>
                        {shop.address && <span className="text-xs text-muted-foreground/70 truncate max-w-[200px]">{shop.address}</span>}
                      </div>
                    </td>

                    {/* CONTACT — compact single-line */}
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">
                      <div className="flex flex-col gap-0.5">
                        <span className="flex items-center gap-1.5">
                          <Phone className="h-3 w-3 shrink-0" />
                          {shop.phone ? (
                            <a
                              href={`tel:${shop.phone.replace(/[^\d+]/g, "")}`}
                              onClick={(e) => e.stopPropagation()}
                              className="hover:text-primary hover:underline"
                            >
                              {shop.phone}
                            </a>
                          ) : <span>—</span>}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Mail className="h-3 w-3 shrink-0" />
                          {shop.email ? (
                            <a
                              href={`mailto:${shop.email}`}
                              onClick={(e) => e.stopPropagation()}
                              className="truncate max-w-[160px] hover:text-primary hover:underline"
                            >
                              {shop.email}
                            </a>
                          ) : <span>—</span>}
                        </span>
                      </div>
                    </td>

                    {/* SERVICES — compact badges */}
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {(shop.services || []).slice(0, 2).map((service) => (
                          <span key={service} className="text-[11px] px-1.5 py-0.5 rounded border border-primary/10 bg-primary/10 text-primary whitespace-nowrap">{service}</span>
                        ))}
                        {(shop.services || []).length > 2 && (
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">+{(shop.services || []).length - 2}</span>
                        )}
                        {(shop.services || []).length === 0 && (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </div>
                    </td>

                    {/* NOTES — single-line truncate */}
                    <td className="px-3 py-2.5">
                      <p className="text-xs text-muted-foreground truncate max-w-[200px]">
                        {shop.internalNotes || shop.discountNotes || "—"}
                      </p>
                    </td>

                    {/* RATE */}
                    <td className="px-3 py-2.5 text-sm font-semibold tabular-nums">
                      ${shop.hourlyRate || 0}/hr
                    </td>

                    {/* STATUS */}
                    <td className="px-3 py-2.5">
                      <span className={`text-[11px] px-2 py-0.5 rounded-md border font-medium ${
                        shop.status === "Active"
                          ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:text-emerald-400"
                          : shop.status === "Preferred"
                            ? "bg-primary/10 text-primary border-primary/20"
                            : shop.status === "Blocked"
                              ? "bg-destructive/10 text-destructive border-destructive/20"
                              : "bg-muted text-muted-foreground border-border"
                      }`}>
                        {shop.status}
                      </span>
                    </td>

                    {/* ACTIONS */}
                    <td className="px-3 py-2.5">
                      <div className="flex items-center justify-end gap-0.5">
                        <button
                          onClick={(e) => { e.stopPropagation(); toggleShopPin(shop.id); }}
                          className={`p-1 transition-colors ${
                            shop.isPinned
                              ? "text-primary/70 hover:text-primary"
                              : "text-muted-foreground/60 hover:text-foreground"
                          }`}
                          title={shop.isPinned ? "Unpin shop" : "Pin shop"}
                          aria-label={`${shop.isPinned ? "Unpin" : "Pin"} ${shop.name}`}
                        >
                          {shop.isPinned ? <Pin className="h-3.5 w-3.5 fill-primary/70" /> : <PinOff className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setEditingShop(shop); setModalOpen(true); }}
                          className="text-muted-foreground/60 hover:text-foreground p-1 transition-colors"
                          title="Edit"
                          aria-label={`Edit ${shop.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setDeleteTarget(shop); }}
                          className="text-muted-foreground/60 hover:text-destructive p-1 transition-colors"
                          title="Delete"
                          aria-label={`Delete ${shop.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </div>

      {/* RIGHT PANEL */}

      {selectedShop && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm"
          onClick={() => setSelectedShop(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="
        h-screen
        w-full sm:w-[760px]
        max-w-full
        overflow-y-auto
        border-l
        border-border
        bg-background
        shadow-2xl
      "
          >
            {/* HEADER */}
            <div className="border-b border-border px-5 py-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate text-lg sm:text-xl font-semibold tracking-tight text-foreground">
                      {selectedShop.name}
                    </h2>
                    <span className={`shrink-0 text-[11px] px-2 py-0.5 rounded-full border font-medium ${
                      selectedShop.status === "Active"
                        ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                        : selectedShop.status === "Preferred"
                          ? "bg-blue-500/10 text-blue-500 border-blue-500/20"
                          : selectedShop.status === "Blocked"
                            ? "bg-red-500/10 text-red-500 border-red-500/20"
                            : "bg-muted text-muted-foreground border-border"
                    }`}>{selectedShop.status}</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {selectedShop.city}{selectedShop.city && selectedShop.state ? ', ' : ''}{selectedShop.state || ''}
                  </p>
                  {/* Attribution */}
                  {(selectedShop.createdBy || selectedShop.updatedBy) && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground/50">
                      {selectedShop.createdBy && (
                        <span>
                          Created by <span className="text-muted-foreground/70 font-medium">{selectedShop.createdBy.displayName}</span>
                          {selectedShop.createdAt && <> • {format(new Date(selectedShop.createdAt), 'MMM d, yyyy')}</>}
                        </span>
                      )}
                      {selectedShop.updatedBy && (
                        <span>
                          Edited by <span className="text-muted-foreground/70 font-medium">{selectedShop.updatedBy.displayName}</span>
                          {selectedShop.updatedAt && <> • {format(new Date(selectedShop.updatedAt), 'MMM d, yyyy')}</>}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => { setEditingShop(selectedShop); setSelectedShop(null); setModalOpen(true); }}
                    className="inline-flex items-center justify-center h-8 px-2.5 rounded-md border border-border text-xs font-medium text-foreground hover:bg-accent transition-colors"
                    title="Edit"
                  >
                    <Pencil className="h-3.5 w-3.5 mr-1" />
                    Edit
                  </button>
                  <button
                    onClick={() => { setDeleteTarget(selectedShop); setSelectedShop(null); }}
                    className="inline-flex items-center justify-center h-8 px-2.5 rounded-md border border-red-500/20 text-xs font-medium text-red-400 hover:bg-red-500/10 transition-colors"
                    title="Delete"
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1" />
                    Delete
                  </button>
                  <button
                    onClick={() => setSelectedShop(null)}
                    className="inline-flex items-center justify-center h-8 w-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                    title="Close"
                  >
                    <span className="text-lg leading-none">✕</span>
                  </button>
                </div>
              </div>
            </div>

            {/* CONTENT */}
            <div className="p-4 sm:p-5 space-y-3">
              {/* OVERVIEW — Status + Rate side by side */}
              <div className="surface-1 border border-border rounded-lg p-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-[11px] text-muted-foreground font-medium mb-2">Status</p>
                    <Select
                      value={selectedShop.status}
                      onValueChange={(value) => {
                        const updated: Shop = { ...selectedShop, status: value as Shop["status"] };
                        updateShop(updated);
                        setSelectedShop(updated);
                      }}
                    >
                      <SelectTrigger className="h-9 w-full text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Active">Active</SelectItem>
                        <SelectItem value="Inactive">Inactive</SelectItem>
                        <SelectItem value="Preferred">Preferred</SelectItem>
                        <SelectItem value="Blocked">Blocked</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground font-medium mb-1">Hourly Rate</p>
                    <p className="text-xl sm:text-2xl font-semibold tabular-nums">${selectedShop.hourlyRate || 0}<span className="text-sm font-normal text-muted-foreground">/hr</span></p>
                  </div>
                </div>
              </div>

              {/* CONTACT & LOCATION */}
              <div className="surface-1 border border-border rounded-lg p-4">
                <p className="text-[11px] text-muted-foreground font-medium mb-3">Contact &amp; Location</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2.5">
                    <div>
                      <p className="text-[11px] text-muted-foreground mb-0.5">Phone</p>
                      {selectedShop.phone ? (
                        <a
                          href={`tel:${selectedShop.phone.replace(/[^\d+]/g, "")}`}
                          className="text-sm font-medium text-primary inline-flex items-center gap-1.5 hover:underline"
                        >
                          <Phone className="h-3.5 w-3.5" /> {selectedShop.phone}
                        </a>
                      ) : (
                        <p className="text-sm font-medium">—</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground mb-0.5">Email</p>
                      {selectedShop.email ? (
                        <a
                          href={`mailto:${selectedShop.email}`}
                          className="text-sm text-primary break-all inline-flex items-center gap-1.5 hover:underline"
                        >
                          <Mail className="h-3.5 w-3.5 shrink-0" /> {selectedShop.email}
                        </a>
                      ) : (
                        <p className="text-sm text-muted-foreground">—</p>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2.5">
                    <div>
                      <p className="text-[11px] text-muted-foreground mb-0.5">Address</p>
                      <p className="text-sm font-medium">{selectedShop.address || "—"}</p>
                      {(selectedShop.address || selectedShop.city || selectedShop.state) && (
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                            [selectedShop.address, selectedShop.city, selectedShop.state].filter(Boolean).join(", "),
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 text-xs text-primary inline-flex items-center gap-1 hover:underline"
                        >
                          <MapPin className="h-3 w-3" /> Open in Maps
                        </a>
                      )}
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground mb-0.5">City / State</p>
                      <p className="text-sm font-medium">{selectedShop.city || "—"}, {selectedShop.state || "—"}</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* SERVICES */}
              <div className="surface-1 border border-border rounded-lg p-4">
                <p className="text-[11px] text-muted-foreground font-medium mb-3">Services</p>
                <div className="flex flex-wrap gap-1.5">
                  {(selectedShop.services || []).length ? (
                    selectedShop.services.map((service) => (
                      <span key={service} className="text-[11px] px-2.5 py-1 rounded-md border border-primary/20 bg-primary/10 text-primary font-medium">{service}</span>
                    ))
                  ) : (
                    <p className="text-xs text-muted-foreground">No services listed</p>
                  )}
                </div>
              </div>

              {/* VETTING & PER-SERVICE RATES */}
              <div className="surface-1 border border-border rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] text-muted-foreground font-medium">Vetting &amp; Rates</p>
                  {(() => {
                    const exp = selectedShopExtra?.insuranceExpiresAt;
                    if (!exp) {
                      return (
                        <span className="text-[11px] px-2 py-0.5 rounded-full border border-amber-500/20 bg-amber-500/10 text-amber-500 font-medium">
                          Insurance not on file
                        </span>
                      );
                    }
                    const days = Math.ceil((new Date(exp).getTime() - Date.now()) / 86400000);
                    const expired = days < 0;
                    return (
                      <span className={`text-[11px] px-2 py-0.5 rounded-full border font-medium ${
                        expired
                          ? "border-rose-500/20 bg-rose-500/10 text-rose-500"
                          : "border-emerald-500/20 bg-emerald-500/10 text-emerald-500"
                      }`}>
                        {expired ? "Insurance expired" : `Insurance ${days}d left`}
                      </span>
                    );
                  })()}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <p className="text-[11px] text-muted-foreground mb-1">Insurance expires</p>
                    <Input
                      type="date"
                      value={selectedShopExtra?.insuranceExpiresAt?.slice(0, 10) || ""}
                      onChange={(e) => saveShopExtra({ insuranceExpiresAt: e.target.value || undefined })}
                      className="h-8 text-xs"
                      aria-label="Insurance expiry date"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-muted-foreground self-end pb-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!!selectedShopExtra?.w9OnFile}
                      onChange={(e) => saveShopExtra({ w9OnFile: e.target.checked })}
                      className="h-3.5 w-3.5"
                    />
                    W-9 on file
                  </label>
                </div>

                {(selectedShop.services || []).length > 0 && (
                  <div>
                    <p className="text-[11px] text-muted-foreground mb-1.5">Service labor rates ($/hr)</p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {selectedShop.services.map((service) => {
                        const rate = selectedShopExtra?.serviceRates?.find((r) => r.service === service)?.rate;
                        return (
                          <div key={service}>
                            <p className="text-[11px] text-muted-foreground truncate" title={service}>{service}</p>
                            <Input
                              type="number"
                              defaultValue={rate != null ? String(rate) : ""}
                              placeholder={selectedShop.hourlyRate ? `$${selectedShop.hourlyRate}` : "Rate"}
                              onBlur={(e) => saveServiceRate(service, e.target.value)}
                              className="h-7 text-xs"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <p className="text-[11px] text-muted-foreground mb-1">Vetting notes</p>
                  <textarea
                    defaultValue={selectedShopExtra?.vettingNotes || ""}
                    onBlur={(e) => saveShopExtra({ vettingNotes: e.target.value || undefined })}
                    placeholder="Insurance carrier, W-9, certifications, tow agreement…"
                    className="w-full min-h-[60px] rounded-md border border-border bg-background px-2.5 py-1.5 text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/50"
                  />
                </div>
              </div>

              {/* NOTES — merged internal + discount with single empty state */}
              <div className="surface-1 border border-border rounded-lg p-4">
                {selectedShop.internalNotes || selectedShop.discountNotes ? (
                  <div className="space-y-3">
                    {selectedShop.internalNotes && (
                      <div>
                        <p className="text-[11px] text-muted-foreground font-medium mb-2">Internal Notes</p>
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/80">{selectedShop.internalNotes}</p>
                      </div>
                    )}
                    {selectedShop.internalNotes && selectedShop.discountNotes && (
                      <div className="border-t border-border/50" />
                    )}
                    {selectedShop.discountNotes && (
                      <div>
                        <p className="text-[11px] text-muted-foreground font-medium mb-2">Discount Notes</p>
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/80">{selectedShop.discountNotes}</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">No notes recorded.</p>
                )}
              </div>

              {/* ATTACHMENTS */}
              <div className="surface-1 border border-border rounded-lg p-4">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-[11px] text-muted-foreground font-medium">Attachments</p>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
                    {selectedShop.attachments?.length || 0}
                  </span>
                </div>
                {(() => {
                  const atts = (selectedShop.attachments || []).filter((a) => a.url);
                  const media = atts.filter((a) => {
                    const k = attachmentKind(a);
                    return (k === 'image' || k === 'video') && !isLegacyUrl(a.url);
                  });
                  const files = atts.filter((a) => !media.includes(a));
                  const lightboxItems: LightboxItem[] = media.map((m) => ({
                    url: m.url,
                    type: attachmentKind(m) === 'video' ? 'video' : 'image',
                    name: m.name,
                  }));
                  if (atts.length === 0) {
                    return <p className="text-xs text-muted-foreground">No attachments uploaded.</p>;
                  }
                  return (
                    <div className="space-y-3">
                      {media.length > 0 && (
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                          {media.map((m, idx) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setLightbox({ items: lightboxItems, startIndex: idx })}
                              className="group relative aspect-square cursor-pointer overflow-hidden rounded-lg border border-border bg-background/40 transition-colors hover:border-primary/40"
                            >
                              {attachmentKind(m) === 'video' ? (
                                <video src={m.url} className="h-full w-full object-cover" muted />
                              ) : (
                                <img src={m.url} alt={attachmentAlt(m.name)} className="h-full w-full object-cover transition-opacity" />
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                      {files.length > 0 && (
                        <div className="space-y-1.5">
                          {files.map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => openShopFile(f)}
                              className="flex w-full cursor-pointer items-center gap-3 rounded-lg border border-border/60 bg-background/40 px-3 py-2 text-left transition-colors hover:border-primary/30 hover:bg-primary/[0.05]"
                            >
                              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10">
                                <FileText className="h-3.5 w-3.5 text-primary" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-medium text-foreground">{f.name}</p>
                                <p className="text-[11px] text-muted-foreground">Click to open</p>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* USAGE */}
              <div className="surface-1 border border-border rounded-lg p-4">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-[11px] text-muted-foreground font-medium">Usage</p>
                  <span className="text-[11px] px-2 py-0.5 rounded-full border border-primary/20 bg-primary/10 text-primary font-medium">
                    {selectedShopUsage} {selectedShopUsage === 1 ? 'case' : 'cases'}
                  </span>
                </div>
                {selectedShopCases.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No cases linked yet.</p>
                ) : (
                  <div className="max-h-56 space-y-1 overflow-y-auto">
                    {selectedShopCases.slice(0, 25).map((c) => (
                      <Link
                        key={c.id}
                        to={`/cases/${c.id}`}
                        className="flex items-center justify-between rounded-md border border-border/50 bg-background/40 px-3 py-1.5 text-xs transition-colors hover:border-primary/30 hover:bg-primary/[0.05]"
                      >
                        <span className="font-medium text-foreground">#{c.caseNumber}</span>
                        <span className="truncate text-[11px] text-muted-foreground ml-2">{c.driverName || c.category || '—'}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL */}

      <ShopModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingShop(null);
        }}
        initialData={editingShop}
        onSave={async (data) => {
          const preferredCompanyIds = data.preferredCompanyIds || [];
          const savePrefs = async (shopId: string) => {
            const next = { ...state.shopCompanyPrefs };
            if (preferredCompanyIds.length) next[shopId] = preferredCompanyIds;
            else delete next[shopId];
            const ok = await setShopCompanyPrefs(next);
            if (!ok)
              toast({
                title: "Company preferences not saved",
                description: "The shop was saved, but company preferences could not be saved. Please try again.",
                variant: "destructive",
              });
          };
          if (editingShop) {
            updateShop({
              ...editingShop,
              ...data,
            });
            await savePrefs(editingShop.id);
          } else {
            const created = await addShop({
              name: data.name || "",
              city: data.city || "",
              state: data.state || "",
              address: data.address || "",
              phone: data.phone || "",
              email: data.email || "",
              hourlyRate: data.hourlyRate || 0,
              services: data.services || [],
              internalNotes: data.internalNotes || "",
              discountNotes: data.discountNotes || "",
              status: data.status || "Active",
              attachments: data.attachments || [],
            });
            if (created?.id) await savePrefs(created.id);
          }
        }}
      />

      {/* DELETE */}

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={() => setDeleteTarget(null)}
      >
        <AlertDialogContent className="border-border bg-background">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Shop</AlertDialogTitle>

            <AlertDialogDescription>
              This will permanently delete <strong>{deleteTarget?.name}</strong>
              .
            </AlertDialogDescription>
          </AlertDialogHeader>

          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>

            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteTarget) {
                  deleteShop(deleteTarget.id);
                }

                setDeleteTarget(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {lightbox && (
        <LightboxGallery
          items={lightbox.items}
          startIndex={lightbox.startIndex}
          onClose={() => setLightbox(null)}
        />
      )}
    </>
  );
}

function SummaryCard({ icon: Icon, label, value, description }: { icon: LucideIcon; label: string; value: string | number; description?: string }) {
  return (
    <div className="surface-1 border border-border rounded-lg px-4 py-3 min-w-0 hover:border-primary/30 transition-colors">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] text-muted-foreground font-medium">{label}</div>
          <div className="text-2xl font-semibold leading-tight mt-1">{value}</div>
          {description && (
            <p className="text-[11px] text-muted-foreground/60 mt-0.5">{description}</p>
          )}
        </div>
        <div className="h-8 w-8 shrink-0 rounded-md bg-primary/10 text-primary flex items-center justify-center">
          <Icon className="h-4 w-4" />
        </div>
      </div>
    </div>
  );
}

function Th({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <th className={cn('text-left text-[11px] font-medium text-muted-foreground px-3 py-2.5', className)}>
      {children}
    </th>
  );
}
