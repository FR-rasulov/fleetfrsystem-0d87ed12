import { useState } from "react";
import { format, subDays } from "date-fns";
import { Download, FileText, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ownerCall } from "@/lib/ownerApi";
import { useBranding } from "@/store/BrandingContext";
import { exportAuditCsv, exportAuditPdf, toAuditRows, type AuditEvent } from "@/lib/auditExport";

const PRESETS = [
  { label: "7 days", days: 7 },
  { label: "30 days", days: 30 },
  { label: "90 days", days: 90 },
];

export function AuditExportDialog() {
  const { branding } = useBranding();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(format(subDays(new Date(), 30), "yyyy-MM-dd"));
  const [to, setTo] = useState(format(new Date(), "yyyy-MM-dd"));
  const [busy, setBusy] = useState<"csv" | "pdf" | null>(null);

  const run = async (kind: "csv" | "pdf") => {
    if (from && to && from > to) {
      toast.error("The start date must be before the end date");
      return;
    }
    setBusy(kind);
    try {
      const res = await ownerCall<{ events: AuditEvent[] }>("audit_export", {
        from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
        to: to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined,
      });
      const rows = toAuditRows(res.events ?? []);
      if (rows.length === 0) {
        toast.info("No activity in that period");
        return;
      }
      const name = `audit-trail_${from || "start"}_to_${to || "today"}.${kind}`;
      if (kind === "csv") exportAuditCsv(rows, name);
      else await exportAuditPdf(rows, name, { brandName: branding.name, rangeLabel: `${from || "beginning"} to ${to || "today"}` });
      toast.success(`Exported ${rows.length} event${rows.length === 1 ? "" : "s"}${rows.length >= 10000 ? " (limit reached — narrow the dates for more)" : ""}`);
    } catch {
      toast.error("Could not export the audit trail. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Download className="h-3.5 w-3.5" /> Export
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Export audit trail</DialogTitle>
            <DialogDescription>Every action by every user in the chosen period — for disputes, audits or records.</DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            {PRESETS.map((p) => (
              <Button key={p.days} size="sm" variant="secondary" className="h-7 text-xs"
                onClick={() => { setFrom(format(subDays(new Date(), p.days), "yyyy-MM-dd")); setTo(format(new Date(), "yyyy-MM-dd")); }}>
                Last {p.label}
              </Button>
            ))}
            <Button size="sm" variant="secondary" className="h-7 text-xs" onClick={() => { setFrom(""); setTo(""); }}>
              All time
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">From</Label>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">To</Label>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2">
            <Button variant="outline" disabled={!!busy} onClick={() => run("csv")} className="gap-2">
              {busy === "csv" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />} CSV
            </Button>
            <Button disabled={!!busy} onClick={() => run("pdf")} className="gap-2">
              {busy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} PDF
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
