import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertCircle,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  devListOwners,
  devLogin,
  devLogout,
  devResetPassword,
  devResetSecurityWord,
  devUnlockAccount,
  getDevAdminKey,
  type DevOwnerAccount,
} from "@/lib/devAdminApi";
import { cn } from "@/lib/utils";
import { OrganizationsPanel } from "@/components/devadmin/OrganizationsPanel";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

async function copyText(text: string, label = "Copied") {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(label);
  } catch {
    toast.error("Could not copy — select the text manually");
  }
}

function errorCode(err: unknown): string {
  return String((err as { message?: string })?.message ?? err ?? "");
}

/* -------------------------------------------------------------------------- */
/* Secret gate                                                                */
/* -------------------------------------------------------------------------- */

function SecretGate({ onUnlocked }: { onUnlocked: () => void }) {
  const [secret, setSecret] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secret.trim()) {
      setError("Enter the dev admin secret");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await devLogin(secret.trim());
      onUnlocked();
    } catch (err) {
      const code = errorCode(err);
      if (code.includes("too_many_attempts")) {
        setError("Too many attempts. Try again in 15 minutes.");
      } else if (code.includes("dev_admin_not_configured")) {
        setError("DEV_ADMIN_SECRET is not configured on the server.");
      } else {
        setError("That secret is not valid.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0b] flex items-center justify-center px-4">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-sm"
      >
        <div className="flex flex-col items-center mb-7">
          <div className="h-14 w-14 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mb-4">
            <Lock className="h-6 w-6 text-rose-400" />
          </div>
          <h1 className="text-xl font-semibold text-white/90 tracking-tight">Dev Command Center</h1>
          <p className="text-sm text-white/40 mt-1.5 text-center">
            Restricted to the platform team. Enter the shared secret to continue.
          </p>
        </div>

        <form
          onSubmit={submit}
          className="rounded-xl border border-white/[0.06] bg-white/[0.03] backdrop-blur-xl p-5 shadow-2xl shadow-black/40 space-y-4"
        >
          <div className="space-y-1.5">
            <label htmlFor="dev-secret" className="text-[11px] font-medium text-white/40">
              Dev admin secret
            </label>
            <div className="relative">
              <input
                id="dev-secret"
                type={show ? "text" : "password"}
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                autoComplete="off"
                autoFocus
                placeholder="••••••••••••"
                className="w-full h-11 bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 pr-11 text-sm text-white/80 placeholder:text-white/20 outline-none focus:border-rose-500/30 focus:bg-white/[0.06] transition-colors"
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                aria-label={show ? "Hide secret" : "Show secret"}
                className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 flex items-center justify-center rounded-md text-white/25 hover:text-white/50"
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p className="text-xs text-red-400/80 bg-red-500/5 border border-red-500/10 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full h-11 rounded-lg bg-rose-600 text-white text-sm font-medium hover:bg-rose-500 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shield className="h-4 w-4" />}
            Unlock command center
          </button>

          <p className="text-[11px] text-white/20 text-center leading-relaxed">
            The secret is verified server-side and kept only for this browser tab.
          </p>
        </form>

        <a
          href="/auth"
          className="mt-6 flex items-center justify-center gap-1.5 text-xs text-white/30 hover:text-white/60 transition-colors"
        >
          Back to worker sign-in
        </a>
      </motion.div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Shared bits                                                                */
/* -------------------------------------------------------------------------- */

const HEALTH_TONE: Record<string, string> = {
  Active: "text-emerald-400 border-emerald-500/20 bg-emerald-500/10",
  Locked: "text-red-400 border-red-500/20 bg-red-500/10",
  "Pending Setup": "text-amber-400 border-amber-500/20 bg-amber-500/10",
};

function HealthBadge({ health }: { health: DevOwnerAccount["health"] }) {
  const key = health ?? "Pending Setup";
  const icon =
    key === "Active" ? (
      <ShieldCheck className="h-3 w-3" />
    ) : key === "Locked" ? (
      <Lock className="h-3 w-3" />
    ) : (
      <ShieldAlert className="h-3 w-3" />
    );
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
        HEALTH_TONE[key] ?? "text-white/40 border-white/10 bg-white/[0.04]",
      )}
    >
      {icon}
      {key}
    </span>
  );
}

