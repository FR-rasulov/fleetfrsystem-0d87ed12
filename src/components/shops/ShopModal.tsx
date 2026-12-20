import { useEffect, useRef, useState } from "react";

import {
  MapPin,
  Phone,
  Mail,
  DollarSign,
  Check,
  ChevronDown,
  Upload,
  FileText,
  X,
  Loader2,
} from "lucide-react";
import { uploadFile } from "@/lib/storage";
import { openInNewTab, isLegacyUrl, getFileType, triggerDownload } from "@/lib/fileUtils";
import { v4 as uuid } from "uuid";
import { toast } from "@/hooks/use-toast";
import { Progress } from "@/components/ui/progress";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

import type { Shop } from "@/types";

import { useFleet } from "@/store/FleetContext";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface ShopModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (shop: Partial<Shop> & { preferredCompanyIds?: string[] }) => void | Promise<void>;
  initialData?: Shop | null;
}

const US_STATES = [
  "AL",
  "AK",
  "AZ",
  "AR",
  "CA",
  "CO",
  "CT",
  "DE",
  "FL",
  "GA",
  "HI",
  "ID",
  "IL",
  "IN",
  "IA",
  "KS",
  "KY",
  "LA",
  "ME",
  "MD",
  "MA",
  "MI",
  "MN",
  "MS",
  "MO",
  "MT",
  "NE",
  "NV",
  "NH",
  "NJ",
  "NM",
  "NY",
  "NC",
  "ND",
  "OH",
  "OK",
  "OR",
  "PA",
  "RI",
  "SC",
  "SD",
  "TN",
  "TX",
  "UT",
  "VT",
  "VA",
  "WA",
  "WV",
  "WI",
  "WY",
];

