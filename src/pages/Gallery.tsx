import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useFleet } from "@/store/FleetContext";
import { useAuth } from "@/hooks/useAuth";
import { logActivity } from "@/lib/activity";
import { useNavigate } from "react-router-dom";
import {
  Search,
  Image as ImageIcon,
  Video,
  FileText,
  Download,
  ExternalLink,
  Trash2,
  CheckSquare,
  Square,
  X,
  Loader2,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Lightbox } from "@/components/Lightbox";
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
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { useDebounce } from "@/hooks/useDebounce";
import { attachmentAlt } from "@/lib/fileUtils";

type EntityType = "case" | "company" | "vehicle" | "shop";
type FilterTab =
  | "all"
  | "cases"
  | "companies"
  | "vehicles"
  | "shops"
  | "images"
  | "videos"
  | "files";

interface DBAttachment {
  id: string;
  entity_type: EntityType;
  entity_id: string;
  name: string;
  description: string | null;
  url: string;
  storage_path: string | null;
  file_type: "image" | "video" | "file";
  created_at: string;
}

/** Attachment shape embedded on cases, companies, vehicles and shops. */
interface EmbeddedAttachment {
  id: string;
  name: string;
  description?: string;
  url: string;
  storagePath?: string;
  type?: string;
  createdAt?: string;
}

