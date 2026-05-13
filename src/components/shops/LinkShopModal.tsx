import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Search, Check, MapPin, Phone } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Shop } from "@/types";
import { useFleet } from "@/store/FleetContext";

interface LinkShopModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  caseId: string;
  onLink: (shop: Shop) => void;
}

/**
 * Premium modal to link a shop to a case.
 * Reuses the same filter logic as the Shops page (search + state + status + service).
 * Already-linked shops remain visible but disabled.
 */
export function LinkShopModal({
  open,
  onOpenChange,
  caseId,
  onLink,
}: LinkShopModalProps) {
  const { state } = useFleet();
  const shops = state.shops;
  const linkedIds = useMemo(
    () =>
      new Set(
        state.caseShops
          .filter((cs) => cs.caseId === caseId && cs.shopId)
          .map((cs) => cs.shopId!),
      ),
    [state.caseShops, caseId],
  );

  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [serviceFilter, setServiceFilter] = useState("all");

  const [showAllShops, setShowAllShops] = useState(false);

  const states = useMemo(
    () =>
      [
        ...new Set(shops.map((s) => s.state).filter(Boolean) as string[]),
      ].sort(),
    [shops],
  );
  const services = useMemo(
    () => [...new Set(shops.flatMap((s) => s.services || []))].sort(),
    [shops],
  );

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    return shops.filter((shop) => {
      const blob = [
        shop.name,
        shop.city,
        shop.state,
        shop.phone,
        shop.email,
        shop.address,
        shop.status,
        ...(shop.services || []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (q && !blob.includes(q)) return false;
      if (stateFilter !== "all" && shop.state !== stateFilter) return false;
      if (statusFilter !== "all" && shop.status !== statusFilter) return false;
      if (
        serviceFilter !== "all" &&
        !(shop.services || []).includes(serviceFilter)
      )
        return false;
      return true;
    });
  }, [shops, query, stateFilter, statusFilter, serviceFilter]);

  const hasFilters =
    query.trim() ||
    stateFilter !== "all" ||
    statusFilter !== "all" ||
    serviceFilter !== "all";

  const displayedShops =
    hasFilters || showAllShops ? filtered : filtered.slice(0, 10);

  const renderRow = (shop: Shop) => {
    const linked = linkedIds.has(shop.id);
    return (
      <button
        key={shop.id}
        type="button"
        disabled={linked}
        onClick={() => !linked && onLink(shop)}
        className={`w-full text-left px-3 py-2.5 rounded-lg border transition-all ${
          linked
            ? "bg-muted/20 border-border/40 opacity-60 cursor-not-allowed"
            : "bg-background/40 border-border hover:border-primary/40 hover:bg-primary/[0.05]"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium truncate">{shop.name}</p>
            <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5 truncate">
              <MapPin className="h-3 w-3 shrink-0" />
              {shop.address ||
                [shop.city, shop.state].filter(Boolean).join(", ") ||
                "—"}
            </p>
            {shop.phone && (
              <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                <Phone className="h-3 w-3" />
                {shop.phone}
              </p>
            )}
          </div>
          {linked && (
            <span className="text-[10px] uppercase tracking-wider text-primary/70 flex items-center gap-1 shrink-0 mt-0.5">
              <Check className="h-3 w-3" /> Already linked
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl bg-[#0B0D12] border-border p-0 overflow-hidden">
        <DialogHeader className="px-5 py-4 border-b border-border">
          <DialogTitle>Link a shop to this case</DialogTitle>
          <DialogDescription className="sr-only">
            Search and select a repair shop from the directory to link it to the current case.
          </DialogDescription>
        </DialogHeader>

        <div className="px-5 py-3 border-b border-border space-y-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search shops by name, city, service…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-8 h-9"
              autoFocus
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Select value={stateFilter} onValueChange={setStateFilter}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="State" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All states</SelectItem>
                {states.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="Active">Active</SelectItem>
                <SelectItem value="Preferred">Preferred</SelectItem>
                <SelectItem value="Inactive">Inactive</SelectItem>
                <SelectItem value="Blocked">Blocked</SelectItem>
              </SelectContent>
            </Select>
            <Select value={serviceFilter} onValueChange={setServiceFilter}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Service" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All services</SelectItem>
                {services.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="max-h-[60vh] overflow-y-auto px-5 py-3 space-y-4">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground/70 font-semibold mb-2">
              {hasFilters
                ? `${filtered.length} result${filtered.length === 1 ? "" : "s"}`
                : "Recently added"}
            </p>
            {filtered.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">
                No shops found
              </p>
            ) : (
              <>
                <motion.div
                  layout
                  transition={{
                    layout: {
                      duration: 0.28,
                      ease: [0.22, 1, 0.36, 1],
                    },
                  }}
                  className="space-y-1.5"
                >
                  <AnimatePresence initial={false}>
                    {displayedShops.map((shop) => (
                      <motion.div
                        key={shop.id}
                        layout
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{
                          duration: 0.18,
                          ease: "easeOut",
                        }}
                      >
                        {renderRow(shop)}
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </motion.div>

                {!hasFilters && filtered.length > 10 && (
                  <div className="flex justify-center pt-3">
                    <button
                      type="button"
                      onClick={() => setShowAllShops((prev) => !prev)}
                      className="
                            text-[11px]
                            font-medium
                            uppercase
                            tracking-[0.16em]
                            text-primary/70
                            hover:text-primary
                            transition-colors
                            active:scale-[0.98]
                          "
                    >
                      {showAllShops
                        ? "Show less"
                        : `Show all shops (${filtered.length})`}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
