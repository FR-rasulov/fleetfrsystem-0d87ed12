import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useAnimation } from "framer-motion";
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Unlock,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useDebounce } from "@/hooks/useDebounce";
import {
  devCheckUsername,
  devCreateCompany,
  devListCompanies,
  devListOwners,
  devLogin,
  devLogout,
  devResetPassword,
  devResetSecurityWord,
  devUnlockAccount,
  devUpdateCompany,
  getDevAdminKey,
  type DevCompany,
  type DevCreateCompanyResult,
  type DevOwnerAccount,
} from "@/lib/devAdminApi";
import { cn } from "@/lib/utils";

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || "company"
  );
}

const USERNAME_RE = /^[a-z0-9._-]{3,64}$/;

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

function formatVolume(value: number | string | null | undefined) {
  const n = Number(value ?? 0);
  return currency.format(Number.isFinite(n) ? n : 0);
}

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
          <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-rose-500/20 to-rose-600/5 border border-rose-500/20 flex items-center justify-center mb-4">
            <Lock className="h-6 w-6 text-rose-400" />
          </div>
          <h1 className="text-xl font-semibold text-white/90 tracking-tight">Dev Command Center</h1>
          <p className="text-sm text-white/40 mt-1.5 text-center">
            Restricted to the platform team. Enter the shared secret to continue.
          </p>
        </div>

        <form
          onSubmit={submit}
          className="rounded-2xl border border-white/[0.06] bg-white/[0.03] backdrop-blur-xl p-5 shadow-2xl shadow-black/40 space-y-4"
        >
          <div className="space-y-1.5">
            <label htmlFor="dev-secret" className="text-[11px] uppercase tracking-wider font-medium text-white/40">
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
                className="w-full h-11 bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 pr-11 text-sm text-white/80 placeholder:text-white/20 outline-none focus:border-rose-500/30 focus:bg-white/[0.06] transition-all"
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
            className="w-full h-11 rounded-lg bg-gradient-to-br from-rose-600 to-rose-700 text-white text-sm font-medium hover:from-rose-500 hover:to-rose-600 disabled:opacity-50 transition-all flex items-center justify-center gap-2"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shield className="h-4 w-4" />}
            Unlock command center
          </button>

          <p className="text-[10px] text-white/20 text-center leading-relaxed">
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
/* Provision form                                                             */
/* -------------------------------------------------------------------------- */

interface ProvisionFormProps {
  onCreated: (result: DevCreateCompanyResult) => void;
}

