import { useEffect, useMemo, useRef, useState } from "react";

import { Download, FileText, Printer, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { useFleet } from "@/store/FleetContext";
import { useBranding } from "@/store/BrandingContext";
import { useFleetExtras } from "@/lib/fleetExtras";
import { logActivity } from "@/lib/activity";
import { buildSettlementStatement, roundMoney } from "@/lib/settlementStatement";
import {
  buildSettlementPrintHtml,
  downloadSettlementCsv,
  exportSettlementPdf,
  openPrintWindow,
} from "@/lib/settlementExport";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function money(n: number): string {
  return `$${roundMoney(n).toFixed(2)}`;
}

export function SettlementStatementDialog({
  open,
  onOpenChange,
  caseId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  caseId: string;
}) {
  const { state, addLog } = useFleet();
  const { branding } = useBranding();
  const { paymentBreakdowns } = useFleetExtras();
  // New generation timestamp each time the dialog opens (stable while it stays open).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const generatedAt = useMemo(() => new Date().toISOString(), [open, caseId]);
  const [exporting, setExporting] = useState<"pdf" | "csv" | "print" | null>(null);
  const loggedOpenRef = useRef<string | null>(null);

  const caseData = state.cases.find((c) => c.id === caseId);
  const company = caseData ? state.companies.find((c) => c.id === caseData.companyId) : undefined;
  const vehicle = caseData ? state.vehicles.find((v) => v.id === caseData.vehicleId) : undefined;
  const status = caseData ? state.statuses.find((s) => s.id === caseData.statusId) : undefined;
  const payments = useMemo(
    () => (caseData ? state.payments.filter((p) => p.caseId === caseData.id) : []),
    [state.payments, caseData],
  );

  const statement = useMemo(() => {
    if (!caseData) return null;
    return buildSettlementStatement({
      caseItem: caseData,
      company,
      vehicle,
      payments,
      breakdowns: paymentBreakdowns,
      statusLabel: status?.name || "Unknown status",
      isFinal: !!status?.isFinal,
      resolutionName: state.resolutionMethods.find((m) => m.id === caseData.resolutionMethodId)?.name,
      outcomeName: state.operationalOutcomes.find((o) => o.id === caseData.operationalOutcomeId)?.name,
      generatedAt,
    });
  }, [
    caseData,
    company,
    vehicle,
    payments,
    paymentBreakdowns,
    status,
    state.resolutionMethods,
    state.operationalOutcomes,
    generatedAt,
  ]);

  const recordEvent = (event: string, statementEligibility: string) => {
    if (!caseData) return;
    addLog(
      caseData.id,
      "system",
      `Settlement statement ${event.replace(/_/g, " ")} (${statementEligibility}) for Case ${caseData.caseNumber}`,
      {
        scope: "settlement_statement",
        event,
        eligibility: statementEligibility,
        caseNumber: caseData.caseNumber,
        generatedAt,
      },
    );
    void logActivity({
      action: "case.settlement_statement",
      entityType: "case",
      entityId: caseData.id,
      metadata: { event, eligibility: statementEligibility, caseNumber: caseData.caseNumber },
    });
  };

  // Record generation once per dialog open, without touching financial records.
  useEffect(() => {
    if (!open || !statement || !caseData) return;
    if (loggedOpenRef.current === `${caseData.id}:${generatedAt}`) return;
    loggedOpenRef.current = `${caseData.id}:${generatedAt}`;
    recordEvent("generated", statement.eligibility);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, statement, generatedAt]);

  const handleCsv = () => {
    if (!statement) return;
    try {
      downloadSettlementCsv(statement, branding.name);
      recordEvent("csv_exported", statement.eligibility);
      toast.success("Settlement CSV exported");
    } catch {
      toast.error("CSV export failed. Please try again.");
    }
  };

  const handlePdf = async () => {
    if (!statement || exporting) return;
    setExporting("pdf");
    try {
      await exportSettlementPdf(statement, branding.name, branding.logoUrl);
      recordEvent("pdf_exported", statement.eligibility);
      toast.success("Settlement PDF exported");
    } catch {
      toast.error("PDF export failed. Please try again.");
    } finally {
      setExporting(null);
    }
  };

  const handlePrint = () => {
    if (!statement) return;
    const ok = openPrintWindow(buildSettlementPrintHtml(statement, branding.name));
    if (ok) {
      recordEvent("printed", statement.eligibility);
    } else {
      toast.error("Print window was blocked by the browser.");
    }
  };

  if (!caseData) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-3xl flex-col overflow-hidden p-4 sm:p-6">
        <DialogHeader className="shrink-0 text-left">
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
            <ReceiptText className="h-4 w-4 text-primary" /> Settlement Statement
          </DialogTitle>
          <DialogDescription className="text-xs">
            Internal review statement built from recorded case and payment data. It does not charge
            anyone, mark a balance paid, or change any financial record.
          </DialogDescription>
        </DialogHeader>

        {statement && (
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <BrandLogo className="h-7 w-7 object-contain" iconClassName="h-7 w-7 text-primary" />
                  <div>
                    <p className="text-sm font-semibold">{branding.name}</p>
                    <p className="text-[11px] text-muted-foreground">Case Settlement Statement</p>
                  </div>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    statement.eligibility === "final"
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {statement.eligibility === "final" ? "Final" : "Draft"}
                </span>
              </div>

              <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Case #</dt>
                  <dd className="font-mono font-medium">{statement.caseNumber}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Status</dt>
                  <dd className="font-medium">{statement.statusLabel}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Company</dt>
                  <dd className="text-right font-medium">{statement.companyName}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Unit</dt>
                  <dd className="font-medium">{statement.unitLabel}</dd>
                </div>
                {statement.vin && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">VIN</dt>
                    <dd className="font-mono text-[11px]">{statement.vin}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Generated</dt>
                  <dd className="text-right tabular-nums">
                    {new Date(statement.generatedAt).toLocaleString()}
                  </dd>
                </div>
              </dl>

              {statement.draftReasons.length > 0 && (
                <div className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-800 dark:text-amber-300">
                  <p className="font-semibold">Draft reasons</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {statement.draftReasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(
                [
                  ["Recorded charges", statement.charges],
                  ["Recorded payments", statement.payments],
                  ["Reimbursements", statement.reimbursements],
                ] as const
              ).map(([title, lines]) => (
                <div key={title} className="mt-4">
                  <h3 className="text-[11px] font-semibold text-muted-foreground">{title}</h3>
                  {lines.length === 0 ? (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {title === "Reimbursements"
                        ? "None recorded — no reimbursement records exist in the financial model."
                        : "None recorded."}
                    </p>
                  ) : (
                    <ul className="mt-1 divide-y divide-border rounded-md border border-border/60">
                      {lines.map((l) => (
                        <li key={l.id} className="flex items-start justify-between gap-3 px-2.5 py-1.5 text-xs">
                          <div className="min-w-0">
                            <p className="font-medium">{l.label}</p>
                            <p className="text-[11px] text-muted-foreground [overflow-wrap:anywhere]">{l.detail}</p>
                          </div>
                          <span className="shrink-0 font-mono tabular-nums">{money(l.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}

              {statement.costSplit.length > 0 && (
                <div className="mt-4">
                  <h3 className="text-[11px] font-semibold text-muted-foreground">
                    Recorded cost split (informational — not added to totals)
                  </h3>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {statement.costSplit.map((s) => (
                      <span
                        key={s.label}
                        className="rounded-md border border-border/60 bg-muted/30 px-2 py-0.5 text-[11px] tabular-nums"
                      >
                        {s.label}: {money(s.amount)}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-4 rounded-md border border-border/60 bg-muted/20 px-3 py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Recorded charges</span>
                  <span className="font-mono tabular-nums">{money(statement.totals.charges)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Recorded payments</span>
                  <span className="font-mono tabular-nums">{money(statement.totals.payments)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Recorded reimbursements</span>
                  <span className="font-mono tabular-nums">{money(statement.totals.reimbursements)}</span>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-border pt-1.5 text-sm font-semibold">
                  <span>Remaining balance</span>
                  <span className="font-mono tabular-nums">{money(statement.totals.remaining)}</span>
                </div>
                {statement.totals.savings > 0 && (
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>Recorded savings</span>
                    <span className="font-mono tabular-nums">{money(statement.totals.savings)}</span>
                  </div>
                )}
              </div>

              <div className="mt-4">
                <h3 className="text-[11px] font-semibold text-muted-foreground">Responsibility</h3>
                <dl className="mt-1 grid grid-cols-1 gap-1 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-[11px] text-muted-foreground">Responsible party</dt>
                    <dd className={statement.responsibility.unallocated ? "text-amber-700 dark:text-amber-300" : "font-medium"}>
                      {statement.responsibility.party || "Unallocated (not recorded)"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">Resolution method</dt>
                    <dd>{statement.responsibility.resolution || "Not recorded"}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted-foreground">Operational outcome</dt>
                    <dd>{statement.responsibility.outcome || "Not recorded"}</dd>
                  </div>
                </dl>
              </div>

              <ul className="mt-4 list-disc space-y-0.5 pl-4 text-[10px] text-muted-foreground">
                {statement.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <div className="mt-1 flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button variant="outline" size="sm" onClick={handleCsv} disabled={!statement}>
            <Download className="mr-1 h-3.5 w-3.5" /> CSV
          </Button>
          <Button variant="outline" size="sm" onClick={handlePrint} disabled={!statement}>
            <Printer className="mr-1 h-3.5 w-3.5" /> Print
          </Button>
          <Button size="sm" onClick={() => void handlePdf()} disabled={!statement || !!exporting}>
            <FileText className="mr-1 h-3.5 w-3.5" />
            {exporting === "pdf" ? "Exporting…" : "PDF"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