interface OwnerRef {
  id: string;
  username: string | null;
}

function ActionButton({
  onClick,
  busy,
  disabled,
  icon: Icon,
  label,
}: {
  onClick: () => void;
  busy: boolean;
  disabled: boolean;
  icon: React.ElementType;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      className="h-11 sm:h-9 rounded-lg border border-white/[0.07] bg-white/[0.02] text-[11px] text-white/45 hover:text-white/75 hover:bg-white/[0.05] disabled:opacity-35 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-1.5 px-2"
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Icon className="h-3.5 w-3.5" />}
      <span className="truncate">{label}</span>
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Page                                                                       */
/* -------------------------------------------------------------------------- */

export default function DevAdmin() {
  const [authed, setAuthed] = useState(() => !!getDevAdminKey());
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [reveal, setReveal] = useState<{ username: string; password: string } | null>(null);
  const [owners, setOwners] = useState<DevOwnerAccount[]>([]);
  const [ownersError, setOwnersError] = useState(false);

  const handleAuthFailure = useCallback(() => {
    devLogout();
    setAuthed(false);
    setOwners([]);
    setOwnersError(false);
  }, []);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        // Organizations are the only tenant source: the command center never
        // loads operational carrier companies.
        const data = await devListOwners();
        setOwners(data);
        setOwnersError(false);
      } catch (err) {
        if (/unauthorized|invalid_secret/.test(errorCode(err))) {
          handleAuthFailure();
          toast.error("Dev session expired. Unlock the command center again.");
          return;
        }
        setOwners([]);
        setOwnersError(true);
      } finally {
        setLoading(false);
      }
    },
    [handleAuthFailure],
  );

  useEffect(() => {
    if (authed) void load();
  }, [authed, load]);

  // Keep owner credential health live without a manual refresh.
  useEffect(() => {
    if (!authed) return;
    const t = setInterval(() => void load(true), 60_000);
    return () => clearInterval(t);
  }, [authed, load]);

  const handleResetPassword = async (owner: OwnerRef) => {
    setBusyAction(`${owner.id}:password`);
    try {
      const res = await devResetPassword(owner.id);
      setReveal({ username: owner.username ?? "owner", password: res.temp_password });
      toast.success("Password reset", {
        description: "A temporary password was generated and all sessions were revoked.",
      });
      void load(true);
    } catch (err) {
      const code = errorCode(err);
      if (code.includes("unauthorized")) handleAuthFailure();
      else toast.error("Could not reset the password.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetSecurityWord = async (owner: OwnerRef) => {
    setBusyAction(`${owner.id}:word`);
    try {
      await devResetSecurityWord(owner.id);
      toast.success("Security word cleared", {
        description: "The owner will be prompted to create a new one at next sign-in.",
      });
      void load(true);
    } catch (err) {
      const code = errorCode(err);
      if (code.includes("unauthorized")) handleAuthFailure();
      else toast.error("Could not reset the security word.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleUnlock = async (owner: OwnerRef) => {
    setBusyAction(`${owner.id}:unlock`);
    try {
      await devUnlockAccount(owner.id);
      toast.success("Account unlocked", {
        description: `${owner.username ?? "Owner"} can sign in immediately.`,
      });
      void load(true);
    } catch (err) {
      const code = errorCode(err);
      if (code.includes("unauthorized")) handleAuthFailure();
      else toast.error("Could not unlock the account.");
    } finally {
      setBusyAction(null);
    }
  };

  if (!authed) {
    return <SecretGate onUnlocked={() => setAuthed(true)} />;
  }

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white/80">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#0a0a0b]/85 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 shrink-0 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-center">
              <Shield className="h-4 w-4 text-rose-400" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white/85 truncate">Dev Command Center</p>
              <p className="text-[11px] text-white/25 truncate hidden sm:block">
                Platform provisioning &amp; tenant operations
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void load()}
              disabled={loading}
              className="h-10 px-3 rounded-lg border border-white/[0.08] bg-white/[0.03] text-xs text-white/50 hover:text-white/80 hover:bg-white/[0.06] disabled:opacity-40 transition-colors flex items-center gap-2"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              onClick={() => {
                devLogout();
                setAuthed(false);
                setOwners([]);
                setOwnersError(false);
              }}
              className="h-10 px-3 rounded-lg border border-white/[0.08] bg-white/[0.03] text-xs text-white/50 hover:text-red-400 hover:border-red-500/20 hover:bg-red-500/5 transition-colors flex items-center gap-2"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5 sm:space-y-6">
        {/* Top-level tenants (organizations) — the authoritative tenant view */}
        <OrganizationsPanel onAuthFailure={handleAuthFailure} />

        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white/85">Owner accounts</h2>
              <p className="text-xs text-white/30 mt-0.5">
                Every owner login across tenants, with credential health.
              </p>
            </div>
            <span className="text-[11px] text-white/25 tabular-nums">
              {owners.length} owner{owners.length === 1 ? "" : "s"}
            </span>
          </div>

          {ownersError ? (
            <div className="rounded-xl border border-amber-500/15 bg-amber-500/[0.04] p-6 sm:p-8 text-center">
              <AlertCircle className="h-6 w-6 text-amber-400/50 mx-auto mb-2" />
              <p className="text-sm text-amber-300/80">Owner accounts could not be loaded.</p>
              <p className="text-xs text-white/30 mt-1">
                Apply the latest migration, then refresh this page.
              </p>
            </div>
          ) : (
            <OwnerAccountList
              owners={owners}
              busyAction={busyAction}
              onResetPassword={handleResetPassword}
              onResetSecurityWord={handleResetSecurityWord}
              onUnlock={handleUnlock}
            />
          )}
        </section>
      </main>

      {reveal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setReveal(null)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-white/[0.08] bg-[#0d0d0e] p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="h-9 w-9 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                  <KeyRound className="h-4 w-4 text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white/85">Temporary password</h3>
                  <p className="text-[11px] text-white/30">
                    For <span className="text-white/50">{reveal.username}</span> — shown once
                  </p>
                </div>
              </div>
              <button
                onClick={() => setReveal(null)}
                className="h-8 w-8 rounded-md text-white/30 hover:text-white/60 hover:bg-white/[0.05] flex items-center justify-center"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 rounded-lg border border-white/[0.08] bg-[#0a0a0b] px-3 py-3 flex items-center gap-2">
              <code className="flex-1 min-w-0 truncate text-sm text-emerald-300">{reveal.password}</code>
              <button
                onClick={() => copyText(reveal.password, "Temporary password copied")}
                className="h-9 w-9 shrink-0 rounded-md border border-white/[0.08] text-white/40 hover:text-white/80 hover:bg-white/[0.05] flex items-center justify-center"
                aria-label="Copy temporary password"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-[11px] leading-relaxed text-white/30">
              Share it with the owner through a secure channel. They must replace it at first sign-in, and
              every existing owner session was revoked.
            </p>

            <button
              onClick={() => setReveal(null)}
              className="mt-4 w-full h-11 rounded-lg bg-white/[0.06] border border-white/[0.08] text-sm text-white/70 hover:bg-white/[0.09] transition-colors"
            >
              Done
            </button>
          </motion.div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Owner directory                                                            */
/* -------------------------------------------------------------------------- */

function relativeTime(iso: string | null): string {
  if (!iso) return "Never";
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff) || diff < 0) return "Just now";
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function OwnerActionIcon({
  onClick,
  busy,
  disabled,
  icon: Icon,
  label,
}: {
  onClick: () => void;
  busy: boolean;
  disabled: boolean;
  icon: React.ElementType;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className="h-9 w-9 rounded-md border border-white/[0.06] text-white/35 hover:text-white/70 hover:bg-white/[0.05] disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
    >
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Icon className="h-3.5 w-3.5" />}
    </button>
  );
}

function OwnerAccountList({
  owners,
  busyAction,
  onResetPassword,
  onResetSecurityWord,
  onUnlock,
}: {
  owners: DevOwnerAccount[];
  busyAction: string | null;
  onResetPassword: (owner: DevOwnerAccount) => void;
  onResetSecurityWord: (owner: DevOwnerAccount) => void;
  onUnlock: (owner: DevOwnerAccount) => void;
}) {
  const busy = (owner: DevOwnerAccount, action: string) =>
    busyAction === `${owner.id}:${action}`;

  if (owners.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-white/[0.08] p-10 text-center">
        <UserRound className="h-7 w-7 text-white/15 mx-auto mb-3" />
        <p className="text-sm text-white/50">No owner accounts yet</p>
        <p className="text-xs text-white/25 mt-1">
          Owner accounts appear here once an organization is provisioned.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] overflow-hidden">
      {/* Tablet / desktop */}
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full min-w-[820px] text-left">
          <thead>
            <tr className="border-b border-white/[0.06] text-[11px] text-white/25">
              <th className="px-4 py-2.5 font-medium">Owner</th>
              <th className="px-3 py-2.5 font-medium">Health</th>
              <th className="px-3 py-2.5 font-medium text-right">Failed</th>
              <th className="px-3 py-2.5 font-medium text-right">Sessions</th>
              <th className="px-3 py-2.5 font-medium">Last seen</th>
              <th className="px-4 py-2.5 font-medium text-right">Credential actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.04]">
            {owners.map((owner) => (
              <tr key={owner.id} className="hover:bg-white/[0.02] transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-8 w-8 shrink-0 rounded-lg bg-white/[0.04] border border-white/[0.06] flex items-center justify-center">
                      <UserRound className="h-3.5 w-3.5 text-white/40" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white/80 truncate">
                        {owner.username}
                      </p>
                      <p className="text-[11px] text-white/30 truncate">
                        {owner.organization_name ?? "Unassigned"}
                        {owner.organization_slug && (
                          <span className="text-white/20"> / {owner.organization_slug}</span>
                        )}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3">
                  <HealthBadge health={owner.health} />
                </td>
                <td className="px-3 py-3 text-right text-xs tabular-nums text-white/50">
                  {Number(owner.failed_attempts)}
                </td>
                <td className="px-3 py-3 text-right text-xs tabular-nums text-white/50">
                  {Number(owner.active_sessions)}
                </td>
                <td className="px-3 py-3 text-[11px] text-white/35 whitespace-nowrap">
                  {relativeTime(owner.last_seen_at)}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1">
                    <OwnerActionIcon
                      onClick={() => onResetPassword(owner)}
                      busy={busy(owner, "password")}
                      disabled={!!busyAction}
                      icon={KeyRound}
                      label="Reset password"
                    />
                    <OwnerActionIcon
                      onClick={() => onResetSecurityWord(owner)}
                      busy={busy(owner, "word")}
                      disabled={!!busyAction}
                      icon={Shield}
                      label="Reset security word"
                    />
                    <OwnerActionIcon
                      onClick={() => onUnlock(owner)}
                      busy={busy(owner, "unlock")}
                      disabled={!!busyAction}
                      icon={Unlock}
                      label="Unlock account"
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile */}
      <div className="lg:hidden divide-y divide-white/[0.04]">
        {owners.map((owner) => (
          <div key={owner.id} className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-white/80 truncate">{owner.username}</p>
                <p className="text-[11px] text-white/30 truncate">
                  {owner.organization_name ?? "Unassigned"}
                  {owner.organization_slug && ` / ${owner.organization_slug}`}
                </p>
              </div>
              <HealthBadge health={owner.health} />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/30">
              <span>{Number(owner.failed_attempts)} failed</span>
              <span>
                {Number(owner.active_sessions)} session
                {Number(owner.active_sessions) === 1 ? "" : "s"}
              </span>
              <span>Last seen {relativeTime(owner.last_seen_at)}</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <ActionButton
                onClick={() => onResetPassword(owner)}
                busy={busy(owner, "password")}
                disabled={!!busyAction}
                icon={KeyRound}
                label="Password"
              />
              <ActionButton
                onClick={() => onResetSecurityWord(owner)}
                busy={busy(owner, "word")}
                disabled={!!busyAction}
                icon={Shield}
                label="Word"
              />
              <ActionButton
                onClick={() => onUnlock(owner)}
                busy={busy(owner, "unlock")}
                disabled={!!busyAction}
                icon={Unlock}
                label="Unlock"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