export default function Gallery() {
  const { state, deleteAttachmentEverywhere } = useFleet();
  const { organizationId } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<DBAttachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<FilterTab>("all");
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounce(searchInput, 200);
  const [lightbox, setLightbox] = useState<{
    url: string;
    type: "image" | "video";
    name?: string;
  } | null>(null);

  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState<DBAttachment | null>(null);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteProgress, setDeleteProgress] = useState({ done: 0, total: 0 });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      // Attachments belong to the active tenant; never list another org's files.
      // organization_id ships with the organizations migration and is not in the
      // generated types yet, so this one query stays untyped.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const client = supabase as any;
      let query = client
        .from("attachments")
        .select("*")
        .order("created_at", { ascending: false });
      if (organizationId) query = query.eq("organization_id", organizationId);
      const { data, error } = await query;
      if (!cancelled) {
        if (error) console.error("[Gallery] load:", error);
        setItems((data as DBAttachment[]) || []);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [organizationId]);

  const embedded = useMemo(() => {
    const out: DBAttachment[] = [];
    state.cases.forEach((c) =>
      (c.attachments || []).forEach((a: EmbeddedAttachment) =>
        out.push({
          id: `case-emb-${a.id}`,
          entity_type: "case",
          entity_id: c.id,
          name: a.name,
          description: a.description || null,
          url: a.url,
          storage_path: a.storagePath || null,
          file_type: (a.type as DBAttachment["file_type"]) || "file",
          created_at: a.createdAt || c.createdAt,
        }),
      ),
    );
    state.companies.forEach((c) =>
      (c.attachments || []).forEach((a: EmbeddedAttachment) =>
        out.push({
          id: `co-emb-${a.id}`,
          entity_type: "company",
          entity_id: c.id,
          name: a.name,
          description: a.description || null,
          url: a.url,
          storage_path: a.storagePath || null,
          file_type: (a.type as DBAttachment["file_type"]) || "file",
          created_at: a.createdAt || c.createdAt,
        }),
      ),
    );
    state.vehicles.forEach((v) =>
      (v.attachments || []).forEach((a: EmbeddedAttachment) =>
        out.push({
          id: `veh-emb-${a.id}`,
          entity_type: "vehicle",
          entity_id: v.id,
          name: a.name,
          description: a.description || null,
          url: a.url,
          storage_path: a.storagePath || null,
          file_type: (a.type as DBAttachment["file_type"]) || "file",
          created_at: a.createdAt || new Date().toISOString(),
        }),
      ),
    );
    (state.shops || []).forEach((s) =>
      (s.attachments || []).forEach((a: EmbeddedAttachment) =>
        out.push({
          id: `shop-emb-${a.id}`,
          entity_type: "shop",
          entity_id: s.id,
          name: a.name,
          description: a.description || null,
          url: a.url,
          storage_path: a.storagePath || null,
          file_type:
            a.type &&
            (a.type === "image" || a.type === "video" || a.type === "file")
              ? a.type
              : typeof a.type === "string" && a.type.startsWith("image")
                ? "image"
                : typeof a.type === "string" && a.type.startsWith("video")
                  ? "video"
                  : "file",
          created_at: a.createdAt || s.createdAt,
        }),
      ),
    );
    return out;
  }, [state.cases, state.companies, state.vehicles, state.shops]);

  const all = useMemo(() => {
    const seen = new Set<string>();

    return [...items, ...embedded].filter((a) => {
      const key = [a.entity_type, a.entity_id, a.storage_path || a.url].join(
        "::",
      );

      if (seen.has(key)) return false;

      seen.add(key);
      return true;
    });
  }, [items, embedded]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((a) => {
      if (tab === "cases" && a.entity_type !== "case") return false;
      if (tab === "companies" && a.entity_type !== "company") return false;
      if (tab === "vehicles" && a.entity_type !== "vehicle") return false;
      if (tab === "shops" && a.entity_type !== "shop") return false;
      if (tab === "images" && a.file_type !== "image") return false;
      if (tab === "videos" && a.file_type !== "video") return false;
      if (tab === "files" && a.file_type !== "file") return false;
      if (!q) return true;
      const owner = ownerLabel(a, state);
      const hay = [a.name, a.description || "", a.entity_type, owner]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [all, tab, search, state]);

  const media = filtered.filter(
    (a) => a.file_type === "image" || a.file_type === "video",
  );
  const docs = filtered.filter((a) => a.file_type === "file");

  const counts = useMemo(
    () => ({
      all: all.length,
      cases: all.filter((a) => a.entity_type === "case").length,
      companies: all.filter((a) => a.entity_type === "company").length,
      vehicles: all.filter((a) => a.entity_type === "vehicle").length,
      shops: all.filter((a) => a.entity_type === "shop").length,
      images: all.filter((a) => a.file_type === "image").length,
      videos: all.filter((a) => a.file_type === "video").length,
      files: all.filter((a) => a.file_type === "file").length,
    }),
    [all],
  );

  const tabs: { key: FilterTab; label: string; icon?: React.ReactNode }[] = [
    { key: "all", label: "All" },
    { key: "cases", label: "Cases" },
    { key: "companies", label: "Companies" },
    { key: "vehicles", label: "Vehicles" },
    { key: "shops", label: "Shops" },
    { key: "images", label: "Images", icon: <ImageIcon className="h-3 w-3" /> },
    { key: "videos", label: "Videos", icon: <Video className="h-3 w-3" /> },
    {
      key: "files",
      label: "Files/PDFs",
      icon: <FileText className="h-3 w-3" />,
    },
  ];

  const goToOwner = (a: DBAttachment) => {
    if (a.entity_type === "case") navigate(`/cases/${a.entity_id}`);
    else if (a.entity_type === "company")
      navigate(`/companies?company=${a.entity_id}`);
    else if (a.entity_type === "shop") navigate(`/shops`);
    else if (a.entity_type === "vehicle") {
      const v = state.vehicles.find((vh) => vh.id === a.entity_id);
      if (v) navigate(`/companies?company=${v.companyId}`);
    }
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelected(new Set());
  };

  const selectAllGlobal = () => {
    // Select EVERY attachment across the app, ignoring tab/search filters.
    setSelected(new Set(all.map((a) => a.id)));
  };

  const deselectAll = () => setSelected(new Set());

  const performDelete = async (atts: DBAttachment[]) => {
    if (!atts.length) return;
    setDeleting(true);
    setDeleteProgress({ done: 0, total: atts.length });
    // Sequential — deleteAttachmentEverywhere mutates shared state; parallel
    // would race. stateRef inside FleetContext keeps each step fresh.
    for (let i = 0; i < atts.length; i++) {
      const a = atts[i];
      const isEmbedded =
        a.id.startsWith("case-emb-") ||
        a.id.startsWith("co-emb-") ||
        a.id.startsWith("veh-emb-") ||
        a.id.startsWith("shop-emb-");
      try {
        await deleteAttachmentEverywhere({
          id: isEmbedded ? undefined : a.id,
          url: a.url,
          storagePath: a.storage_path || undefined,
        });
      } catch (e) {
        console.error("[Gallery] delete failed", a.id, e);
      }
      setDeleteProgress({ done: i + 1, total: atts.length });
    }
    // Log each deleted attachment
    for (const a of atts) {
      logActivity({ action: "file.deleted", entityType: a.entity_type, entityId: a.entity_id, metadata: { fileName: a.name, fileType: a.file_type, galleryDelete: "true" } });
    }

    const keys = new Set(
      atts.map((a) =>
        [a.entity_type, a.entity_id, a.storage_path || a.url].join("::"),
      ),
    );

    setItems((prev) =>
      prev.filter((p) => {
        const key = [p.entity_type, p.entity_id, p.storage_path || p.url].join(
          "::",
        );

        return !keys.has(key);
      }),
    );
    setSelected(new Set());
    setDeleting(false);
    setDeleteProgress({ done: 0, total: 0 });
    setConfirmDelete(null);
    setConfirmBulk(false);
  };

  return (
    <div className="max-w-[1400px] mx-auto animate-fade-in">
      {lightbox && (
        <Lightbox
          url={lightbox.url}
          type={lightbox.type}
          name={lightbox.name}
          onClose={() => setLightbox(null)}
        />
      )}

      <AlertDialog
        open={!!confirmDelete}
        onOpenChange={(v) => !v && setConfirmDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this file?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-medium text-foreground">
                {confirmDelete?.name}
              </span>{" "}
              will be permanently removed from storage and any case, company, or
              vehicle that references it. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={() => confirmDelete && performDelete([confirmDelete])}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              <div className="flex items-center gap-2">
                {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
                {deleting ? "Deleting…" : "Delete"}
              </div>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={confirmBulk}
        onOpenChange={(v) => !v && setConfirmBulk(false)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selected.size} files?</AlertDialogTitle>
            <AlertDialogDescription>
              All selected files will be permanently removed from storage and
              any case, company, or vehicle that references them. This cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleting && deleteProgress.total > 0 && (
            <div className="space-y-1.5 px-1 pb-1">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>
                  Deleting {deleteProgress.done}/{deleteProgress.total}…
                </span>
                <span>
                  {Math.round(
                    (deleteProgress.done / deleteProgress.total) * 100,
                  )}
                  %
                </span>
              </div>
              <Progress
                value={(deleteProgress.done / deleteProgress.total) * 100}
                className="h-1.5"
              />
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={() => {
                // Use `all` (global), not `filtered`, so Select All works across
                // every tab/search filter even when items aren't currently visible.
                const toDel = all.filter((a) => selected.has(a.id));
                performDelete(toDel);
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              <div className="flex items-center gap-2">
                {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
                {deleting
                  ? `Deleting ${deleteProgress.done}/${deleteProgress.total}…`
                  : `Delete ${selected.size}`}
              </div>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Gallery</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {counts.all} files across cases, companies, and vehicles
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">              {selectMode ? (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={deleting}
                onClick={
                  selected.size === all.length ? deselectAll : selectAllGlobal
                }
                title={`Select all ${all.length} files across the app`}
                className="text-xs h-8"
              >
                <CheckSquare className="h-3.5 w-3.5 mr-1" />
                {selected.size === all.length && all.length > 0
                  ? "Deselect all"
                  : `Select all (${all.length})`}
              </Button>
              <Button
                variant="destructive"
                size="sm"
                disabled={selected.size === 0 || deleting}
                onClick={() => setConfirmBulk(true)}
                className={cn(
                  "transition-colors duration-300 text-xs h-8",
                  deleting && "opacity-70 cursor-not-allowed",
                )}
              >
                {deleting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                    Deleting {deleteProgress.done}/{deleteProgress.total}…
                  </>
                ) : (
                  <>
                    <Trash2 className="h-3.5 w-3.5 mr-1" />
                    Delete ({selected.size})
                  </>
                )}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={exitSelectMode}
                disabled={deleting}
                className="text-xs h-8"
              >
                <X className="h-3.5 w-3.5 mr-1" /> Cancel
              </Button>
            </>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelectMode(true)}
              className="text-xs h-8 w-full sm:w-auto"
            >
              <CheckSquare className="h-3.5 w-3.5 mr-1" /> Select
            </Button>
          )}
        </div>
      </div>

      <div className="sticky top-0 z-20 -mx-1 px-1 py-3 bg-background/85 backdrop-blur border-b border-border mb-4 space-y-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search filenames, descriptions, owners…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-9 h-9"
          />
        </div>
        {/* Mobile: scrollable tab bar */}
        <div className="flex md:hidden gap-1 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-none">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors shrink-0",
                tab === t.key
                  ? "bg-primary/10 border-primary/40 text-primary"
                  : "bg-card border-border text-muted-foreground hover:text-foreground hover:border-primary/20",
              )}
            >
              {t.icon}
              {t.label}
              <span className="ml-0.5 opacity-60">{counts[t.key]}</span>
            </button>
          ))}
        </div>
        {/* Desktop: wrapped tab bar */}
        <div className="hidden md:flex flex-wrap gap-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors",
                tab === t.key
                  ? "bg-primary/10 border-primary/40 text-primary"
                  : "bg-card border-border text-muted-foreground hover:text-foreground hover:border-primary/20",
              )}
            >
              {t.icon}
              {t.label}
              <span className="ml-0.5 opacity-60">{counts[t.key]}</span>
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="surface-1 rounded-lg border border-border p-12 text-center text-sm text-muted-foreground">
          Loading…
        </div>
      ) : filtered.length === 0 ? (
        <div className="surface-1 rounded-lg border border-border p-12 text-center">
          <ImageIcon className="h-8 w-8 text-muted-foreground/40 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">
            No files match your filters.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {media.length > 0 && (
            <section>
              <h2 className="text-xs font-semibold text-muted-foreground mb-2.5">
                Media · {media.length}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5">
                {media.map((a) => {
                  const owner = ownerLabel(a, state);
                  const isSelected = selected.has(a.id);
                  return (
                    <div
                      key={a.id}
                      className={cn(
                        "group relative aspect-square overflow-hidden rounded-lg border bg-muted/30 transition-colors",
                        isSelected
                          ? "border-primary ring-2 ring-primary/40"
                          : "border-border hover:border-primary/30 hover:shadow-lg",
                      )}
                    >
                      <button
                        onClick={() =>
                          selectMode
                            ? toggleSelect(a.id)
                            : setLightbox({
                                url: a.url,
                                type: a.file_type as "image" | "video",
                                name: a.name,
                              })
                        }
                        className="absolute inset-0 w-full h-full"
                      >
                        {a.file_type === "image" ? (
                          <img
                            src={a.url}
                            alt={attachmentAlt(a.name)}
                            loading="lazy"
                            className="w-full h-full object-cover transition-opacity duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-black/40">
                            <video
                              src={a.url}
                              muted
                              className="w-full h-full object-cover"
                            />
                            <Video className="absolute h-8 w-8 text-white/80 drop-shadow" />
                          </div>
                        )}
                      </button>
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                        <p className="text-[11px] text-white truncate font-medium">
                          {a.name}
                        </p>
                        <p className="text-[11px] text-white/70 truncate">
                          {owner}
                        </p>
                      </div>
                      <span className="absolute top-1.5 left-1.5 text-[11px] px-1.5 py-0.5 rounded bg-background/80 backdrop-blur text-muted-foreground border border-border">
                        {a.entity_type}
                      </span>
                      {selectMode ? (
                        <button
                          onClick={() => toggleSelect(a.id)}
                          className="absolute top-1.5 right-1.5 bg-background/90 rounded p-1 border border-border"
                        >
                          {isSelected ? (
                            <CheckSquare className="h-3.5 w-3.5 text-primary" />
                          ) : (
                            <Square className="h-3.5 w-3.5 text-muted-foreground" />
                          )}
                        </button>
                      ) : (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDelete(a);
                          }}
                          className="absolute top-1.5 right-1.5 bg-background/90 rounded p-1 border border-border opacity-0 group-hover:opacity-100 transition-opacity text-destructive hover:bg-destructive hover:text-destructive-foreground"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {docs.length > 0 && (
            <section>
              <h2 className="text-xs font-semibold text-muted-foreground mb-2.5">
                Files & Documents · {docs.length}
              </h2>
              <div className="surface-1 rounded-lg border border-border overflow-x-auto">
                <table className="w-full min-w-[500px]">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      {selectMode && <th className="w-10 px-3 py-2.5" />}
                      <th className="text-left text-[11px] font-medium text-muted-foreground px-3 py-2.5">
                        Name
                      </th>
                      <th className="text-left text-[11px] font-medium text-muted-foreground px-3 py-2.5 hidden md:table-cell">
                        Owner
                      </th>
                      <th className="text-left text-[11px] font-medium text-muted-foreground px-3 py-2.5 hidden lg:table-cell">
                        Description
                      </th>
                      <th className="text-left text-[11px] font-medium text-muted-foreground px-3 py-2.5 hidden sm:table-cell">
                        Date
                      </th>
                      <th className="text-right text-[11px] font-medium text-muted-foreground px-3 py-2.5">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {docs.map((a) => {
                      const isSelected = selected.has(a.id);
                      return (
                        <tr
                          key={a.id}
                          className={cn(
                            "group transition-colors",
                            isSelected ? "bg-primary/5" : "hover:bg-accent/30",
                          )}
                        >
                          {selectMode && (
                            <td className="px-3 py-2.5">
                              <button onClick={() => toggleSelect(a.id)}>
                                {isSelected ? (
                                  <CheckSquare className="h-4 w-4 text-primary" />
                                ) : (
                                  <Square className="h-4 w-4 text-muted-foreground" />
                                )}
                              </button>
                            </td>
                          )}
                          <td className="px-3 py-2.5 text-sm">
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <a
                                href={a.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="truncate hover:text-primary"
                              >
                                {a.name}
                              </a>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-xs hidden md:table-cell">
                            <button
                              onClick={() => goToOwner(a)}
                              className="text-primary hover:underline truncate inline-block max-w-[200px] align-middle"
                            >
                              {ownerLabel(a, state)}
                            </button>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-muted-foreground hidden lg:table-cell truncate max-w-[300px]">
                            {a.description || "—"}
                          </td>
                          <td className="px-3 py-2.5 text-xs text-muted-foreground hidden sm:table-cell whitespace-nowrap">
                            {format(new Date(a.created_at), "MMM d, yyyy")}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center justify-end gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                              <a
                                href={a.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-muted-foreground hover:text-foreground p-1"
                                title="Open"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                              <a
                                href={a.url}
                                download={a.name}
                                className="text-muted-foreground hover:text-foreground p-1"
                                title="Download"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </a>
                              {!selectMode && (
                                <button
                                  onClick={() => setConfirmDelete(a)}
                                  className="text-muted-foreground hover:text-destructive p-1"
                                  title="Delete"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function ownerLabel(
  a: DBAttachment,
  state: ReturnType<typeof useFleet>["state"],
): string {
  if (a.entity_type === "case") {
    const c = state.cases.find((x) => x.id === a.entity_id);
    return c ? `Case #${c.caseNumber}` : "Case";
  }
  if (a.entity_type === "company") {
    const c = state.companies.find((x) => x.id === a.entity_id);
    return c ? `Company · ${c.name}` : "Company";
  }
  if (a.entity_type === "shop") {
    const s = (state.shops || []).find((x) => x.id === a.entity_id);
    return s ? `Shop · ${s.name}` : "Shop";
  }
  const v = state.vehicles.find((x) => x.id === a.entity_id);
  return v ? `${v.type} ${v.unitNumber}` : "Vehicle";
}
