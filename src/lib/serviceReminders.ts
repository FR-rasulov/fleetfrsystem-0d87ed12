import type { Vehicle } from "@/types";
import { computeMaintenance } from "@/lib/maintenance";
import { computeDocumentStatus, getActiveInspection } from "@/lib/compliance";

/**
 * Default starting thresholds. These are configurable defaults, not confirmed
 * business requirements.
 */
export const DEFAULT_PM_THRESHOLD_MILES = 500;
export const DEFAULT_DOT_THRESHOLD_DAYS = 30;
/** Mileage older than this is treated as stale and cannot confirm a "safe" PM state. */
export const DEFAULT_MILEAGE_STALE_DAYS = 30;

export type ReminderState = "due_soon" | "due_now" | "overdue" | "missing";

export interface ServiceReminder {
  kind: "pm" | "dot";
  state: ReminderState;
  label: string;
  summary: string;
  detail: string;
  remainingMiles?: number;
  remainingDays?: number;
  sourceDate?: string;
  sourceLabel: string;
}

export interface ServiceReminderOptions {
  now?: Date;
  pmThresholdMiles?: number;
  dotThresholdDays?: number;
  mileageStaleDays?: number;
}

const MS_DAY = 86400000;

export function reminderStateLabel(state: ReminderState): string {
  switch (state) {
    case "due_soon":
      return "Due Soon";
    case "due_now":
      return "Due Now";
    case "overdue":
      return "Overdue";
    default:
      return "Missing Information";
  }
}

function dateOnly(iso?: string): string {
  if (!iso) return "—";
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(iso);
  if (m) return m[1];
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().slice(0, 10);
}

function computePmReminder(vehicle: Vehicle, opts: Required<ServiceReminderOptions>): ServiceReminder | null {
  if (!vehicle.maintenanceEnabled) return null;
  const m = computeMaintenance(vehicle);
  if (!m) {
    return {
      kind: "pm",
      state: "missing",
      label: reminderStateLabel("missing"),
      summary: "PM schedule incomplete",
      detail: "Current mileage, oil change interval, or last oil change mileage is not recorded. PM status cannot be confirmed.",
      sourceLabel: "Maintenance record",
    };
  }

  const recordedAt = vehicle.currentMileageDate;
  if (!recordedAt) {
    return {
      kind: "pm",
      state: "missing",
      label: reminderStateLabel("missing"),
      summary: "Mileage date missing",
      detail: `Next PM is ${m.next.toLocaleString()} mi, but the odometer reading has no recorded date. PM status cannot be confirmed.`,
      remainingMiles: m.remaining,
      sourceLabel: "Odometer reading date",
    };
  }
  const recordedTime = new Date(recordedAt).getTime();
  if (Number.isNaN(recordedTime)) {
    return {
      kind: "pm",
      state: "missing",
      label: reminderStateLabel("missing"),
      summary: "Mileage date invalid",
      detail: "The odometer reading date is not valid. PM status cannot be confirmed.",
      remainingMiles: m.remaining,
      sourceDate: recordedAt,
      sourceLabel: "Odometer reading date",
    };
  }
  const ageDays = Math.floor((opts.now.getTime() - recordedTime) / MS_DAY);
  if (ageDays > opts.mileageStaleDays) {
    return {
      kind: "pm",
      state: "missing",
      label: reminderStateLabel("missing"),
      summary: "Mileage reading is stale",
      detail: `Odometer was last recorded ${ageDays} days ago (${dateOnly(recordedAt)}). PM status cannot be confirmed from stale mileage.`,
      remainingMiles: m.remaining,
      sourceDate: recordedAt,
      sourceLabel: "Odometer reading date",
    };
  }

  const remaining = m.remaining;
  let state: ReminderState | null = null;
  if (remaining < 0) state = "overdue";
  else if (remaining === 0) state = "due_now";
  else if (remaining <= opts.pmThresholdMiles) state = "due_soon";
  if (!state) return null;

  const summary =
    state === "overdue"
      ? `PM overdue by ${Math.abs(remaining).toLocaleString()} mi`
      : state === "due_now"
        ? `PM due now at ${m.next.toLocaleString()} mi`
        : `PM due in ${remaining.toLocaleString()} mi`;
  const detail =
    state === "overdue"
      ? `Next PM was due at ${m.next.toLocaleString()} mi; current odometer is ${Number(vehicle.currentMileage).toLocaleString()} mi.`
      : `Next PM is due at ${m.next.toLocaleString()} mi; current odometer is ${Number(vehicle.currentMileage).toLocaleString()} mi.`;

  return {
    kind: "pm",
    state,
    label: reminderStateLabel(state),
    summary,
    detail,
    remainingMiles: remaining,
    sourceDate: recordedAt,
    sourceLabel: "Odometer reading date",
  };
}

