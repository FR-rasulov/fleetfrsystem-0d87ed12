import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, MapPin, Phone, ShieldAlert, Store, Wrench } from "lucide-react";
import { toast } from "sonner";
import { useFleet } from "@/store/FleetContext";
import { Button } from "@/components/ui/button";
import { recommendShops } from "@/lib/shopRecommendations";
import type { Shop } from "@/types";

interface ShopRecommendationsProps {
  /** Present on an existing case: "Assign shop" uses the existing case-shop workflow. */
  caseId?: string;
  companyId: string;
  category: string;
  incidentLocation?: string;
  /** Intake mode: selected shop to link after the case is created. */
  selectedShopId?: string | null;
  onSelect?: (shop: Shop | null) => void;
}

export function ShopRecommendations({
  caseId,
  companyId,
  category,
  incidentLocation,
  selectedShopId,
  onSelect,
}: ShopRecommendationsProps) {
  const { state, addCaseShop } = useFleet();
  const [assigningId, setAssigningId] = useState<string | null>(null);

  const recommendations = useMemo(() => {
    if (!companyId) return [];
    return recommendShops({
      // state.shops is already scoped to the active organization by FleetContext.
      shops: state.shops,
      companyId,
      category,
      incidentLocation,
      preferredCompanyIdsByShop: state.shopCompanyPrefs,
    });
  }, [state.shops, state.shopCompanyPrefs, companyId, category, incidentLocation]);

  const linkedIds = useMemo(
    () =>
      new Set(
        state.caseShops
          .filter((cs) => cs.caseId === caseId && cs.shopId)
          .map((cs) => cs.shopId!),
      ),
    [state.caseShops, caseId],
  );

  const handleAssign = async (shop: Shop) => {
    if (!caseId || assigningId) return;
    setAssigningId(shop.id);
    const ok = await addCaseShop(caseId, shop);
    setAssigningId(null);
    if (ok) {
      toast.success(`${shop.name} assigned to this case`);
    } else {
      toast.error("Could not assign shop", {
        description: "The shop was not linked. Please try again.",
      });
    }
  };

  if (!companyId) {
    return (
      <div className="rounded-lg border border-border/60 bg-muted/20 px-3 py-2.5 text-xs text-muted-foreground">
        Select a company to see shop recommendations.
      </div>
    );
  }

  if (recommendations.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">No suitable shops found</p>
        <p className="mt-0.5">
          No active shop in this organization's directory matches recorded preference, service
          capability, or city/state.
        </p>
        <Link to="/shops" className="mt-1.5 inline-flex items-center gap-1 text-primary hover:underline">
          <Store className="h-3 w-3" /> Open shop directory
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">
          Ranked by recorded company preference, confirmed service capability, and city/state
          match. No distance or travel time is estimated.
        </p>
        <Link to="/shops" className="shrink-0 text-[11px] text-primary hover:underline">
          Directory
        </Link>
      </div>
      {recommendations.map((rec) => {
        const shop = rec.shop;
        const linked = linkedIds.has(shop.id);
        const selected = selectedShopId === shop.id;
        const busy = assigningId === shop.id;
        return (
          <div
            key={shop.id}
            className="rounded-lg border border-border/60 bg-card px-3 py-2.5 text-sm"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium truncate">{shop.name}</p>
                {(shop.city || shop.state) && (
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                    <MapPin className="h-3 w-3 shrink-0" />
                    {[shop.city, shop.state].filter(Boolean).join(", ")}
                  </p>
                )}
              </div>
              <span className="shrink-0 rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                {shop.status}
              </span>
            </div>

            <ul className="mt-2 space-y-1">
              {rec.reasons.map((reason) => (
                <li key={reason} className="flex items-start gap-1.5 text-[11px] text-foreground/85">
                  <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" />
                  <span>{reason}</span>
                </li>
              ))}
              {rec.uncertainties.map((u) => (
                <li key={u} className="flex items-start gap-1.5 text-[11px] text-amber-600 dark:text-amber-400">
                  <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0" />
                  <span>{u}</span>
                </li>
              ))}
            </ul>

            {(rec.phone || rec.hourlyRate != null || rec.discountNotes) && (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                {rec.phone && (
                  <a href={`tel:${rec.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 hover:text-foreground">
                    <Phone className="h-3 w-3" /> {rec.phone}
                  </a>
                )}
                {rec.hourlyRate != null && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Wrench className="h-3 w-3" /> ${rec.hourlyRate}/hr recorded rate
                  </span>
                )}
                {rec.discountNotes && <span className="truncate max-w-full">{rec.discountNotes}</span>}
              </div>
            )}

            <div className="mt-2.5 flex items-center justify-end gap-2">
              {caseId ? (
                linked ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-primary">
                    <Check className="h-3 w-3" /> Assigned
                  </span>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={!!assigningId}
                    onClick={() => void handleAssign(shop)}
                  >
                    {busy ? "Assigning…" : "Assign shop"}
                  </Button>
                )
              ) : (
                <Button
                  size="sm"
                  variant={selected ? "default" : "outline"}
                  className="h-7 text-xs"
                  onClick={() => onSelect?.(selected ? null : shop)}
                >
                  {selected ? (
                    <>
                      <Check className="mr-1 h-3 w-3" /> Selected
                    </>
                  ) : (
                    "Select shop"
                  )}
                </Button>
              )}
            </div>
          </div>
        );
      })}
      {!caseId && (
        <p className="text-[11px] text-muted-foreground">
          Selecting a shop does not assign it automatically. It will be linked when you create the
          case. Manual selection stays available under Linked Shops.
        </p>
      )}
    </div>
  );
}
