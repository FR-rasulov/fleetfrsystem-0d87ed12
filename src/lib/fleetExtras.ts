import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Schemaless operational extensions kept in the shared `app_config` store.
 *
 * These live outside the vehicle/payment/shop rows on purpose: they add new
 * tracking without a destructive schema change, they are shared by every
 * dispatcher (not just this browser), and they survive reloads.
 */

export interface PmItem {
  id: string;
  /** Fluid / system being serviced, e.g. "Brakes", "Coolant". */
  type: string;
  /** Miles between services. */
  intervalMiles?: number;
  /** Days between services (for time-based items like DOT brake checks). */
  intervalDays?: number;
  lastServiceMileage?: number;
  lastServiceDate?: string;
  notes?: string;
}

export type InspectionPointResult = "ok" | "issue" | "na";

export interface InspectionCheckItem {
  id: string;
  label: string;
  result: InspectionPointResult;
  note?: string;
}

export interface PaymentBreakdown {
  parts?: number;
  labor?: number;
  towing?: number;
  other?: number;
}

export interface ShopExtra {
  /** Per-service labor rate overrides, e.g. [{ service: 'Brakes', rate: 165 }]. */
  serviceRates?: { service: string; rate: number }[];
  /** Vendor vetting metadata. */
  insuranceExpiresAt?: string;
  w9OnFile?: boolean;
  vettingNotes?: string;
}

/** Standard multi-point weekly walk-around used by the inspection editor. */
export const DEFAULT_INSPECTION_POINTS = [
  "Brakes & air pressure",
  "Tires & tread depth",
  "Lights & reflectors",
  "Coupling / fifth wheel",
  "Fluid levels & leaks",
  "Mirrors & windshield",
  "Horn & backup alarm",
  "Fire extinguisher & triangles",
  "Load securement",
  "Cab / ELD & paperwork",
];

export const PM_SERVICE_TYPES = [
  "Brakes",
  "Coolant",
  "Transmission Fluid",
  "Differential Fluid",
  "Power Steering",
  "DEF / DPF",
  "Tires",
  "Air Dryer",
  "Other",
];

const KEYS = {
  pm: "pm_items",
  checks: "inspection_checklists",
  payments: "payment_breakdowns",
  shops: "shop_extras",
} as const;

type StoreKey = (typeof KEYS)[keyof typeof KEYS];

interface ConfigResult {
  data: { value: unknown } | null;
  error: { message: string } | null;
}
interface ConfigTable {
  select: (columns: string) => {
    eq: (column: string, value: string) => {
      maybeSingle: () => Promise<ConfigResult>;
    };
  };
  upsert: (row: { key: string; value: unknown }) => Promise<{
    error: { message: string } | null;
  }>;
}

const configTable = (): ConfigTable =>
  (supabase as unknown as { from: (table: string) => ConfigTable }).from(
    "app_config",
  );

async function loadStore<T>(key: StoreKey): Promise<Record<string, T>> {
  const { data, error } = await configTable()
    .select("value")
    .eq("key", key)
    .maybeSingle();
  if (error) {
    console.warn(`[fleetExtras] load ${key} failed`, error.message);
    return {};
  }
  const value = data?.value;
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, T>)
    : {};
}

async function saveStore<T>(key: StoreKey, value: Record<string, T>) {
  const { error } = await configTable().upsert({ key, value });
  if (error) console.warn(`[fleetExtras] save ${key} failed`, error.message);
}

export function useFleetExtras() {
  const [pmItems, setPmItemsState] = useState<Record<string, PmItem[]>>({});
  const [inspectionChecks, setInspectionChecksState] = useState<
    Record<string, InspectionCheckItem[]>
  >({});
  const [paymentBreakdowns, setPaymentBreakdownsState] = useState<
    Record<string, PaymentBreakdown>
  >({});
  const [shopExtras, setShopExtrasState] = useState<Record<string, ShopExtra>>(
    {},
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [pm, checks, pays, shops] = await Promise.all([
        loadStore<PmItem[]>(KEYS.pm),
        loadStore<InspectionCheckItem[]>(KEYS.checks),
        loadStore<PaymentBreakdown>(KEYS.payments),
        loadStore<ShopExtra>(KEYS.shops),
      ]);
      if (cancelled) return;
      setPmItemsState(pm);
      setInspectionChecksState(checks);
      setPaymentBreakdownsState(pays);
      setShopExtrasState(shops);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setPmItems = useCallback((vehicleId: string, items: PmItem[]) => {
    setPmItemsState((prev) => {
      const next = { ...prev, [vehicleId]: items };
      void saveStore(KEYS.pm, next);
      return next;
    });
  }, []);

  const setInspectionChecks = useCallback(
    (vehicleId: string, weekStart: string, items: InspectionCheckItem[]) => {
      const key = `${vehicleId}::${weekStart}`;
      setInspectionChecksState((prev) => {
        const next = { ...prev, [key]: items };
        void saveStore(KEYS.checks, next);
        return next;
      });
    },
    [],
  );

  const setPaymentBreakdown = useCallback(
    (paymentId: string, breakdown: PaymentBreakdown | null) => {
      setPaymentBreakdownsState((prev) => {
        const next = { ...prev };
        if (
          !breakdown ||
          (!breakdown.parts && !breakdown.labor && !breakdown.towing && !breakdown.other)
        ) {
          delete next[paymentId];
        } else {
          next[paymentId] = breakdown;
        }
        void saveStore(KEYS.payments, next);
        return next;
      });
    },
    [],
  );

  const setShopExtra = useCallback((shopId: string, extra: ShopExtra) => {
    setShopExtrasState((prev) => {
      const next = { ...prev, [shopId]: extra };
      void saveStore(KEYS.shops, next);
      return next;
    });
  }, []);

  return {
    pmItems,
    inspectionChecks,
    paymentBreakdowns,
    shopExtras,
    loading,
    setPmItems,
    setInspectionChecks,
    setPaymentBreakdown,
    setShopExtra,
  };
}

/** Suffix used to keep one inspection checklist per vehicle-week. */
export function inspectionCheckKey(vehicleId: string, weekStart: string) {
  return `${vehicleId}::${weekStart}`;
}

/** Remaining miles/days for a scheduled PM item (null when not configured). */
export function pmItemRemaining(
  item: PmItem,
  currentMileage?: number,
): { miles: number | null; days: number | null } {
  const miles =
    item.intervalMiles && item.intervalMiles > 0 && item.lastServiceMileage != null
      ? item.lastServiceMileage + item.intervalMiles - (currentMileage ?? 0)
      : null;
  const days =
    item.intervalDays && item.intervalDays > 0 && item.lastServiceDate
      ? Math.ceil(
          (new Date(item.lastServiceDate).getTime() +
            item.intervalDays * 86400000 -
            Date.now()) /
            86400000,
        )
      : null;
  return { miles, days };
}