function computeDotReminder(vehicle: Vehicle, opts: Required<ServiceReminderOptions>): ServiceReminder | null {
  const active = getActiveInspection(vehicle, "dot");
  if (!active) {
    return {
      kind: "dot",
      state: "missing",
      label: reminderStateLabel("missing"),
      summary: "No annual DOT inspection on file",
      detail: "No annual DOT inspection record is recorded for this vehicle. Compliance status cannot be confirmed.",
      sourceLabel: "Annual DOT inspection record",
    };
  }
  if (!active.expirationDate) {
    return {
      kind: "dot",
      state: "missing",
      label: reminderStateLabel("missing"),
      summary: "DOT due date missing",
      detail: "The annual DOT inspection record has no due/expiry date. Compliance status cannot be confirmed.",
      sourceDate: active.performedDate,
      sourceLabel: "Inspection completion date (not the due date)",
    };
  }
  // Reuse the established compliance date calculation (expiry date, not completion date).
  const status = computeDocumentStatus(vehicle, "dot", opts.now.getTime());
  const days = status.daysRemaining;
  if (days == null) {
    return {
      kind: "dot",
      state: "missing",
      label: reminderStateLabel("missing"),
      summary: "DOT due date invalid",
      detail: "The annual DOT inspection due date is not valid. Compliance status cannot be confirmed.",
      sourceDate: active.expirationDate,
      sourceLabel: "DOT due/expiry date",
    };
  }

  let state: ReminderState | null = null;
  if (days < 0) state = "overdue";
  else if (days === 0) state = "due_now";
  else if (days <= opts.dotThresholdDays) state = "due_soon";
  if (!state) return null;

  const due = dateOnly(active.expirationDate);
  const summary =
    state === "overdue"
      ? `Annual DOT inspection overdue by ${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"}`
      : state === "due_now"
        ? "Annual DOT inspection due today"
        : `Annual DOT inspection due in ${days} day${days === 1 ? "" : "s"}`;
  const detail =
    state === "overdue"
      ? `Recorded DOT due/expiry date was ${due}.`
      : `Recorded DOT due/expiry date is ${due}.`;

  return {
    kind: "dot",
    state,
    label: reminderStateLabel(state),
    summary,
    detail,
    remainingDays: days,
    sourceDate: active.expirationDate,
    sourceLabel: "DOT due/expiry date",
  };
}

/**
 * Shared PM / annual DOT reminder calculation used by case intake, case
 * details, and the shift handoff briefing. Returns null for a reminder that is
 * not currently applicable (or not tracked).
 */
export function computeServiceReminders(
  vehicle: Vehicle,
  options: ServiceReminderOptions = {},
): { pm: ServiceReminder | null; dot: ServiceReminder | null } {
  const opts: Required<ServiceReminderOptions> = {
    now: options.now ?? new Date(),
    pmThresholdMiles: options.pmThresholdMiles ?? DEFAULT_PM_THRESHOLD_MILES,
    dotThresholdDays: options.dotThresholdDays ?? DEFAULT_DOT_THRESHOLD_DAYS,
    mileageStaleDays: options.mileageStaleDays ?? DEFAULT_MILEAGE_STALE_DAYS,
  };
  return {
    pm: computePmReminder(vehicle, opts),
    dot: computeDotReminder(vehicle, opts),
  };
}
