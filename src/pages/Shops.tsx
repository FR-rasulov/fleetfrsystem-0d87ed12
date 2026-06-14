import { useMemo, useState, useEffect } from "react";
import { format } from "date-fns";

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
} from "lucide-react";

import { useFleet } from "@/store/FleetContext";

import type { Shop } from "@/types";

import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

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
import { openInNewTab, getFileType, isLegacyUrl, triggerDownload } from "@/lib/fileUtils";
import { toast } from "@/hooks/use-toast";

/** Resolve attachment kind regardless of whether `type` is short ('image') or a mime ('image/png'). */
const attachmentKind = (a: any): 'image' | 'video' | 'pdf' | 'other' => {
  if (a?.type === 'image' || a?.type === 'video') return a.type;
  const ft = getFileType({ url: a?.url, name: a?.name, mimeType: a?.mimeType || a?.type });
  return ft;
};

/** Open a non-media shop attachment safely. Legacy blob:/data: URLs from old sessions are dead — warn instead of crashing. */
const openShopFile = (a: any) => {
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
  const { shops, addShop, updateShop, deleteShop, dropdowns, state } = useFleet();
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

  const filtered = useMemo(() => {
    return shops.filter((shop) => {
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
  }, [shops, query, selectedState, selectedStatus, selectedService]);

  // State-filtered average hourly rate — responds to the state dropdown
  const stateFilteredRate = useMemo(() => {
    const stateShops = selectedState === 'all'
      ? shops
      : shops.filter(s => s.state === selectedState);
    const total = stateShops.reduce((acc, s) => acc + (s.hourlyRate || 0), 0);
    const count = stateShops.filter(s => s.hourlyRate != null).length;
    const avg = count > 0 ? Math.round(total / count) : 0;
    return { avg, count, state: selectedState };
  }, [shops, selectedState]);

  const totalServices = new Set(shops.flatMap((s) => s.services || [])).size;

  const activeShops = shops.filter((s) => s.status === "Active").length;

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

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 sm:gap-0 mb-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Repair Shops</h1>
          <p className="text-sm text-muted-foreground mt-1">Manage repair vendors, pricing, contacts, and service operations.</p>
        </div>
        <Button size="sm" onClick={() => { setEditingShop(null); setModalOpen(true); }}>
          <Plus className="h-4 w-4 mr-1" />
          Add Shop
        </Button>
      </div>

      {/* STATS */}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
        <SummaryCard icon={Building2} label="Total Shops" value={shops.length} />
        <SummaryCard icon={Activity} label="Active Shops" value={activeShops} />
        <SummaryCard icon={DollarSign} label="Avg Hourly Rate" value={`$${stateFilteredRate.avg}`} description={stateFilteredRate.state === 'all' ? 'Across all shops' : `Based on ${stateFilteredRate.count} shop${stateFilteredRate.count === 1 ? '' : 's'} in ${stateFilteredRate.state}`} />
        <SummaryCard icon={Wrench} label="Total Services" value={totalServices} />
      </div>

      {/* FILTERS */}

      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search shops, contacts, services, notes…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9 h-9"
          />
        </div>
        <Select value={selectedState} onValueChange={setSelectedState}>
          <SelectTrigger className="w-full sm:w-[130px] h-9"><SelectValue placeholder="State" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All States</SelectItem>
            {[...new Set(shops.map((s) => s.state).filter(Boolean))].map((state) => (
              <SelectItem key={state} value={state}>{state}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={selectedStatus} onValueChange={setSelectedStatus}>
          <SelectTrigger className="w-full sm:w-[130px] h-9"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="Active">Active</SelectItem>
            <SelectItem value="Inactive">Inactive</SelectItem>
            <SelectItem value="Preferred">Preferred</SelectItem>
            <SelectItem value="Blocked">Blocked</SelectItem>
          </SelectContent>
        </Select>
        <Select value={selectedService} onValueChange={setSelectedService}>
          <SelectTrigger className="w-full sm:w-[160px] h-9"><SelectValue placeholder="Service" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Services</SelectItem>
            {dropdowns.shopServices.map((service) => (
              <SelectItem key={service} value={service}>{service}</SelectItem>
            ))}
          </SelectContent>
        </Select>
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
            <table className="min-w-[800px] sm:min-w-0 w-full">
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
                    onClick={() => setSelectedShop(shop)}
                    className={`group hover:bg-accent/30 transition-colors cursor-pointer ${selectedShop?.id === shop.id ? "bg-primary/[0.04]" : ""}`}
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
                          <span>{shop.phone || "—"}</span>
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Mail className="h-3 w-3 shrink-0" />
                          <span className="truncate max-w-[160px]">{shop.email || "—"}</span>
                        </span>
                      </div>
                    </td>

                    {/* SERVICES — compact badges */}
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {(shop.services || []).slice(0, 2).map((service) => (
                          <span key={service} className="text-[10px] px-1.5 py-0.5 rounded border border-primary/10 bg-primary/10 text-primary whitespace-nowrap">{service}</span>
                        ))}
                        {(shop.services || []).length > 2 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">+{(shop.services || []).length - 2}</span>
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
                      <span className={`text-[11px] px-2 py-0.5 rounded-full border font-medium ${
                        shop.status === "Active"
                          ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                          : shop.status === "Preferred"
                            ? "bg-blue-500/10 text-blue-500 border-blue-500/20"
                            : shop.status === "Blocked"
                              ? "bg-red-500/10 text-red-500 border-red-500/20"
                              : "bg-muted text-muted-foreground border-border"
                      }`}>
                        {shop.status}
                      </span>
                    </td>

                    {/* ACTIONS */}
                    <td className="px-3 py-2.5">
                      <div className="flex items-center justify-end gap-0.5">
                        <button
                          onClick={(e) => { e.stopPropagation(); setEditingShop(shop); setModalOpen(true); }}
                          className="text-muted-foreground hover:text-foreground p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                          title="Edit"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setDeleteTarget(shop); }}
                          className="text-muted-foreground hover:text-destructive p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                          title="Delete"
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

            <div className="border-b border-border px-7 py-6">
              <div className="flex flex-col sm:flex-row items-start justify-between gap-4">
                <div className="min-w-0 w-full sm:w-auto">
                  <h2 className="truncate text-xl sm:text-[32px] font-semibold tracking-tight text-foreground">
                    {selectedShop.name}
                  </h2>

                  <p className="mt-1 text-[15px] text-muted-foreground">
                    {selectedShop.city}, {selectedShop.state}
                  </p>

                  {/* Attribution */}
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground/60">
                    {selectedShop.createdBy && (
                      <span>
                        Created by <span className="text-muted-foreground/80 font-medium">{selectedShop.createdBy.displayName}</span>
                        {selectedShop.createdAt && (
                          <> • {format(new Date(selectedShop.createdAt), 'MMM d, yyyy')}</>
                        )}
                      </span>
                    )}
                    {selectedShop.updatedBy && (
                      <span>
                        Edited by <span className="text-muted-foreground/80 font-medium">{selectedShop.updatedBy.displayName}</span>
                        {selectedShop.updatedAt && (
                          <> • {format(new Date(selectedShop.updatedAt), 'MMM d, yyyy h:mm a')}</>
                        )}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="
                            h-9 sm:h-10
                            rounded-xl
                            border
                            border-red-500/20
                            bg-red-500/10
                            px-2 sm:px-4
                            text-[11px] sm:text-[12px]
                            font-medium
                            text-red-400
                            transition-all
                            hover:border-red-500/40
                            hover:bg-red-500/20
                          "
                    onClick={() => {
                      setDeleteTarget(selectedShop);
                      setSelectedShop(null);
                    }}
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    Delete
                  </Button>
                  <Button
                    variant="outline"
                    className="
                            h-9 sm:h-10
                            rounded-xl
                            border-primary/20
                            bg-primary/10
                            px-2 sm:px-4
                            text-[11px] sm:text-[12px]
                            font-semibold
                            text-primary
                            transition-all
                            hover:border-primary/40
                            hover:bg-primary/20
                          "
                    onClick={() => {
                      setEditingShop(selectedShop);
                      setSelectedShop(null);
                      setModalOpen(true);
                    }}
                  >
                    <Pencil className="mr-2 h-4 w-4" />
                    Edit Shop
                  </Button>

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedShop(null)}
                    className="
                            h-9 sm:h-10
                            rounded-xl
                            border
                            border-border
                            bg-background/40
                            px-2 sm:px-4
                            text-[11px] sm:text-[12px]
                            font-medium
                            text-muted-foreground
                            transition-all
                            hover:border-primary/20
                            hover:bg-primary/10
                            hover:text-foreground
                          "
                  >
                    Close
                  </Button>
                </div>
              </div>
            </div>

            {/* CONTENT */}

            <div className="grid gap-4 sm:gap-5 p-4 sm:p-6 2xl:grid-cols-2">
              {/* STATUS */}

              <Card className="rounded-lg border-border bg-card p-4 sm:p-5 xl:col-span-2">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
                      Status
                    </p>

                    <p className="mt-2 text-[13px] text-muted-foreground">
                      Manage operational relationship and availability.
                    </p>
                  </div>

                  <Select
                    value={selectedShop.status}
                    onValueChange={(value) => {
                      const updated: Shop = {
                        ...selectedShop,
                        status: value as Shop["status"],
                      };

                      updateShop(updated);
                      setSelectedShop(updated);
                    }}
                  >
                    <SelectTrigger className="h-10 w-full sm:w-[180px] rounded-xl text-[12px]">
                      <SelectValue />
                    </SelectTrigger>

                    <SelectContent>
                      <SelectItem value="Active">Active</SelectItem>
                      <SelectItem value="Inactive">Inactive</SelectItem>
                      <SelectItem value="Preferred">Preferred</SelectItem>
                      <SelectItem value="Blocked">Blocked</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </Card>

              {/* CONTACT */}

              <Card className="rounded-lg border-border bg-card p-5">
                <p className="mb-5 text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
                  Contact
                </p>

                <div className="space-y-5">
                  <div>
                    <p className="mb-1 text-[11px] text-muted-foreground">
                      Phone
                    </p>                      <p className="text-[14px] font-medium text-foreground">
                      {selectedShop.phone || "No phone"}
                    </p>
                  </div>

                  <div>
                    <p className="mb-1 text-[11px] text-muted-foreground">
                      Email
                    </p>                      <p className="break-all text-[13px] text-foreground">
                      {selectedShop.email || "No email"}
                    </p>
                  </div>
                </div>
              </Card>

              {/* RATE */}

              <Card className="rounded-lg border-border bg-card p-5">
                <p className="mb-3 text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
                  Hourly Rate
                </p>

                <h2 className="text-[25px] font-semibold text-foreground">
                  ${selectedShop.hourlyRate || 0}/hr
                </h2>
              </Card>

              {/* LOCATION */}

              <Card className="rounded-lg border-border bg-card p-5 xl:col-span-2">
                <p className="mb-5 text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
                  Location
                </p>

                <div className="grid gap-5 md:grid-cols-2">
                  <div>
                    <p className="mb-1 text-[11px] text-muted-foreground">
                      Address
                    </p>                      <p className="text-[16px] font-semibold leading-7 text-foreground">
                      {selectedShop.address || "No address"}
                    </p>
                  </div>

                  <div>
                    <p className="mb-1 text-[11px] text-muted-foreground">
                      City / State
                    </p>                      <p className="text-[16px] font-semibold text-foreground">
                      {selectedShop.city}, {selectedShop.state}
                    </p>
                  </div>
                </div>
              </Card>

              {/* SERVICES */}

              <Card className="rounded-lg border-border bg-card p-5 xl:col-span-2">
                <p className="mb-5 text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
                  Services
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {(selectedShop.services || []).length ? (
                    selectedShop.services.map((service) => (
                      <span
                        key={service}
                        className="text-[11px] px-2.5 py-1 rounded-md border border-primary/20 bg-primary/10 text-primary font-medium"
                      >
                        {service}
                      </span>
                    ))
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      No services
                    </p>
                  )}
                </div>
              </Card>

              {/* ATTACHMENTS */}

              <Card className="rounded-lg border-border bg-card p-5 xl:col-span-2">
                <div className="mb-5 flex items-center justify-between">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
                    Attachments
                  </p>

                  <div className="rounded-full bg-primary/10 px-2 py-1 text-[10px] text-primary">
                    {selectedShop.attachments?.length || 0}
                  </div>
                </div>

                {(() => {
                  const atts = (selectedShop.attachments || []).filter((a: any) => a?.url);
                  const media = atts.filter((a: any) => {
                    const k = attachmentKind(a);
                    return (k === 'image' || k === 'video') && !isLegacyUrl(a.url);
                  });
                  const files = atts.filter((a: any) => !media.includes(a));
                  const lightboxItems: LightboxItem[] = media.map((m: any) => ({
                    url: m.url!,
                    type: attachmentKind(m) === 'video' ? 'video' : 'image',
                    name: m.name,
                  }));
                  if (atts.length === 0) {
                    return <p className="text-[11px] text-muted-foreground">No attachments uploaded.</p>;
                  }
                  return (
                    <div className="space-y-4">
                      {media.length > 0 && (
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                          {media.map((m: any, idx: number) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setLightbox({ items: lightboxItems, startIndex: idx })}
                              className="group relative aspect-square cursor-pointer overflow-hidden rounded-xl border border-border bg-background/40 transition-all hover:border-primary/40"
                            >
                              {attachmentKind(m) === 'video' ? (
                                <video src={m.url} className="h-full w-full object-cover" muted />
                              ) : (
                                <img src={m.url} alt={m.name} className="h-full w-full object-cover transition-transform group-hover:scale-105" />
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                      {files.length > 0 && (
                        <div className="space-y-2">
                          {files.map((f: any) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => openShopFile(f)}
                              className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-border bg-background/40 px-3 py-2.5 text-left transition-all hover:border-primary/30 hover:bg-primary/[0.05]"
                            >
                              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
                                <FileText className="h-4 w-4 text-primary" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[12px] font-medium text-foreground">{f.name}</p>
                                <p className="text-[10px] text-muted-foreground">Click to open</p>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </Card>

              {/* USAGE ANALYTICS */}
              <Card className="rounded-lg border-border bg-card p-5 xl:col-span-2">
                <div className="mb-4 flex items-center justify-between">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Usage</p>
                  <div className="rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[10px] font-medium text-primary">
                    {selectedShopUsage} {selectedShopUsage === 1 ? 'case' : 'cases'}
                  </div>
                </div>
                {selectedShopCases.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">No cases linked yet.</p>
                ) : (
                  <div className="max-h-56 space-y-1.5 overflow-y-auto">
                    {selectedShopCases.slice(0, 25).map((c) => (
                      <a
                        key={c.id}
                        href={`/cases/${c.id}`}
                        className="flex items-center justify-between rounded-lg border border-border/60 bg-background/40 px-3 py-2 text-[12px] transition-colors hover:border-primary/30 hover:bg-primary/[0.05]"
                      >
                        <span className="font-medium text-foreground">#{c.caseNumber}</span>
                        <span className="truncate text-[11px] text-muted-foreground">{c.driverName || c.category || '—'}</span>
                      </a>
                    ))}
                  </div>
                )}
              </Card>

              {/* INTERNAL NOTES */}

              <Card className="rounded-lg border-border bg-card p-5">
                <p className="mb-3 text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
                  Internal Notes
                </p>

                <p className="whitespace-pre-wrap text-[14px] leading-7 text-foreground/80">
                  {selectedShop.internalNotes || "No internal notes."}
                </p>
              </Card>

              {/* DISCOUNT NOTES */}

              <Card className="rounded-lg border-border bg-card p-5">
                <p className="mb-3 text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
                  Discount Notes
                </p>

                <p className="whitespace-pre-wrap text-[14px] leading-7 text-foreground/80">
                  {selectedShop.discountNotes || "No discount notes."}
                </p>
              </Card>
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
        onSave={(data) => {
          if (editingShop) {
            updateShop({
              ...editingShop,
              ...data,
            });
          } else {
            addShop({
              name: data.name || "",
              city: data.city,
              state: data.state,
              address: data.address,
              phone: data.phone,
              email: data.email,
              hourlyRate: data.hourlyRate,
              services: data.services || [],
              internalNotes: data.internalNotes,
              discountNotes: data.discountNotes,
              status: data.status || "Active",
              attachments: data.attachments || [],
            });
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
              className="bg-red-500 text-white hover:bg-red-600"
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

function SummaryCard({ icon: Icon, label, value, description }: { icon: any; label: string; value: string | number; description?: string }) {
  return (
    <div className="surface-1 border border-border rounded-lg px-4 py-3 hover:border-primary/30 transition-colors">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">{label}</div>
          <div className="text-2xl font-semibold leading-tight mt-0.5">{value}</div>
          {description && (
            <p className="text-[10px] text-muted-foreground/60 mt-0.5">{description}</p>
          )}
        </div>
        <div className="h-8 w-8 rounded-md bg-primary/10 text-primary flex items-center justify-center">
          <Icon className="h-4 w-4" />
        </div>
      </div>
    </div>
  );
}

function Th({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <th className={cn('text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider px-3 py-2.5', className)}>
      {children}
    </th>
  );
}