function ProvisionForm({ onCreated }: ProvisionFormProps) {
  const [name, setName] = useState("");
  const [dot, setDot] = useState("");
  const [mc, setMc] = useState("");
  const [state, setState] = useState("");
  const [address, setAddress] = useState("");
  const [username, setUsername] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [autoPassword, setAutoPassword] = useState(true);
  const [securityWordSetup, setSecurityWordSetup] = useState(true);

  const [checking, setChecking] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [checkedUsername, setCheckedUsername] = useState("");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<DevCreateCompanyResult | null>(null);

  const controls = useAnimation();
  const warnedUsername = useRef("");
  const debouncedUsername = useDebounce(username, 350);

  useEffect(() => {
    const normalized = debouncedUsername.trim().toLowerCase();
    if (!USERNAME_RE.test(normalized)) {
      setAvailable(null);
      setChecking(false);
      setCheckedUsername("");
      return;
    }

    let alive = true;
    setChecking(true);
    devCheckUsername(normalized)
      .then((res) => {
        if (!alive) return;
        setAvailable(res.available);
        setCheckedUsername(normalized);
        if (!res.available) {
          void controls.start({
            x: [0, -10, 10, -8, 8, -4, 4, 0],
            transition: { duration: 0.45 },
          });
          if (warnedUsername.current !== normalized) {
            warnedUsername.current = normalized;
            toast.warning("Username already taken", {
              description: `“${normalized}” is used by another owner account.`,
            });
          }
        }
      })
      .catch(() => {
        if (alive) {
          setAvailable(null);
          setCheckedUsername("");
        }
      })
      .finally(() => {
        if (alive) setChecking(false);
      });

    return () => {
      alive = false;
    };
  }, [debouncedUsername, controls]);

  const normalizedUsername = username.trim().toLowerCase();
  const usernameUnique =
    USERNAME_RE.test(normalizedUsername) &&
    available === true &&
    checkedUsername === normalizedUsername;
  const usernameTaken =
    USERNAME_RE.test(normalizedUsername) &&
    available === false &&
    checkedUsername === normalizedUsername;
  const passwordOk = autoPassword || tempPassword.length >= 8;
  const canSubmit =
    !creating && !!name.trim() && usernameUnique && passwordOk;

  const resetForm = () => {
    setName("");
    setDot("");
    setMc("");
    setState("");
    setAddress("");
    setUsername("");
    setTempPassword("");
    setAvailable(null);
    setCheckedUsername("");
    setSecurityWordSetup(true);
    setAutoPassword(true);
    warnedUsername.current = "";
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setCreating(true);
    try {
      const result = await devCreateCompany({
        name: name.trim(),
        dot: dot.trim(),
        mc: mc.trim(),
        state: state.trim(),
        address: address.trim(),
        username: normalizedUsername,
        temp_password: autoPassword ? undefined : tempPassword,
        security_word_setup: securityWordSetup,
      });
      setCreated(result);
      toast.success("Company provisioned", {
        description: `${result.company.name} is live at /auth?company=${result.company.slug}`,
      });
      resetForm();
      onCreated(result);
    } catch (err) {
      const code = errorCode(err);
      if (code.includes("username_taken")) {
        setAvailable(false);
        setCheckedUsername(normalizedUsername);
        void controls.start({ x: [0, -10, 10, -8, 8, -4, 4, 0] });
        toast.warning("Username already taken");
      } else if (code.includes("password_too_short")) {
        toast.error("Temporary password must be at least 8 characters");
      } else if (code.includes("unauthorized") || code.includes("invalid_secret")) {
        devLogout();
        toast.error("Session expired. Unlock the command center again.");
        window.location.reload();
      } else {
        toast.error("Could not create the company. Try again.");
      }
    } finally {
      setCreating(false);
    }
  };

  const previewSlug = slugify(name || "company");
  const previewUrl = `${window.location.origin}/auth?company=${previewSlug}`;

  return (
    <section className="rounded-xl border border-white/[0.06] bg-white/[0.02] overflow-hidden">
      <div className="flex items-center gap-2.5 px-5 py-4 border-b border-white/[0.06]">
        <div className="h-8 w-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
          <Plus className="h-4 w-4 text-emerald-400" />
        </div>
        <div>
          <h2 className="text-sm font-semibold text-white/80">Provision a company</h2>
          <p className="text-[11px] text-white/30">Creates the tenant, its branding, and the owner account.</p>
        </div>
      </div>

      <form onSubmit={submit} className="p-5 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Company name" required>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Midwest Express Hauling"
              maxLength={120}
              required
              className={inputClass}
            />
          </Field>
          <Field label="State" hint="2-letter code or full name">
            <input
              value={state}
              onChange={(e) => setState(e.target.value)}
              placeholder="OH"
              maxLength={40}
              className={inputClass}
            />
          </Field>
          <Field label="DOT number">
            <input
              value={dot}
              onChange={(e) => setDot(e.target.value)}
              placeholder="1234567"
              maxLength={40}
              className={inputClass}
            />
          </Field>
          <Field label="MC number">
            <input
              value={mc}
              onChange={(e) => setMc(e.target.value)}
              placeholder="MC-765432"
              maxLength={40}
              className={inputClass}
            />
          </Field>
          <div className="md:col-span-2">
            <Field label="Address">
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="1450 Industrial Pkwy, Columbus, OH 43228"
                maxLength={300}
                className={inputClass}
              />
            </Field>
          </div>
        </div>

        {/* Live invite link preview */}
        <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-4 py-3">
          <p className="text-[10px] uppercase tracking-wider text-white/25 font-medium mb-1.5">
            Worker invite link (live preview)
          </p>
          <div className="flex items-center gap-2 min-w-0">
            <code className="flex-1 min-w-0 truncate text-xs text-emerald-300/80">
              {previewUrl}
            </code>
            <button
              type="button"
              onClick={() => copyText(previewUrl, "Invite link copied")}
              className="h-8 w-8 shrink-0 rounded-md border border-white/[0.08] text-white/40 hover:text-white/70 hover:bg-white/[0.05] flex items-center justify-center transition-colors"
              aria-label="Copy invite link"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Owner username" required hint="Lowercase letters, numbers, . _ -">
            <motion.div animate={controls}>
              <div className="relative">
                <input
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setAvailable(null);
                  }}
                  placeholder="midwest-owner"
                  autoComplete="off"
                  maxLength={64}
                  required
                  aria-invalid={usernameTaken}
                  className={cn(
                    inputClass,
                    "pr-10",
                    usernameTaken && "border-destructive focus:border-destructive",
                    usernameUnique && "border-emerald-500/40 focus:border-emerald-500/50",
                  )}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2">
                  {checking ? (
                    <Loader2 className="h-4 w-4 animate-spin text-white/30" />
                  ) : usernameUnique ? (
                    <Check className="h-4 w-4 text-emerald-400" />
                  ) : usernameTaken ? (
                    <ShieldAlert className="h-4 w-4 text-destructive" />
                  ) : null}
                </span>
              </div>
            </motion.div>
            {usernameTaken ? (
              <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-destructive/20 bg-destructive/10 px-2 py-1 text-[11px] text-destructive">
                <AlertCircle className="h-3 w-3" />
                Username already in use — choose another
              </p>
            ) : usernameUnique ? (
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-emerald-400/80">
                <CheckCircle2 className="h-3 w-3" />
                Username is available
              </p>
            ) : normalizedUsername && !USERNAME_RE.test(normalizedUsername) ? (
              <p className="mt-1.5 text-[11px] text-amber-400/80">
                Use 3–64 lowercase letters, numbers, dots, dashes or underscores.
              </p>
            ) : null}
          </Field>

          <Field label="Temporary password" required hint="Owner must replace it at first sign-in">
            <div className="space-y-2">
              <div className="relative">
                <input
                  type="text"
                  value={autoPassword ? "" : tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  disabled={autoPassword}
                  placeholder={autoPassword ? "Generated securely on the server" : "At least 8 characters"}
                  autoComplete="off"
                  className={cn(inputClass, "pr-10 disabled:opacity-50")}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2">
                  <KeyRound className="h-4 w-4 text-white/25" />
                </span>
              </div>
              <label className="inline-flex items-center gap-2 text-[11px] text-white/40 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoPassword}
                  onChange={(e) => setAutoPassword(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-white/20 bg-white/5 accent-emerald-500"
                />
                Generate a strong password automatically
              </label>
            </div>
          </Field>
        </div>

        <label className="flex items-start gap-2.5 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 cursor-pointer">
          <input
            type="checkbox"
            checked={securityWordSetup}
            onChange={(e) => setSecurityWordSetup(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-white/20 bg-white/5 accent-emerald-500"
          />
          <span>
            <span className="block text-xs text-white/60">Prompt the owner to set up a security word</span>
            <span className="block text-[11px] text-white/30 mt-0.5">
              The owner creates their own 4+ character word at first sign-in. Turn off for password-only
              sign-in (no security-word prompt).
            </span>
          </span>
        </label>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <button
            type="submit"
            disabled={!canSubmit}
            className="h-11 px-6 rounded-lg bg-gradient-to-br from-emerald-600 to-emerald-700 text-white text-sm font-medium hover:from-emerald-500 hover:to-emerald-600 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-900/20"
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Building2 className="h-4 w-4" />}
            Create company
          </button>
          {!usernameUnique && normalizedUsername && !usernameTaken && (
            <span className="text-[11px] text-amber-400/70">
              Waiting for the uniqueness check before creating…
            </span>
          )}
        </div>
      </form>

      {created && (
        <div className="border-t border-emerald-500/15 bg-emerald-500/[0.04] p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <div>
                <p className="text-sm font-medium text-emerald-300/90">
                  {created.company.name} is ready
                </p>
                <p className="text-[11px] text-white/30">
                  Owner <span className="text-white/50">{created.owner.username}</span> ·{" "}
                  {created.security_word_setup
                    ? "will set their security word at first sign-in"
                    : "password-only sign-in (no security word)"}
                </p>
              </div>
            </div>
            <button
              onClick={() => setCreated(null)}
              className="h-8 w-8 rounded-md text-white/30 hover:text-white/60 hover:bg-white/[0.05] flex items-center justify-center"
              aria-label="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
            <SecretRow
              label="Invite link"
              value={`${window.location.origin}${created.invite_path}`}
            />
            <SecretRow label="Temporary password (shown once)" value={created.temp_password} />
          </div>
        </div>
      )}
    </section>
  );
}

function Field({
  label,
  hint,
  required,
  children,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] uppercase tracking-wider font-medium text-white/40">
          {label}
          {required && <span className="text-rose-400/70 ml-1">*</span>}
        </span>
        {hint && <span className="text-[10px] text-white/20 truncate">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

const inputClass =
  "w-full h-11 bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 text-sm text-white/80 placeholder:text-white/20 outline-none focus:border-emerald-500/30 focus:bg-white/[0.06] transition-all";

function SecretRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-white/[0.08] bg-[#0d0d0e] px-3 py-2.5">
      <p className="text-[10px] uppercase tracking-wider text-white/25 font-medium mb-1">{label}</p>
      <div className="flex items-center gap-2 min-w-0">
        <code className="flex-1 min-w-0 truncate text-xs text-white/70">{value}</code>
        <button
          onClick={() => copyText(value, `${label} copied`)}
          className="h-8 w-8 shrink-0 rounded-md border border-white/[0.08] text-white/40 hover:text-white/70 hover:bg-white/[0.05] flex items-center justify-center transition-colors"
          aria-label={`Copy ${label}`}
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Company cards                                                              */
/* -------------------------------------------------------------------------- */

const HEALTH_TONE: Record<string, string> = {
  Active: "text-emerald-400 border-emerald-500/20 bg-emerald-500/10",
  Locked: "text-red-400 border-red-500/20 bg-red-500/10",
  "Pending Setup": "text-amber-400 border-amber-500/20 bg-amber-500/10",
};

function HealthBadge({ health }: { health: DevCompany["owner_health"] }) {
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
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium",
        HEALTH_TONE[key] ?? "text-white/40 border-white/10 bg-white/[0.04]",
      )}
    >
      {icon}
      {key}
    </span>
  );
}

function Metric({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  icon: React.ElementType;
  tone: string;
}) {
  return (
    <div className="rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2.5">
      <div className="flex items-center gap-1.5 mb-1">
        <Icon className={cn("h-3 w-3", tone)} />
        <span className="text-[9px] uppercase tracking-wider text-white/25 truncate">{label}</span>
      </div>
      <p className="text-base font-semibold text-white/80 tabular-nums truncate">{value}</p>
    </div>
  );
}

interface OwnerRef {
  id: string;
  username: string | null;
}

interface CompanyCardProps {
  company: DevCompany;
  busyAction: string | null;
  onEdit: (company: DevCompany) => void;
  onResetPassword: (company: DevCompany) => void;
  onResetSecurityWord: (company: DevCompany) => void;
  onUnlock: (company: DevCompany) => void;
}

function CompanyCard({
  company,
  busyAction,
  onEdit,
  onResetPassword,
  onResetSecurityWord,
  onUnlock,
}: CompanyCardProps) {
  const inviteUrl = `${window.location.origin}/auth?company=${company.slug}`;
  const ownerKey = company.owner_id ?? company.id;
  const isBusy = (action: string) => busyAction === `${ownerKey}:${action}`;

  return (
    <motion.article
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-xl border border-white/[0.06] bg-white/[0.02] overflow-hidden flex flex-col"
    >
      <div className="p-4 sm:p-5 border-b border-white/[0.05]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white/85 truncate">{company.name}</h3>
            <p className="text-[11px] text-white/30 truncate mt-0.5">
              {[company.state, company.dot && `DOT ${company.dot}`, company.mc && `MC ${company.mc}`]
                .filter(Boolean)
                .join(" · ") || "No authority details"}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <HealthBadge health={company.owner_health} />
            <button
              onClick={() => onEdit(company)}
              className="h-9 w-9 rounded-md border border-white/[0.07] text-white/35 hover:text-white/70 hover:bg-white/[0.05] flex items-center justify-center transition-colors"
              aria-label={`Edit ${company.name}`}
              title="Edit company"
            >
              <Pencil className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-white/[0.05] bg-white/[0.02] px-2.5 py-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-white/40 min-w-0">
            <UserRound className="h-3 w-3 shrink-0" />
            <span className="truncate">{company.owner_username ?? "No owner yet"}</span>
          </span>
          <span className="text-[10px] text-white/25 shrink-0">/{company.slug}</span>
        </div>
      </div>

      <div className="p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-3 gap-2">
        <Metric label="Trucks" value={Number(company.trucks)} icon={Truck} tone="text-amber-400" />
        <Metric label="Trailers" value={Number(company.trailers)} icon={Truck} tone="text-sky-400" />
        <Metric label="Active workers" value={Number(company.active_workers)} icon={Users} tone="text-emerald-400" />
        <Metric label="Pending" value={Number(company.pending_requests)} icon={UserRound} tone="text-violet-400" />
        <Metric
          label="Breakdown cases"
          value={`${Number(company.resolved_cases)}/${Number(company.total_cases)}`}
          icon={CheckCircle2}
          tone="text-blue-400"
        />
        <Metric label="Volume" value={formatVolume(company.payment_volume)} icon={Building2} tone="text-emerald-400" />
      </div>

      <div className="px-4 sm:px-5 pb-4">
        <div className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-[#0d0d0e] px-2.5 py-2">
          <code className="flex-1 min-w-0 truncate text-[11px] text-emerald-300/70">{inviteUrl}</code>
          <button
            onClick={() => copyText(inviteUrl, "Invite link copied")}
            className="h-8 w-8 shrink-0 rounded-md text-white/35 hover:text-white/70 hover:bg-white/[0.05] flex items-center justify-center"
            aria-label="Copy invite link"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <a
            href={inviteUrl}
            target="_blank"
            rel="noreferrer"
            className="h-8 w-8 shrink-0 rounded-md text-white/35 hover:text-white/70 hover:bg-white/[0.05] flex items-center justify-center"
            aria-label="Open invite link"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      <div className="mt-auto px-4 sm:px-5 pb-4 sm:pb-5 grid grid-cols-3 gap-2">
        <ActionButton
          onClick={() => onResetPassword(company)}
          busy={isBusy("password")}
          disabled={!company.owner_id || !!busyAction}
          icon={KeyRound}
          label="Password"
        />
        <ActionButton
          onClick={() => onResetSecurityWord(company)}
          busy={isBusy("word")}
          disabled={!company.owner_id || !!busyAction}
          icon={Shield}
          label="Word"
        />
        <ActionButton
          onClick={() => onUnlock(company)}
          busy={isBusy("unlock")}
          disabled={!company.owner_id || !!busyAction}
          icon={Unlock}
          label="Unlock"
        />
      </div>
    </motion.article>
  );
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
      className="h-11 sm:h-9 rounded-lg border border-white/[0.07] bg-white/[0.02] text-[11px] text-white/45 hover:text-white/75 hover:bg-white/[0.05] disabled:opacity-35 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-1.5 px-2"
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
  const [companies, setCompanies] = useState<DevCompany[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [reveal, setReveal] = useState<{ username: string; password: string } | null>(null);
  const [owners, setOwners] = useState<DevOwnerAccount[]>([]);
  const [ownersError, setOwnersError] = useState(false);
  const [editing, setEditing] = useState<DevCompany | null>(null);
  const [query, setQuery] = useState("");

  const handleAuthFailure = useCallback(() => {
    devLogout();
    setAuthed(false);
    setCompanies([]);
    setOwners([]);
    setEditing(null);
  }, []);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setLoadError(null);

    // Load the two datasets independently: a missing owner RPC must not take
    // the company directory down with it.
    const [companyResult, ownerResult] = await Promise.allSettled([
      devListCompanies(),
      devListOwners(),
    ]);

    const authFailed = [companyResult, ownerResult].some(
      (result) =>
        result.status === "rejected" &&
        /unauthorized|invalid_secret/.test(errorCode(result.reason)),
    );
    if (authFailed) {
      handleAuthFailure();
      toast.error("Dev session expired. Unlock the command center again.");
      setLoading(false);
      return;
    }

    if (companyResult.status === "fulfilled") {
      setCompanies(companyResult.value);
    } else {
      const code = errorCode(companyResult.reason);
      setLoadError(
        code.includes("dev_admin_not_configured")
          ? "DEV_ADMIN_SECRET is not configured on the server."
          : "Could not load companies.",
      );
    }

    if (ownerResult.status === "fulfilled") {
      setOwners(ownerResult.value);
      setOwnersError(false);
    } else {
      setOwners([]);
      setOwnersError(true);
    }

    setLoading(false);
  }, [handleAuthFailure]);

  useEffect(() => {
    if (authed) void load();
  }, [authed, load]);

  // Keep the KPI overview live without a manual refresh.
  useEffect(() => {
    if (!authed) return;
    const t = setInterval(() => void load(true), 60_000);
    return () => clearInterval(t);
  }, [authed, load]);

  const handleCreated = useCallback(() => {
    void load(true);
  }, [load]);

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

  const visibleCompanies = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter((c) =>
      [c.name, c.slug, c.owner_username, c.state, c.dot, c.mc]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [companies, query]);

  if (!authed) {
    return <SecretGate onUnlocked={() => setAuthed(true)} />;
  }

  const totals = companies.reduce(
    (acc, c) => ({
      companies: acc.companies + 1,
      trucks: acc.trucks + Number(c.trucks),
      workers: acc.workers + Number(c.active_workers),
      pending: acc.pending + Number(c.pending_requests),
      volume: acc.volume + Number(c.payment_volume),
    }),
    { companies: 0, trucks: 0, workers: 0, pending: 0, volume: 0 },
  );

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white/80">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#0a0a0b]/85 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 shrink-0 rounded-lg bg-gradient-to-br from-rose-500/20 to-rose-600/5 border border-rose-500/20 flex items-center justify-center">
              <Shield className="h-4 w-4 text-rose-400" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white/85 truncate">Dev Command Center</p>
              <p className="text-[10px] text-white/25 truncate hidden sm:block">
                Platform provisioning &amp; tenant operations
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void load()}
              disabled={loading}
              className="h-10 px-3 rounded-lg border border-white/[0.08] bg-white/[0.03] text-xs text-white/50 hover:text-white/80 hover:bg-white/[0.06] disabled:opacity-40 transition-all flex items-center gap-2"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              onClick={() => {
                devLogout();
                setAuthed(false);
                setCompanies([]);
                setOwners([]);
                setOwnersError(false);
                setEditing(null);
              }}
              className="h-10 px-3 rounded-lg border border-white/[0.08] bg-white/[0.03] text-xs text-white/50 hover:text-red-400 hover:border-red-500/20 hover:bg-red-500/5 transition-all flex items-center gap-2"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5 sm:space-y-6">
        {/* KPI strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <Kpi label="Companies" value={totals.companies} icon={Building2} tone="text-blue-400" />
          <Kpi label="Trucks" value={totals.trucks} icon={Truck} tone="text-amber-400" />
          <Kpi label="Active workers" value={totals.workers} icon={Users} tone="text-emerald-400" />
          <Kpi label="Pending" value={totals.pending} icon={UserRound} tone="text-violet-400" />
          <div className="col-span-2 sm:col-span-1">
            <Kpi label="Payment volume" value={formatVolume(totals.volume)} icon={Building2} tone="text-emerald-400" />
          </div>
        </div>

        <ProvisionForm onCreated={handleCreated} />

        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white/85">Companies</h2>
              <p className="text-xs text-white/30 mt-0.5">
                Per-tenant fleet, workforce, cases and credential health.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/20" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search companies, owners…"
                  aria-label="Search companies"
                  className="h-11 sm:h-10 w-full bg-white/[0.04] border border-white/[0.08] rounded-lg pl-8 pr-3 text-xs text-white/70 placeholder:text-white/20 outline-none focus:border-emerald-500/25 transition-all"
                />
              </div>
              <span className="text-[10px] uppercase tracking-wider text-white/25 tabular-nums shrink-0">
                {companies.length} tenant{companies.length === 1 ? "" : "s"}
              </span>
            </div>
          </div>

          {loading && companies.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-72 rounded-xl bg-white/[0.03] border border-white/[0.06] animate-pulse" />
              ))}
            </div>
          ) : loadError ? (
            <div className="rounded-xl border border-red-500/10 bg-red-500/5 p-8 text-center">
              <AlertCircle className="h-7 w-7 text-red-400/50 mx-auto mb-3" />
              <p className="text-sm text-red-400/70">{loadError}</p>
              <button
                onClick={() => void load()}
                className="mt-3 text-xs text-white/40 hover:text-white/60 underline"
              >
                Try again
              </button>
            </div>
          ) : companies.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.08] p-12 text-center">
              <Building2 className="h-8 w-8 text-white/15 mx-auto mb-3" />
              <p className="text-sm text-white/50">No companies yet</p>
              <p className="text-xs text-white/25 mt-1">
                Provision the first tenant above to generate its invite link and owner account.
              </p>
            </div>
          ) : visibleCompanies.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.08] p-12 text-center">
              <Search className="h-8 w-8 text-white/15 mx-auto mb-3" />
              <p className="text-sm text-white/50">No companies match “{query}”</p>
              <button
                onClick={() => setQuery("")}
                className="mt-2 text-xs text-white/40 hover:text-white/60 underline"
              >
                Clear search
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleCompanies.map((company) => (
                <CompanyCard
                  key={company.id}
                  company={company}
                  busyAction={busyAction}
                  onEdit={setEditing}
                  onResetPassword={(c) =>
                    c.owner_id &&
                    handleResetPassword({ id: c.owner_id, username: c.owner_username })
                  }
                  onResetSecurityWord={(c) =>
                    c.owner_id &&
                    handleResetSecurityWord({ id: c.owner_id, username: c.owner_username })
                  }
                  onUnlock={(c) =>
                    c.owner_id &&
                    handleUnlock({ id: c.owner_id, username: c.owner_username })
                  }
                />
              ))}
            </div>
          )}
        </section>

        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white/85">Owner accounts</h2>
              <p className="text-xs text-white/30 mt-0.5">
                Every owner login across tenants, with credential health.
              </p>
            </div>
            <span className="text-[10px] uppercase tracking-wider text-white/25 tabular-nums">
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

      {editing && (
        <EditCompanyDialog
          company={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load(true);
          }}
        />
      )}

      {reveal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setReveal(null)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#0d0d0e] p-5 shadow-2xl"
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
              className="mt-4 w-full h-11 rounded-lg bg-white/[0.06] border border-white/[0.08] text-sm text-white/70 hover:bg-white/[0.09] transition-all"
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
          Provision a company above and its owner login appears here.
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
            <tr className="border-b border-white/[0.06] text-[10px] uppercase tracking-wider text-white/25">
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
                      <p className="text-[10px] text-white/30 truncate">
                        {owner.company_name ?? "Unassigned"}
                        {owner.company_slug && (
                          <span className="text-white/20"> / {owner.company_slug}</span>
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
                  {owner.company_name ?? "Unassigned"}
                  {owner.company_slug && ` / ${owner.company_slug}`}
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

/* -------------------------------------------------------------------------- */
/* Edit company                                                               */
/* -------------------------------------------------------------------------- */

function EditCompanyDialog({
  company,
  onClose,
  onSaved,
}: {
  company: DevCompany;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(company.name);
  const [dot, setDot] = useState(company.dot ?? "");
  const [mc, setMc] = useState(company.mc ?? "");
  const [state, setState] = useState(company.state ?? "");
  const [address, setAddress] = useState(company.address ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inviteUrl = `${window.location.origin}/auth?company=${company.slug}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Company name is required");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await devUpdateCompany({
        company_id: company.id,
        name: name.trim(),
        dot: dot.trim(),
        mc: mc.trim(),
        state: state.trim(),
        address: address.trim(),
      });
      toast.success("Company updated", {
        description: `${name.trim()} saved. The invite slug /${company.slug} stays the same.`,
      });
      onSaved();
    } catch (err) {
      const code = errorCode(err);
      if (code.includes("unauthorized") || code.includes("invalid_secret")) {
        toast.error("Dev session expired. Unlock the command center again.");
      } else if (code.includes("company_not_found")) {
        setError("That company no longer exists.");
      } else {
        setError("Could not save the company.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto overscroll-contain rounded-2xl border border-white/[0.08] bg-[#0d0d0e] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
              <Pencil className="h-4 w-4 text-blue-400" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white/85">Edit company</h3>
              <p className="text-[11px] text-white/30">
                Authority details and display name for <span className="text-white/50">{company.slug}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="h-8 w-8 rounded-md text-white/30 hover:text-white/60 hover:bg-white/[0.05] flex items-center justify-center"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="p-5 space-y-4">
          <Field label="Company name" required>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Midwest Express Logistics"
              maxLength={120}
              required
              className={inputClass}
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="DOT number">
              <input
                value={dot}
                onChange={(e) => setDot(e.target.value)}
                placeholder="1234567"
                maxLength={40}
                className={inputClass}
              />
            </Field>
            <Field label="MC number">
              <input
                value={mc}
                onChange={(e) => setMc(e.target.value)}
                placeholder="MC-765432"
                maxLength={40}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="State">
              <input
                value={state}
                onChange={(e) => setState(e.target.value)}
                placeholder="OH"
                maxLength={40}
                className={inputClass}
              />
            </Field>
            <Field label="Address">
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="1450 Industrial Pkwy, Columbus, OH"
                maxLength={300}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5">
            <p className="text-[10px] uppercase tracking-wider text-white/25 font-medium mb-1.5">
              Worker invite link (unchanged)
            </p>
            <div className="flex items-center gap-2 min-w-0">
              <code className="flex-1 min-w-0 truncate text-[11px] text-emerald-300/70">
                {inviteUrl}
              </code>
              <button
                type="button"
                onClick={() => copyText(inviteUrl, "Invite link copied")}
                className="h-8 w-8 shrink-0 rounded-md border border-white/[0.08] text-white/40 hover:text-white/70 hover:bg-white/[0.05] flex items-center justify-center transition-colors"
                aria-label="Copy invite link"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {error && (
            <p className="inline-flex items-center gap-1.5 text-[11px] text-red-400/80">
              <AlertCircle className="h-3 w-3" /> {error}
            </p>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="h-11 sm:h-10 px-4 rounded-lg border border-white/[0.08] text-sm text-white/50 hover:text-white/80 hover:bg-white/[0.04] disabled:opacity-40 transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="h-11 sm:h-10 px-5 rounded-lg bg-gradient-to-br from-blue-600 to-blue-700 text-white text-sm font-medium hover:from-blue-500 hover:to-blue-600 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save changes
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

function Kpi({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  icon: React.ElementType;
  tone: string;
}) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-[9px] uppercase tracking-wider text-white/25 truncate">{label}</span>
        <Icon className={cn("h-3.5 w-3.5 shrink-0", tone)} />
      </div>
      <p className="text-lg sm:text-xl font-semibold text-white/85 tabular-nums truncate">{value}</p>
    </div>
  );
}
