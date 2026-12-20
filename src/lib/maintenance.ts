import type { Vehicle } from "@/types";

/** Color tier for "remaining miles" until next oil change. */
export function remainingTone(remaining: number): { label: string; cls: string; bar: string } {
  if (remaining <= 1000) return { label: "Critical", cls: "text-rose-500 border-rose-500/30 bg-rose-500/10", bar: "bg-rose-500" };
  if (remaining <= 5000) return { label: "Warning", cls: "text-amber-500 border-amber-500/30 bg-amber-500/10", bar: "bg-amber-500" };
  return { label: "Healthy", cls: "text-emerald-500 border-emerald-500/30 bg-emerald-500/10", bar: "bg-emerald-500" };
}

/** Compute next + remaining miles (returns null when not enough data). */
export function computeMaintenance(v: Vehicle) {
  const interval = Number(v.oilChangeInterval) || 0;
  const last = Number(v.lastOilChangeMileage);
  const current = Number(v.currentMileage);
  if (!interval) return null;
  // Without a last-change baseline or a current odometer reading there is no
  // honest "next due" — treating the missing baseline as 0 marked every new
  // truck as thousands of miles overdue.
  if (!Number.isFinite(last) || !Number.isFinite(current)) return null;
  const next = last + interval;
  const remaining = next - current;
  const pct = Math.max(0, Math.min(1, (current - last) / interval));
  return { next, remaining, pct };
}
