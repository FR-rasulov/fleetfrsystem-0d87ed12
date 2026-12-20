import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CalendarClock, Gauge, Wrench } from "lucide-react";
import { toast } from "sonner";
import { useFleet } from "@/store/FleetContext";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_DOT_THRESHOLD_DAYS,
  DEFAULT_PM_THRESHOLD_MILES,
  computeServiceReminders,
  reminderStateLabel,
  type ReminderState,
  type ServiceReminder,
} from "@/lib/serviceReminders";
import type { Vehicle } from "@/types";

interface ServiceRemindersPanelProps {
  vehicle?: Vehicle;
  /** When present, "Include" actions save structured case work scope. */
  caseId?: string;
  /** Intake mode controlled state. */
  includePm?: boolean;
  includeDot?: boolean;
  onToggle?: (kind: "pm" | "dot", next: boolean) => void;
  compact?: boolean;
}

function toneFor(state: ReminderState): string {
  switch (state) {
    case "overdue":
      return "text-rose-600 border-rose-500/30 bg-rose-500/10 dark:text-rose-400";
    case "due_now":
      return "text-orange-600 border-orange-500/30 bg-orange-500/10 dark:text-orange-400";
    case "due_soon":
      return "text-amber-600 border-amber-500/30 bg-amber-500/10 dark:text-amber-400";
    default:
      return "text-muted-foreground border-border bg-muted/40";
  }
}

function dateLabel(iso?: string): string {
  if (!iso) return "not recorded";
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(iso);
  if (m) return m[1];
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().slice(0, 10);
}

export function ServiceRemindersPanel({
  vehicle,
  caseId,
  includePm,
  includeDot,
  onToggle,
  compact,
}: ServiceRemindersPanelProps) {
  const { state, setCaseWorkScope } = useFleet();
  const [busyKind, setBusyKind] = useState<"pm" | "dot" | null>(null);
  const [confirmDuplicate, setConfirmDuplicate] = useState<"pm" | "dot" | null>(null);

  if (!vehicle) return null;

  const reminders = computeServiceReminders(vehicle);
  const scope = caseId ? state.caseWorkScopes[caseId] : undefined;
  const pmIncluded = caseId ? !!scope?.includePm : !!includePm;
  const dotIncluded = caseId ? !!scope?.includeDot : !!includeDot;
  const finalIds = new Set(state.statuses.filter((s) => s.isFinal).map((s) => s.id));

  const hasAnything =
    reminders.pm || reminders.dot || pmIncluded || dotIncluded;
  if (!hasAnything) return null;

  const openCasesWith = (kind: "pm" | "dot") =>
    state.cases.filter((c) => {
      if (caseId && c.id === caseId) return false;
      if (c.vehicleId !== vehicle.id) return false;
      if (finalIds.has(c.statusId)) return false;
      const s = state.caseWorkScopes[c.id];
      return kind === "pm" ? !!s?.includePm : !!s?.includeDot;
    });

  const toggle = async (kind: "pm" | "dot", next: boolean) => {
    if (busyKind) return;
    const others = next ? openCasesWith(kind) : [];
    if (next && others.length > 0 && confirmDuplicate !== kind) {
      setConfirmDuplicate(kind);
      return;
    }
    setConfirmDuplicate(null);
    if (caseId) {
      setBusyKind(kind);
      const ok = await setCaseWorkScope(
        caseId,
        kind === "pm" ? { includePm: next } : { includeDot: next },
      );
      setBusyKind(null);
      if (ok) {
        toast.success(
          next
            ? kind === "pm"
              ? "PM service included in case work scope"
              : "Annual DOT inspection included in case work scope"
            : kind === "pm"
              ? "PM service removed from case work scope"
              : "Annual DOT inspection removed from case work scope",
        );
      } else {
        toast.error("Could not save work scope change. Please try again.");
      }
      return;
    }
    onToggle?.(kind, next);
  };

  const renderRow = (reminder: ServiceReminder | null, kind: "pm" | "dot", included: boolean) => {
    if (!reminder && !included) return null;
    const others = openCasesWith(kind);
    const next = !included;
    const label = kind === "pm" ? "Include PM service" : "Include annual DOT inspection";
    const removeLabel = kind === "pm" ? "Remove PM service" : "Remove annual DOT inspection";
    return (
      <div
        key={kind}
        className="rounded-lg border border-border/60 bg-muted/15 px-3 py-2.5"
      >
        <div className="flex flex-wrap items-center gap-2">
          {kind === "pm" ? (
            <Wrench className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <CalendarClock className="h-3.5 w-3.5 text-muted-foreground" />
          )}
          <span className="text-xs font-medium">
            {kind === "pm" ? "PM / oil service" : "Annual DOT inspection"}
          </span>
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
              reminder ? toneFor(reminder.state) : "text-emerald-600 border-emerald-500/30 bg-emerald-500/10"
            }`}
          >
            {reminder ? reminderStateLabel(reminder.state) : "Included"}
          </span>
          {included && (
            <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
              In case work scope
            </span>
          )}
        </div>
        {reminder && (
          <>
            <p className="mt-1.5 text-xs font-medium">{reminder.summary}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{reminder.detail}</p>
            <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
              <Gauge className="h-3 w-3 shrink-0" />
              Source: {reminder.sourceLabel} {dateLabel(reminder.sourceDate)}
            </p>
          </>
        )}
        {confirmDuplicate === kind && others.length > 0 && (
          <div className="mt-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-700 dark:text-amber-300">
            <p className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
              <span>
                This service is already included on{" "}
                {others.map((c, i) => (
                  <span key={c.id}>
                    {i > 0 ? ", " : ""}
                    <Link
                      to={`/cases/${c.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="underline font-medium"
                    >
                      Case {c.caseNumber}
                    </Link>
                  </span>
                ))}
                . Adding it again creates duplicate work for this unit.
              </span>
            </p>
          </div>
        )}
        <div className="mt-2 flex items-center justify-end gap-2">
          <Button
            type="button"
            size="sm"
            variant={included ? "ghost" : "outline"}
            className="h-7 text-xs"
            disabled={busyKind === kind}
            onClick={() => void toggle(kind, next)}
          >
            {busyKind === kind ? "Saving…" : included ? removeLabel : label}
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-2">
      {!compact && (
        <p className="text-[11px] text-muted-foreground">
          Defaults: {DEFAULT_PM_THRESHOLD_MILES.toLocaleString()} miles for PM and{" "}
          {DEFAULT_DOT_THRESHOLD_DAYS} days for annual DOT. Adding work scope does not mark
          maintenance or an inspection completed.
        </p>
      )}
      {renderRow(reminders.pm, "pm", pmIncluded)}
      {renderRow(reminders.dot, "dot", dotIncluded)}
      {!reminders.pm && !reminders.dot && !pmIncluded && !dotIncluded && (
        <p className="text-[11px] text-muted-foreground">No upcoming PM or DOT reminders.</p>
      )}
    </div>
  );
}

export function useVehicleReminderSummary(vehicle?: Vehicle) {
  return useMemo(() => (vehicle ? computeServiceReminders(vehicle) : { pm: null, dot: null }), [vehicle]);
}
