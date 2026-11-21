import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Clock, Inbox, Loader2, Mail, RotateCcw, ShieldCheck, ShieldX, UserPlus, X } from "lucide-react";
import { useDecideAccessRequest, useOwnerRequests, type AccessRequestStatus } from "@/hooks/useOwnerData";
import { RelativeTime } from "@/components/common/RelativeTime";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type Status = AccessRequestStatus;

const TABS: { key: Status; label: string }[] = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "denied", label: "Denied" },
];

export default function OwnerRequests() {
  // Cached + polled centrally; opening this page never clears the screen.
  const { data, isLoading } = useOwnerRequests();
  const decideMutation = useDecideAccessRequest();
  const requests = useMemo(() => data?.requests ?? [], [data]);
  const loading = isLoading;
  const [tab, setTab] = useState<Status>("pending");
  const [busy, setBusy] = useState<string | null>(null);

  const counts = useMemo(() => {
    const c = { pending: 0, approved: 0, denied: 0 } as Record<Status, number>;
    requests.forEach((r) => (c[r.status] += 1));
    return c;
  }, [requests]);

  const visible = requests.filter((r) => r.status === tab);

  const decide = async (request: (typeof requests)[number], decision: "approve" | "deny") => {
    setBusy(request.user_id + decision);
    try {
      await decideMutation.mutateAsync({ userId: request.user_id, decision });
      toast.success(
        decision === "approve"
          ? `${request.display_name || request.email} can now use the app`
          : `Request from ${request.display_name || request.email} denied`,
      );
    } catch {
      toast.error("Couldn't save the decision. Try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="p-4 md:p-8 max-w-5xl mx-auto">
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-semibold text-white/90 tracking-tight flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-emerald-400" /> Access requests
          </h1>
          <p className="text-sm text-white/40 mt-1">
            New accounts wait here until you let them in as workers.
          </p>
        </div>
      </div>

      <div className="inline-flex p-1 rounded-xl bg-white/[0.03] border border-white/[0.06] mb-5">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              "relative px-4 py-1.5 text-sm rounded-lg transition-colors",
              tab === t.key ? "text-white" : "text-white/40 hover:text-white/70",
            )}
          >
            {tab === t.key && (
              <motion.span layoutId="req-tab" className="absolute inset-0 rounded-lg bg-white/[0.07] border border-white/[0.08]" />
            )}
            <span className="relative flex items-center gap-2">
              {t.label}
              <span
                className={cn(
                  "text-[10px] px-1.5 py-0.5 rounded-full",
                  t.key === "pending" && counts.pending > 0 ? "bg-amber-500/15 text-amber-300" : "bg-white/[0.06] text-white/40",
                )}
              >
                {counts[t.key]}
              </span>
            </span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-5 w-5 animate-spin text-white/30" />
        </div>
      ) : visible.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-dashed border-white/[0.08] py-16 text-center"
        >
          <Inbox className="h-8 w-8 mx-auto text-white/20 mb-3" />
          <p className="text-sm text-white/60">
            {tab === "pending" ? "You're all caught up" : `No ${tab} requests`}
          </p>
          <p className="text-xs text-white/30 mt-1">
            {tab === "pending" ? "New sign-ups will appear here instantly." : "Decisions you make will show up here."}
          </p>
        </motion.div>
      ) : (
        <div className="space-y-2">
          <AnimatePresence initial={false}>
            {visible.map((r) => {
              const initials = (r.display_name || r.email || "?").slice(0, 2).toUpperCase();
              return (
                <motion.div
                  key={r.user_id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: 40, transition: { duration: 0.2 } }}
                  className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 hover:bg-white/[0.035] transition-colors"
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="h-10 w-10 shrink-0 rounded-full bg-gradient-to-br from-emerald-500/20 to-sky-500/10 border border-white/[0.08] flex items-center justify-center text-xs font-semibold text-white/70">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white/85 truncate">{r.display_name || "Unnamed user"}</p>
                      <p className="text-xs text-white/40 truncate flex items-center gap-1.5">
                        <Mail className="h-3 w-3" /> {r.email}
                        <span className="text-white/20">·</span>
                        <span className="capitalize">{r.auth_provider === "google" ? "Google" : "Email"}</span>
                      </p>
                      <p className="text-[11px] text-white/30 mt-0.5 flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {r.status === "pending" ? "Requested " : r.status === "approved" ? "Approved " : "Denied "}
                        <RelativeTime date={r.status === "pending" ? r.created_at : r.decided_at || r.created_at} />
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 sm:justify-end">
                    {r.status !== "denied" && (
                      <button
                        disabled={!!busy}
                        onClick={() => decide(r, "deny")}
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm border border-red-500/20 text-red-300 hover:bg-red-500/10 disabled:opacity-50 transition-all active:scale-95"
                      >
                        {busy === r.user_id + "deny" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : r.status === "approved" ? <ShieldX className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                        {r.status === "approved" ? "Revoke" : "Deny"}
                      </button>
                    )}
                    {r.status !== "approved" && (
                      <button
                        disabled={!!busy}
                        onClick={() => decide(r, "approve")}
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm bg-emerald-500/90 hover:bg-emerald-500 text-black font-medium disabled:opacity-50 transition-all active:scale-95 shadow-[0_0_20px_-6px_rgba(16,185,129,0.6)]"
                      >
                        {busy === r.user_id + "approve" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : r.status === "denied" ? <RotateCcw className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                        {r.status === "denied" ? "Allow instead" : "Allow"}
                      </button>
                    )}
                    {r.status === "approved" && (
                      <span className="hidden sm:inline-flex items-center gap-1 text-xs text-emerald-400/80 ml-1">
                        <ShieldCheck className="h-3.5 w-3.5" /> Worker
                      </span>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
