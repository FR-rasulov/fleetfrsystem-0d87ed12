import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ClipboardCopy,
  Clock,
  FileCheck2,
  History,
  Printer,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { useFleet } from "@/store/FleetContext";
import { useBranding } from "@/store/BrandingContext";
import { useHandoffBriefings } from "@/hooks/useHandoffBriefings";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  HANDOFF_GROUP_LABELS,
  HANDOFF_GROUP_ORDER,
  buildHandoffBriefing,
  buildHandoffPrintHtml,
  currentTimeZone,
  formatHandoffText,
  formatPeriodLabel,
  type HandoffGroup,
} from "@/lib/shiftHandoff";
import { openPrintWindow } from "@/lib/settlementExport";

function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const GROUP_STYLES: Record<HandoffGroup, string> = {
  critical: "text-rose-600 dark:text-rose-400",
  action_required: "text-amber-600 dark:text-amber-400",
  in_progress: "text-sky-600 dark:text-sky-400",
  resolved: "text-emerald-600 dark:text-emerald-400",
};

export function ShiftHandoffDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { state } = useFleet();
  const { branding } = useBranding();
  const { snapshots, loading, busyPublish, busyAckId, publish, acknowledge } = useHandoffBriefings();
  const [endInput, setEndInput] = useState(() => toLocalInput(new Date()));
  const [startInput, setStartInput] = useState(() => toLocalInput(new Date(Date.now() - 12 * 3600 * 1000)));
  const [notes, setNotes] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const publishLock = useRef(false);

  const periodStart = fromLocalInput(startInput);
  const periodEnd = fromLocalInput(endInput);
  const periodValid = !!periodStart && !!periodEnd && new Date(periodStart) <= new Date(periodEnd);
  const timeZone = currentTimeZone();

  const liveBriefing = useMemo(() => {
    if (!periodStart || !periodEnd) return null;
    return buildHandoffBriefing({
      cases: state.cases,
      vehicles: state.vehicles,
      companies: state.companies,
      statuses: state.statuses,
      caseShops: state.caseShops,
      payments: state.payments,
      activityLog: state.activityLog,
      autoSync: state.autoStatusSync,
      vehicleStatuses: state.dropdowns.vehicleStatuses,
      periodStart,
      periodEnd,
    });
  }, [
    periodStart,
    periodEnd,
    state.cases,
    state.vehicles,
    state.companies,
    state.statuses,
    state.caseShops,
    state.payments,
    state.activityLog,
    state.autoStatusSync,
    state.dropdowns.vehicleStatuses,
  ]);

  const handlePublish = async () => {
    if (!liveBriefing || !periodValid || publishLock.current || busyPublish) return;
    publishLock.current = true;
    try {
      const saved = await publish({ briefing: liveBriefing, notes: notes.trim() });
      if (saved) {
        toast.success("Shift handoff published", { description: "Saved snapshot can now be acknowledged." });
        setNotes("");
      } else {
        toast.error("Could not publish handoff. Please try again.");
      }
    } finally {
      publishLock.current = false;
    }
  };

  const handleAck = async (id: string) => {
    if (busyAckId) return;
    const saved = await acknowledge(id);
    if (saved?.acknowledgedBy) {
      toast.success(`Acknowledged by ${saved.acknowledgedBy.name}`);
    } else {
      toast.error("Could not record acknowledgment. Please try again.");
    }
  };

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
      toast.success("Handoff text copied");
    } catch {
      toast.error("Copy failed. Select and copy the text manually.");
    }
  };

  const renderEntries = (briefing: NonNullable<typeof liveBriefing>, live: boolean) => (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {HANDOFF_GROUP_ORDER.map((group) => {
        const entries = briefing.entries.filter((e) => e.group === group);
        return (
          <section key={group} className="rounded-lg border border-border/60 bg-card p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className={`text-xs font-semibold ${GROUP_STYLES[group]}`}>
                {HANDOFF_GROUP_LABELS[group]}
              </h3>
              <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
                {entries.length}
              </span>
            </div>
            {entries.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">None recorded for this period.</p>
            ) : (
              <ul className="space-y-2">
                {entries.map((e) => (
                  <li key={e.id} className="rounded-md border border-border/50 bg-muted/15 px-2.5 py-2">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        to={e.link}
                        onClick={live ? undefined : () => onOpenChange(false)}
                        className="text-xs font-medium hover:underline [overflow-wrap:anywhere]"
                      >
                        {e.title}
                      </Link>
                      <Link
                        to={e.link}
                        onClick={live ? undefined : () => onOpenChange(false)}
                        aria-label={`Open source for ${e.title}`}
                        className="mt-0.5 shrink-0 text-muted-foreground hover:text-foreground"
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground [overflow-wrap:anywhere]">{e.why}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-4xl flex-col overflow-hidden p-4 sm:p-6">
        <DialogHeader className="shrink-0 text-left">
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
            <FileCheck2 className="h-4 w-4 text-primary" /> Dispatch Shift Handoff
          </DialogTitle>
          <DialogDescription className="text-xs">
            Built from recorded cases, vehicle statuses, payments, maintenance, and inspection
            records. Nothing is sent to outside recipients.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          {/* Live preview */}
          <section className="rounded-xl border border-border bg-background/60 p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Live Preview</h2>
                <p className="text-[11px] text-muted-foreground">
                  Updates as records change — not saved until published.
                </p>
              </div>
              <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                Time zone: {timeZone}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-muted-foreground">Period start</span>
                <Input
                  type="datetime-local"
                  value={startInput}
                  onChange={(e) => setStartInput(e.target.value)}
                  className="h-9 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-muted-foreground">Period end</span>
                <Input
                  type="datetime-local"
                  value={endInput}
                  onChange={(e) => setEndInput(e.target.value)}
                  className="h-9 text-xs"
                />
              </label>
            </div>
            {!periodValid && (
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-destructive">
                <AlertTriangle className="h-3 w-3" /> Choose a valid period (start must be before end).
              </p>
            )}
            {periodStart && periodEnd && periodValid && (
              <p className="mt-2 text-[11px] text-muted-foreground">
                Reporting period: {formatPeriodLabel(periodStart, timeZone)} →{" "}
                {formatPeriodLabel(periodEnd, timeZone)} ({timeZone})
              </p>
            )}

            <div className="mt-3">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-muted-foreground">Handoff notes</span>
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  placeholder="Add context for the incoming dispatcher…"
                  className="text-sm"
                />
              </label>
            </div>

            <div className="mt-3">{liveBriefing ? renderEntries(liveBriefing, true) : null}</div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <p className="text-[11px] text-muted-foreground">
                Publishing freezes this snapshot. Later case edits will not rewrite it.
              </p>
              <Button
                size="sm"
                onClick={() => void handlePublish()}
                disabled={!liveBriefing || !periodValid || loading || busyPublish || publishLock.current}
              >
                <Send className="mr-1.5 h-3.5 w-3.5" />
                {busyPublish ? "Publishing…" : "Publish handoff"}
              </Button>
            </div>
          </section>

          {/* Published snapshots */}
          <section className="space-y-2">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold">Published Snapshots</h2>
              <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
                {snapshots.length}
              </span>
            </div>
            {loading ? (
              <p className="text-xs text-muted-foreground">Loading published handoffs…</p>
            ) : snapshots.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">
                No published handoffs yet for this organization.
              </p>
            ) : (
              snapshots.map((snap) => {
                const ack = snap.acknowledgedBy;
                const text = formatHandoffText(snap.briefing, {
                  notes: snap.notes,
                  author: snap.author.name,
                  publishedAt: snap.publishedAt,
                  acknowledgedBy: ack ? { name: ack.name, at: ack.at } : undefined,
                });
                return (
                  <article key={snap.id} className="rounded-xl border border-border bg-card p-3 sm:p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                            Published snapshot
                          </span>
                          <span className="text-xs font-semibold">Case History Frozen</span>
                        </div>
                        <p className="mt-1.5 text-[11px] text-muted-foreground">
                          Period: {formatPeriodLabel(snap.briefing.periodStart, snap.briefing.timeZone)} →{" "}
                          {formatPeriodLabel(snap.briefing.periodEnd, snap.briefing.timeZone)} · Time zone:{" "}
                          {snap.briefing.timeZone}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" /> Published{" "}
                            {formatPeriodLabel(snap.publishedAt, snap.briefing.timeZone)}
                          </span>
                          <span>by {snap.author.name}</span>
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() => void handleCopy(text, snap.id)}
                        >
                          {copiedId === snap.id ? (
                            <Check className="mr-1 h-3 w-3" />
                          ) : (
                            <ClipboardCopy className="mr-1 h-3 w-3" />
                          )}
                          {copiedId === snap.id ? "Copied" : "Copy text"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() => {
                            const ok = openPrintWindow(
                              buildHandoffPrintHtml(snap.briefing, {
                                notes: snap.notes,
                                author: snap.author.name,
                                publishedAt: snap.publishedAt,
                                acknowledgedBy: ack ? { name: ack.name, at: ack.at } : undefined,
                                brandingName: branding.name,
                              }),
                            );
                            if (!ok) toast.error("Print window was blocked by the browser.");
                          }}
                        >
                          <Printer className="mr-1 h-3 w-3" /> Print
                        </Button>
                      </div>
                    </div>

                    {snap.notes.trim() && (
                      <p className="mt-2 rounded-md border border-border/60 bg-muted/20 px-2.5 py-2 text-xs whitespace-pre-wrap">
                        {snap.notes}
                      </p>
                    )}

                    <div className="mt-3">{renderEntries(snap.briefing, false)}</div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                      {ack ? (
                        <p className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                          <Check className="h-3.5 w-3.5" />
                          Acknowledged by {ack.name} at{" "}
                          {formatPeriodLabel(ack.at, snap.briefing.timeZone)}
                        </p>
                      ) : (
                        <p className="text-[11px] text-muted-foreground">Not acknowledged yet.</p>
                      )}
                      {!ack && (
                        <Button
                          size="sm"
                          className="h-7 text-xs"
                          disabled={busyAckId === snap.id}
                          onClick={() => void handleAck(snap.id)}
                        >
                          {busyAckId === snap.id ? "Acknowledging…" : "Acknowledge handoff"}
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