export function ShopModal({
  open,
  onClose,
  onSave,
  initialData,
}: ShopModalProps) {
  const { state } = useFleet();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [stateOpen, setStateOpen] = useState(false);

  const [form, setForm] = useState({
    name: "",
    city: "",
    state: "",
    address: "",
    phone: "",
    email: "",
    hourlyRate: "",
    services: [] as string[],
    internalNotes: "",
    discountNotes: "",
    status: "Active",
    attachments: [] as any[],
    preferredCompanyIds: [] as string[],
  });

  useEffect(() => {
    if (initialData) {
      setForm({
        name: initialData.name || "",
        city: initialData.city || "",
        state: initialData.state || "",
        address: initialData.address || "",
        phone: initialData.phone || "",
        email: initialData.email || "",
        hourlyRate: String(initialData.hourlyRate || ""),
        services: initialData.services || [],
        internalNotes: initialData.internalNotes || "",
        discountNotes: initialData.discountNotes || "",
        status: initialData.status || "Active",
        attachments: initialData.attachments || [],
        preferredCompanyIds: state.shopCompanyPrefs[initialData.id] || [],
      });
    } else {
      setForm({
        name: "",
        city: "",
        state: "",
        address: "",
        phone: "",
        email: "",
        hourlyRate: "",
        services: [],
        internalNotes: "",
        discountNotes: "",
        status: "Active",
        attachments: [],
        preferredCompanyIds: [],
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialData, open]);

  const toggleService = (service: string) => {
    setForm((prev) => ({
      ...prev,
      services: prev.services.includes(service)
        ? prev.services.filter((s) => s !== service)
        : [...prev.services, service],
    }));
  };

  const toBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.readAsDataURL(file);

      reader.onload = () => resolve(reader.result as string);

      reader.onerror = reject;
    });
  };

  // Live upload tracker — each item shows skeleton + progress while uploading
  const [pendingUploads, setPendingUploads] = useState<
    { id: string; name: string; size: number; progress: number }[]
  >([]);

  const handleAttachmentUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = Array.from(e.target.files || []);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!files.length) return;
    const ownerId = initialData?.id || "new";

    // Seed pending entries so user sees them instantly
    const pending = files.map((f) => ({
      id: uuid(),
      name: f.name,
      size: f.size,
      progress: 8,
    }));
    setPendingUploads((prev) => [...prev, ...pending]);

    // Smooth animated progress until upload resolves
    const intervals = pending.map((p) =>
      setInterval(() => {
        setPendingUploads((prev) =>
          prev.map((x) =>
            x.id === p.id && x.progress < 90
              ? { ...x, progress: Math.min(90, x.progress + Math.random() * 12) }
              : x,
          ),
        );
      }, 220),
    );

    // Run uploads in parallel — non-blocking, save can proceed
    await Promise.all(
      files.map(async (file, i) => {
        const pid = pending[i].id;
        try {
          const u = await uploadFile("shops", ownerId, file);
          clearInterval(intervals[i]);
          setPendingUploads((prev) =>
            prev.map((x) => (x.id === pid ? { ...x, progress: 100 } : x)),
          );
          const att = {
            id: uuid(),
            name: u.name,
            url: u.url,
            storagePath: u.path,
            type: u.type,
            mimeType: u.mimeType,
            size: file.size,
            createdAt: new Date().toISOString(),
          };
          setForm((prev) => ({
            ...prev,
            attachments: [...prev.attachments, att],
          }));
          // Briefly show 100% then remove placeholder
          setTimeout(() => {
            setPendingUploads((prev) => prev.filter((x) => x.id !== pid));
          }, 350);
        } catch (err) {
          clearInterval(intervals[i]);
          console.error("Shop attachment upload failed", err);
          toast({
            title: "Upload failed",
            description: file.name,
            variant: "destructive",
          });
          setPendingUploads((prev) => prev.filter((x) => x.id !== pid));
        }
      }),
    );
  };

  const removeAttachment = (id: string) => {
    setForm((prev) => ({
      ...prev,
      attachments: prev.attachments.filter((a: any) => a.id !== id),
    }));
  };

  const openAttachment = (a: any) => {
    if (!a?.url) return;
    if (isLegacyUrl(a.url)) {
      toast({
        title: "Attachment unavailable",
        description: "Uploaded in a previous session — please re-upload.",
        variant: "destructive",
      });
      return;
    }
    const kind =
      a.type === "image" || a.type === "video"
        ? a.type
        : getFileType({ url: a.url, name: a.name, mimeType: a.mimeType });
    if (kind === "other") triggerDownload(a.url, a.name || "file");
    else openInNewTab(a.url, a.name);
  };

  const handleSave = () => {
    if (!form.name.trim()) return;

    onSave({
      name: form.name.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      address: form.address.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      hourlyRate: Number(form.hourlyRate || 0),
      services: form.services,
      internalNotes: form.internalNotes,
      discountNotes: form.discountNotes,
      status: form.status as Shop["status"],
      attachments: form.attachments,
      preferredCompanyIds: form.preferredCompanyIds,
    });

    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent
        onWheel={(e) => e.stopPropagation()}
        className="
        w-[calc(100vw-2rem)]
        max-w-3xl
        max-h-[90dvh]
        flex
        flex-col
        overflow-hidden
        rounded-xl
        sm:rounded-xl
        border
        border-border
        bg-background
        p-0
        shadow-2xl
        "
      >
        <DialogHeader className="shrink-0 border-b border-border px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex items-center justify-between">
            <div>
              <DialogTitle className="text-[18px] font-semibold tracking-tight">
                {initialData ? "Edit Repair Shop" : "Create Repair Shop"}
              </DialogTitle>

              <DialogDescription className="mt-1 text-[11px] text-muted-foreground">
                Manage vendor information, services, pricing and operational
                notes.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-6 sm:py-5">
          <div className="space-y-7">
            {/* TOP GRID */}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* SHOP NAME */}

              <div className="space-y-1.5">
                <label className="text-[11px] text-muted-foreground">
                  Shop Name
                </label>

                <Input
                  placeholder="FleetFix Repair"
                  value={form.name}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      name: e.target.value,
                    }))
                  }
                  className="h-10 rounded-xl text-[13px]"
                />
              </div>

              {/* STATUS */}

              <div className="space-y-1.5">
                <label className="text-[11px] text-muted-foreground">
                  Status
                </label>

                <Select
                  value={form.status}
                  onValueChange={(value) =>
                    setForm((p) => ({
                      ...p,
                      status: value,
                    }))
                  }
                >
                  <SelectTrigger className="h-10 rounded-xl text-[13px]">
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

              {/* PHONE */}

              <div className="space-y-1.5">
                <label className="text-[11px] text-muted-foreground">
                  Phone
                </label>

                <div className="relative">
                  <Phone className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />

                  <Input
                    placeholder="+1 234 567 8910"
                    value={form.phone}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        phone: e.target.value,
                      }))
                    }
                    className="h-10 rounded-xl pl-9 text-[13px]"
                  />
                </div>
              </div>

              {/* EMAIL */}

              <div className="space-y-1.5">
                <label className="text-[11px] text-muted-foreground">
                  Email
                </label>

                <div className="relative">
                  <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />

                  <Input
                    placeholder="shop@email.com"
                    value={form.email}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        email: e.target.value,
                      }))
                    }
                    className="h-10 rounded-xl pl-9 text-[13px]"
                  />
                </div>
              </div>

              {/* CITY */}

              <div className="space-y-1.5">
                <label className="text-[11px] text-muted-foreground">
                  City
                </label>

                <div className="relative">
                  <MapPin className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />

                  <Input
                    placeholder="Atlanta"
                    value={form.city}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        city: e.target.value,
                      }))
                    }
                    className="h-10 rounded-xl pl-9 text-[13px]"
                  />
                </div>
              </div>

              {/* STATE */}

              <div className="space-y-1.5">
                <label className="text-[11px] text-muted-foreground">
                  State
                </label>

                <Popover open={stateOpen} onOpenChange={setStateOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="
                        flex
                        h-10
                        w-full
                        items-center
                        justify-between
                        rounded-xl
                        border
                        border-border
                        bg-background
                        px-3
                        text-[13px]
                        transition-colors
                        hover:border-primary/30
                        focus-visible:outline-none
                        focus-visible:border-primary
                        focus-visible:ring-1
                        focus-visible:ring-primary/50
                        data-[state=open]:border-primary/60
                      "
                    >
                      <span
                        className={
                          form.state
                            ? "text-foreground"
                            : "text-muted-foreground"
                        }
                      >
                        {form.state || "Select state"}
                      </span>

                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    </button>
                  </PopoverTrigger>

                  <PopoverContent
                    onWheel={(e) => e.stopPropagation()}
                    side="bottom"
                    align="start"
                    sideOffset={6}
                    className="
                      z-[99999]
                      max-h-[240px]
                      w-[180px]
                      overflow-y-auto
                      border
                      border-border
                      bg-popover
                      p-1
                    "
                  >
                    {US_STATES.map((state) => {
                      const active = form.state === state;

                      return (
                        <button
                          key={state}
                          type="button"
                          onClick={() => {
                            setForm((p) => ({
                              ...p,
                              state,
                            }));

                            setStateOpen(false);
                          }}
                          className={`
                            flex
                            w-full
                            items-center
                            justify-between
                            rounded-lg
                            px-3
                            py-2
                            text-[13px]
                            transition-colors

                            ${
                              active
                                ? "bg-primary text-primary-foreground"
                                : "hover:bg-accent text-muted-foreground hover:text-foreground"
                            }
                          `}
                        >
                          {state}

                          {active && <Check className="h-3.5 w-3.5" />}
                        </button>
                      );
                    })}
                  </PopoverContent>
                </Popover>
              </div>

              {/* ADDRESS */}

              <div className="sm:col-span-2 space-y-1.5">
                <label className="text-[11px] text-muted-foreground">
                  Address
                </label>

                <Input
                  placeholder="3035 Lynnwood Dr, Hermitage..."
                  value={form.address}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      address: e.target.value,
                    }))
                  }
                  className="h-10 rounded-xl text-[13px]"
                />
              </div>

              {/* RATE */}

              <div className="space-y-1.5">
                <label className="text-[11px] text-muted-foreground">
                  Hourly Rate
                </label>

                <div className="relative">
                  <DollarSign className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />

                  <Input
                    type="number"
                    placeholder="150"
                    value={form.hourlyRate}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        hourlyRate: e.target.value,
                      }))
                    }
                    className="
                      h-10
                      rounded-xl
                      pl-9
                      text-[13px]
                      appearance-none
                      [&::-webkit-inner-spin-button]:appearance-none
                      [&::-webkit-outer-spin-button]:appearance-none
                    "
                  />
                </div>
              </div>
            </div>

            {/* SERVICES */}

            <div className="space-y-3">
              <div>
                <h3 className="text-[11px] font-medium text-muted-foreground">
                  Services
                </h3>

                <p className="mt-1 text-[11px] text-muted-foreground">
                  Select all supported repair and maintenance operations.
                </p>
              </div>

              <div className="flex flex-wrap gap-2 rounded-xl border border-border bg-muted/50 p-4">
                {state.dropdowns.shopServices.map((service) => {
                  const active = form.services.includes(service);

                  return (
                    <button
                      key={service}
                      type="button"
                      onClick={() => toggleService(service)}
                      className={`
                        rounded-xl
                        border
                        px-3
                        py-1.5
                        text-[11px]
                        transition-colors

                        ${
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background/40 hover:border-primary/30 hover:bg-accent"
                        }
                      `}
                    >
                      {service}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* NOTES */}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] text-muted-foreground">
                  Internal Notes
                </label>

                <Textarea
                  placeholder="Operational notes, workflow preferences..."
                  value={form.internalNotes}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      internalNotes: e.target.value,
                    }))
                  }
                  className="min-h-[120px] rounded-xl text-[13px]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] text-muted-foreground">
                  Discount Notes
                </label>

                <Textarea
                  placeholder="Pricing agreements, discounts..."
                  value={form.discountNotes}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      discountNotes: e.target.value,
                    }))
                  }
                  className="min-h-[120px] rounded-xl text-[13px]"
                />
              </div>
            </div>

            {/* COMPANY PREFERENCES */}
            <div className="space-y-2">
              <div>
                <h3 className="text-[11px] font-medium text-muted-foreground">
                  Preferred by companies
                </h3>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Recorded company preferences used by shop recommendations. This does not auto-assign the shop.
                </p>
              </div>
              {state.companies.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">No companies recorded yet.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {state.companies.map((company) => {
                    const active = form.preferredCompanyIds.includes(company.id);
                    return (
                      <button
                        key={company.id}
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            preferredCompanyIds: active
                              ? p.preferredCompanyIds.filter((id) => id !== company.id)
                              : [...p.preferredCompanyIds, company.id],
                          }))
                        }
                        aria-pressed={active}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                          active
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {active && <Check className="h-3 w-3" />}
                        {company.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* ATTACHMENTS */}

            <div className="space-y-3">
              <div>
                <h3 className="text-[11px] font-medium text-muted-foreground">
                  Attachments
                </h3>

                <p className="mt-1 text-[11px] text-muted-foreground">
                  Upload agreements, invoices, certifications or documents.
                </p>
              </div>

              <div className="rounded-xl border border-dashed border-border bg-muted/50 p-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={handleAttachmentUpload}
                />

                <Button
                  type="button"
                  variant="outline"
                  className="h-10 rounded-xl text-[12px]"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {pendingUploads.length > 0 ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="mr-2 h-4 w-4" />
                  )}
                  {pendingUploads.length > 0
                    ? `Uploading ${pendingUploads.length}…`
                    : "Upload Files"}
                </Button>

                {(form.attachments.length > 0 || pendingUploads.length > 0) && (
                  <div className="mt-4 space-y-2">
                    {/* In-flight upload skeleton rows */}
                    {pendingUploads.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-xl border border-border bg-background/40 px-3 py-2 transition-colors animate-in fade-in slide-in-from-top-1"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10">
                            <Loader2 className="h-4 w-4 animate-spin text-primary" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[12px] text-foreground">
                              {p.name}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              Uploading… {Math.round(p.progress)}%
                            </p>
                          </div>
                        </div>
                        <Progress
                          value={p.progress}
                          className="mt-2 h-1 bg-muted/40"
                        />
                      </div>
                    ))}

                    {form.attachments.map((attachment: any) => (
                      <div
                        key={attachment.id}
                        className="group flex items-center justify-between rounded-xl border border-border bg-background/40 px-3 py-2 transition-colors hover:border-primary/30 hover:bg-primary/[0.05]"
                      >
                        <button
                          type="button"
                          onClick={() => openAttachment(attachment)}
                          className="flex flex-1 items-center gap-3 text-left"
                          title="Click to open"
                        >
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10">
                            <FileText className="h-4 w-4 text-primary" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-[12px] text-foreground">
                              {attachment.name}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {attachment.size
                                ? `${Math.round(attachment.size / 1024)} KB · `
                                : ""}
                              Click to open
                            </p>
                          </div>
                        </button>

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-lg opacity-60 transition-opacity hover:opacity-100"
                          onClick={() => removeAttachment(attachment.id)}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-border px-4 py-4 sm:px-6">
          <Button
            variant="outline"
            onClick={onClose}
            className="h-10 rounded-xl px-5 text-[12px]"
          >
            Cancel
          </Button>

          <Button
            onClick={handleSave}
            className="h-10 rounded-xl px-5 text-[12px]"
          >
            {initialData ? "Save Changes" : "Create Shop"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
