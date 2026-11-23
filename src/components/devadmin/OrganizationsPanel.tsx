import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useAnimation, AnimatePresence } from "framer-motion";
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  MoreHorizontal,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  ShieldAlert,
  Sprout,
  Truck,
  Unlock,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useDebounce } from "@/hooks/useDebounce";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  devCheckOrgSlug,
  devCheckUsername,
  devCreateOrganization,
  devListOrganizations,
  devResetPassword,
  devResetSecurityWord,
  devSetOrganizationStatus,
  devUnlockAccount,
  type DevCreateOrganizationResult,
  type DevOrganization,
} from "@/lib/devAdminApi";

/**
 * Organizations = top-level tenants (the paying account).
 *
 * Provisioning an organization here creates the tenant, its branding and its
 * owner account only. It NEVER inserts a carrier into the operational
 * /companies workspace — a new tenant starts with a blank slate.
 */

const SPRING = { type: "spring", stiffness: 380, damping: 28 } as const;
const SHAKE = {
  x: [-8, 8, -6, 6, -3, 3, 0],
  transition: { duration: 0.35, ease: "easeInOut" as const },
};

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const USERNAME_RE = /^[a-z0-9._-]{3,64}$/;

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "") || ""
  );
}

function errorCode(err: unknown): string {
  return String((err as { message?: string })?.message ?? err ?? "");
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(label);
  } catch {
    toast.error("Could not copy — select the text manually");
  }
}

const inputClass =
  "w-full h-10 rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 text-sm text-white/80 placeholder:text-white/20 outline-none transition-colors focus:border-emerald-500/40 focus:bg-white/[0.03]";

function Field({
  label,
  hint,
  error,
  required,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-medium text-white/30">
        <span>
          {label}
          {required && <span className="text-rose-400/70"> *</span>}
        </span>
        {hint && <span className="normal-case tracking-normal text-white/20">{hint}</span>}
      </span>
      {children}
      {error && (
        <span className="mt-1 flex items-center gap-1 text-[11px] font-medium text-destructive">
          <ShieldAlert className="h-3 w-3" /> {error}
        </span>
      )}
    </label>
  );
}

function StatusBadge({ status }: { status: string }) {
  const active = status === "active";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
        active
          ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
          : "border-rose-500/25 bg-rose-500/10 text-rose-300",
      )}
    >
      <span
        className={cn("h-1.5 w-1.5 rounded-full", active ? "bg-emerald-400" : "bg-rose-400")}
      />
      {active ? "Active" : "Suspended"}
    </span>
  );
}

function HealthDot({ health }: { health: DevOrganization["owner_health"] }) {
  const tone =
    health === "Active"
      ? "text-emerald-300 border-emerald-500/25 bg-emerald-500/10"
      : health === "Locked"
        ? "text-rose-300 border-rose-500/25 bg-rose-500/10"
        : "text-amber-300 border-amber-500/25 bg-amber-500/10";
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]", tone)}>
      {health ?? "No owner"}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Create form                                                                */
/* -------------------------------------------------------------------------- */

function OrganizationProvisionForm({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [securityWord, setSecurityWord] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [slugAvailable, setSlugAvailable] = useState<boolean | null>(null);
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
  const [checkingSlug, setCheckingSlug] = useState(false);
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<DevCreateOrganizationResult | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const slugControls = useAnimation();
  const usernameControls = useAnimation();
  const collisionNotified = useRef({ slug: false, username: false });

  const effectiveSlug = slugTouched ? slugify(slug) : slugify(name);
  const debouncedSlug = useDebounce(effectiveSlug, 350);
  const debouncedUsername = useDebounce(username.trim().toLowerCase(), 350);

  // Live slug collision check across every tenant.
  useEffect(() => {
    let alive = true;
    if (!debouncedSlug || !SLUG_RE.test(debouncedSlug)) {
      setSlugAvailable(null);
      setCheckingSlug(false);
      return;
    }
    setCheckingSlug(true);
    devCheckOrgSlug(debouncedSlug)
      .then((res) => {
        if (!alive) return;
        setSlugAvailable(!!res.available);
        if (!res.available && !collisionNotified.current.slug) {
          collisionNotified.current.slug = true;
          void slugControls.start(SHAKE);
          toast.error("Username or slug already in use by another organization.", {
            id: "org-slug-collision",
          });
        }
        if (res.available) collisionNotified.current.slug = false;
      })
      .catch(() => alive && setSlugAvailable(null))
      .finally(() => alive && setCheckingSlug(false));
    return () => {
      alive = false;
    };
  }, [debouncedSlug, slugControls]);

  // Live owner-username collision check across every tenant.
  useEffect(() => {
    let alive = true;
    if (!debouncedUsername || !USERNAME_RE.test(debouncedUsername)) {
      setUsernameAvailable(null);
      setCheckingUsername(false);
      return;
    }
    setCheckingUsername(true);
    devCheckUsername(debouncedUsername)
      .then((res) => {
        if (!alive) return;
        setUsernameAvailable(!!res.available);
        if (!res.available && !collisionNotified.current.username) {
          collisionNotified.current.username = true;
          void usernameControls.start(SHAKE);
          toast.error("Username or slug already in use by another organization.", {
            id: "org-username-collision",
          });
        }
        if (res.available) collisionNotified.current.username = false;
      })
      .catch(() => alive && setUsernameAvailable(null))
      .finally(() => alive && setCheckingUsername(false));
    return () => {
      alive = false;
    };
  }, [debouncedUsername, usernameControls]);

  const slugTaken = slugAvailable === false;
  const usernameTaken = usernameAvailable === false;

  const passwordTooShort = password.length > 0 && password.length < 12;
  const wordTooShort = securityWord.length > 0 && securityWord.length < 4;

  const canSubmit =
    !!name.trim() &&
    !!effectiveSlug &&
    SLUG_RE.test(effectiveSlug) &&
    USERNAME_RE.test(username.trim().toLowerCase()) &&
    password.length >= 12 &&
    securityWord.trim().length >= 4 &&
    !slugTaken &&
    !usernameTaken &&
    !checkingSlug &&
    !checkingUsername &&
    slugAvailable !== null &&
    usernameAvailable !== null &&
    !creating;

  const reset = () => {
    setName("");
    setSlug("");
    setSlugTouched(false);
    setUsername("");
    setPassword("");
    setSecurityWord("");
    setSlugAvailable(null);
    setUsernameAvailable(null);
    setCreated(null);
    setFormError(null);
    collisionNotified.current = { slug: false, username: false };
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setCreating(true);
    setFormError(null);
    try {
      const res = await devCreateOrganization({
        name: name.trim(),
        slug: effectiveSlug,
        username: username.trim().toLowerCase(),
        temp_password: password,
        security_word: securityWord.trim(),
      });
      setCreated(res);
      toast.success("Organization provisioned", {
        description: `${res.organization.name} starts with 0 carriers.`,
      });
      onCreated();
    } catch (err) {
      const code = errorCode(err);
      if (code.includes("slug_taken")) {
        setSlugAvailable(false);
        void slugControls.start(SHAKE);
        setFormError("That slug is already used by another organization.");
      } else if (code.includes("username_taken")) {
        setUsernameAvailable(false);
        void usernameControls.start(SHAKE);
        setFormError("That owner username is already in use.");
      } else if (code.includes("security_word_too_short")) {
        setFormError("The security word needs at least 4 characters.");
      } else if (code.includes("password_too_short")) {
        setFormError("The temporary password needs at least 12 characters.");
      } else if (code.includes("unauthorized")) {
        setFormError("Dev session expired — unlock the command center again.");
      } else {
        setFormError("Could not provision the organization.");
      }
    } finally {
      setCreating(false);
    }
  };

  if (created) {
    return (
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING}
        className="overflow-hidden rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04]"
      >
        <div className="flex items-center gap-2.5 border-b border-emerald-500/15 px-5 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/10">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-white/85">
              {created.organization.name} is live
            </h2>
            <p className="text-[11px] text-white/35">
              Tenant created with a blank operational workspace — 0 carriers, 0 trucks, 0 cases.
            </p>
          </div>
        </div>

        <div className="space-y-3 p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <p className="text-[11px] text-white/25">Owner username</p>
              <p className="mt-0.5 truncate font-mono text-sm text-white/80">
                {created.owner.username}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <p className="text-[11px] text-white/25">
                Temporary password
              </p>
              <p className="mt-0.5 truncate font-mono text-sm text-emerald-300/90">
                {created.temp_password}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400/80" />
            <p className="min-w-0 flex-1 text-[11px] text-white/40">
              Security word is set. The owner verifies it at first sign-in and must replace the
              temporary password.
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
            <code className="min-w-0 flex-1 truncate text-xs text-emerald-300/80">
              {`${window.location.origin}${created.invite_path}`}
            </code>
            <button
              type="button"
              onClick={() =>
                copyText(`${window.location.origin}${created.invite_path}`, "Invite link copied")
              }
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/[0.08] text-white/40 transition-colors hover:bg-white/[0.05] hover:text-white/70"
              aria-label="Copy invite link"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={reset}
            className="h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] text-xs text-white/60 transition-colors hover:bg-white/[0.06] hover:text-white/85 sm:w-auto sm:px-5"
          >
            Provision another organization
          </button>
        </div>
      </motion.section>
    );
  }

  return (
    <section className="overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.02]">
      <div className="flex items-center gap-2.5 border-b border-white/[0.06] px-5 py-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-violet-500/20 bg-violet-500/10">
          <Building2 className="h-4 w-4 text-violet-400" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-white/80">Provision an organization</h2>
          <p className="text-[11px] text-white/30">
            Top-level tenant — separate from carrier companies. Starts empty.
          </p>
        </div>
      </div>

      <form onSubmit={submit} className="space-y-4 p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Organization name" required>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Apex Logistics LLC"
              maxLength={120}
              required
              className={inputClass}
            />
          </Field>

          <Field
            label="Slug"
            required
            hint="invite link"
            error={slugTaken ? "Slug already used by another organization" : null}
          >
            <motion.div animate={slugControls}>
              <div className="relative">
                <input
                  value={slugTouched ? slug : effectiveSlug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(e.target.value);
                    setSlugAvailable(null);
                  }}
                  placeholder="apex-logistics"
                  autoComplete="off"
                  maxLength={64}
                  required
                  aria-invalid={slugTaken}
                  className={cn(
                    inputClass,
                    "pr-10 font-mono text-[13px]",
                    slugTaken && "border-destructive focus:border-destructive",
                    slugAvailable && "border-emerald-500/40",
                  )}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2">
                  {checkingSlug ? (
                    <Loader2 className="h-4 w-4 animate-spin text-white/30" />
                  ) : slugAvailable ? (
                    <Check className="h-4 w-4 text-emerald-400" />
                  ) : slugTaken ? (
                    <X className="h-4 w-4 text-destructive" />
                  ) : null}
                </span>
              </div>
            </motion.div>
            <p className="mt-1 truncate text-[11px] text-white/20">
              /auth?org={effectiveSlug || "your-slug"}
            </p>
          </Field>

          <Field
            label="Owner username"
            required
            hint="lowercase, . _ -"
            error={usernameTaken ? "Username already in use by another organization" : null}
          >
            <motion.div animate={usernameControls}>
              <div className="relative">
                <input
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setUsernameAvailable(null);
                  }}
                  placeholder="apex-owner"
                  autoComplete="off"
                  maxLength={64}
                  required
                  aria-invalid={usernameTaken}
                  className={cn(
                    inputClass,
                    "pr-10",
                    usernameTaken && "border-destructive focus:border-destructive",
                    usernameAvailable && "border-emerald-500/40",
                  )}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2">
                  {checkingUsername ? (
                    <Loader2 className="h-4 w-4 animate-spin text-white/30" />
                  ) : usernameAvailable ? (
                    <Check className="h-4 w-4 text-emerald-400" />
                  ) : usernameTaken ? (
                    <X className="h-4 w-4 text-destructive" />
                  ) : null}
                </span>
              </div>
            </motion.div>
          </Field>

          <Field
            label="Temporary password"
            required
            hint="min 12 characters"
            error={passwordTooShort ? "At least 12 characters" : null}
          >
            <div className="relative">
              <input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="••••••••••••"
                className={cn(inputClass, "pr-10 font-mono text-[13px]")}
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-white/30 transition-colors hover:text-white/70"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>
            </div>
          </Field>

          <div className="md:col-span-2">
            <Field
              label="Owner security word"
              required
              hint="2nd factor, min 4 characters"
              error={wordTooShort ? "At least 4 characters" : null}
            >
              <input
                value={securityWord}
                onChange={(e) => setSecurityWord(e.target.value)}
                autoComplete="off"
                placeholder="e.g. blue-harbor"
                className={inputClass}
              />
            </Field>
          </div>
        </div>

        <AnimatePresence>
          {(slugTaken || usernameTaken) && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={SPRING}
              className="overflow-hidden"
            >
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
                <p className="text-[11px] font-medium text-destructive">
                  Username or slug already in use by another organization.
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {formError && (
          <p className="text-[11px] font-medium text-destructive">{formError}</p>
        )}

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] text-white/25">
            Creates the tenant, owner account and per-tenant workflow defaults only.
          </p>
          <button
            type="submit"
            disabled={!canSubmit}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-emerald-500/90 px-5 text-xs font-semibold text-emerald-950 transition-colors hover:bg-emerald-400 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 sm:h-10 sm:w-auto"
          >
            {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Provision organization
          </button>
        </div>
      </form>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* List                                                                       */
/* -------------------------------------------------------------------------- */

function MetricTile({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
}) {
  return (
    <div className="rounded-lg border border-white/[0.05] bg-white/[0.02] px-2.5 py-2">
      <div className="flex items-center gap-1.5 text-[11px] text-white/25">
        <Icon className={cn("h-3 w-3", tone)} />
        <span className="truncate">{label}</span>
      </div>
      <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-white/85">{value}</p>
    </div>
  );
}

function OrganizationsTable({
  organizations,
  busy,
  onAction,
}: {
  organizations: DevOrganization[];
  busy: string | null;
  onAction: (action: OrgAction) => void;
}) {
  return (
    <div className="hidden overflow-x-auto rounded-xl border border-white/[0.06] md:block">
      <table className="w-full min-w-[980px] text-left text-xs">
        <thead className="sticky top-0 z-10 bg-[#0a0a0b]/95 backdrop-blur">
          <tr className="border-b border-white/[0.06] text-[11px] text-white/25">
            <th className="px-4 py-3 font-medium">Organization</th>
            <th className="px-3 py-3 font-medium">Status</th>
            <th className="px-3 py-3 font-medium">Owner</th>
            <th className="px-3 py-3 text-right font-medium">Staff</th>
            <th className="px-3 py-3 text-right font-medium">Carriers</th>
            <th className="px-3 py-3 text-right font-medium">Trucks</th>
            <th className="px-3 py-3 text-right font-medium">Trailers</th>
            <th className="px-3 py-3 text-right font-medium">Active cases</th>
            <th className="px-3 py-3 font-medium">Created</th>
            <th className="px-3 py-3 text-right font-medium">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.04]">
          {organizations.map((org) => (
            <tr key={org.id} className="transition-colors hover:bg-white/[0.02]">
              <td className="px-4 py-3">
                <p className="truncate text-sm font-medium text-white/85">{org.name}</p>
                <p className="truncate font-mono text-[11px] text-white/25">/{org.slug}</p>
              </td>
              <td className="px-3 py-3">
                <StatusBadge status={org.status} />
              </td>
              <td className="px-3 py-3">
                <p className="truncate text-white/70">{org.owner_username ?? "—"}</p>
                <div className="mt-1">
                  <HealthDot health={org.owner_health} />
                </div>
              </td>
              <td className="px-3 py-3 text-right tabular-nums text-white/70">{org.staff_count}</td>
              <td className="px-3 py-3 text-right tabular-nums text-white/70">
                {org.companies_count}
              </td>
              <td className="px-3 py-3 text-right tabular-nums text-white/70">{org.trucks_count}</td>
              <td className="px-3 py-3 text-right tabular-nums text-white/70">
                {org.trailers_count}
              </td>
              <td className="px-3 py-3 text-right tabular-nums text-white/70">
                {org.active_cases_count}
              </td>
              <td className="px-3 py-3 whitespace-nowrap text-white/40">
                {new Date(org.created_at).toLocaleDateString()}
              </td>
              <td className="px-3 py-3 text-right">
                <OrgActions org={org} busy={busy} onAction={onAction} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OrganizationCards({
  organizations,
  busy,
  onAction,
}: {
  organizations: DevOrganization[];
  busy: string | null;
  onAction: (action: OrgAction) => void;
}) {
  return (
    <div className="space-y-3 md:hidden">
      {organizations.map((org) => (
        <motion.article
          key={org.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SPRING}
          className="overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.02]"
        >
          <div className="flex items-start justify-between gap-3 border-b border-white/[0.05] p-4">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white/85">{org.name}</p>
              <p className="truncate font-mono text-[11px] text-white/25">/{org.slug}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <StatusBadge status={org.status} />
                <HealthDot health={org.owner_health} />
              </div>
            </div>
            <OrgActions org={org} busy={busy} onAction={onAction} />
          </div>

          <div className="grid grid-cols-2 gap-2 p-3">
            <MetricTile label="Staff" value={org.staff_count} icon={Users} tone="text-emerald-400" />
            <MetricTile
              label="Carriers"
              value={org.companies_count}
              icon={Building2}
              tone="text-blue-400"
            />
            <MetricTile label="Trucks" value={org.trucks_count} icon={Truck} tone="text-amber-400" />
            <MetricTile
              label="Trailers"
              value={org.trailers_count}
              icon={Truck}
              tone="text-sky-400"
            />
            <MetricTile
              label="Active cases"
              value={org.active_cases_count}
              icon={CheckCircle2}
              tone="text-violet-400"
            />
            <MetricTile
              label="Pending"
              value={org.pending_requests_count}
              icon={UserRound}
              tone="text-rose-400"
            />
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-white/[0.05] px-4 py-2.5">
            <span className="font-mono text-[11px] text-white/30">
              {org.owner_username ?? "no owner"}
            </span>
            <span className="text-[11px] text-white/25">
              {new Date(org.created_at).toLocaleDateString()}
            </span>
          </div>
        </motion.article>
      ))}
    </div>
  );
}

type OrgAction =
  | { type: "password"; org: DevOrganization }
  | { type: "word"; org: DevOrganization }
  | { type: "unlock"; org: DevOrganization }
  | { type: "invite"; org: DevOrganization }
  | { type: "status"; org: DevOrganization };

function OrgActions({
  org,
  busy,
  onAction,
}: {
  org: DevOrganization;
  busy: string | null;
  onAction: (action: OrgAction) => void;
}) {
  const noOwner = !org.owner_id;
  const working = busy?.startsWith(`${org.id}:`);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.07] text-white/35 transition-colors hover:bg-white/[0.05] hover:text-white/75"
          aria-label={`Actions for ${org.name}`}
        >
          {working ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <MoreHorizontal className="h-4 w-4" />
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-[11px] text-muted-foreground">
          {org.name}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={noOwner}
          onSelect={() => onAction({ type: "password", org })}
          className="gap-2 text-xs"
        >
          <KeyRound className="h-3.5 w-3.5" /> Reset owner password
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={noOwner}
          onSelect={() => onAction({ type: "word", org })}
          className="gap-2 text-xs"
        >
          <Lock className="h-3.5 w-3.5" /> Reset security word
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={noOwner}
          onSelect={() => onAction({ type: "unlock", org })}
          className="gap-2 text-xs"
        >
          <Unlock className="h-3.5 w-3.5" /> Unlock account
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => onAction({ type: "invite", org })}
          className="gap-2 text-xs"
        >
          <Copy className="h-3.5 w-3.5" /> Copy branded invite link
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => onAction({ type: "status", org })}
          className={cn("gap-2 text-xs", org.status === "active" ? "text-rose-400" : "text-emerald-400")}
        >
          {org.status === "active" ? (
            <>
              <PauseCircle className="h-3.5 w-3.5" /> Suspend organization
            </>
          ) : (
            <>
              <PlayCircle className="h-3.5 w-3.5" /> Reactivate organization
            </>
          )}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* -------------------------------------------------------------------------- */
/* Panel                                                                      */
/* -------------------------------------------------------------------------- */

export function OrganizationsPanel({ onAuthFailure }: { onAuthFailure: () => void }) {
  const [organizations, setOrganizations] = useState<DevOrganization[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [confirm, setConfirm] = useState<DevOrganization | null>(null);
  const [revealed, setRevealed] = useState<{ username: string; password: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const list = await devListOrganizations();
        setOrganizations(list);
        setLoadError(null);
      } catch (err) {
        const code = errorCode(err);
        if (/unauthorized|invalid_secret|too_many_attempts/.test(code)) {
          onAuthFailure();
          return;
        }
        setLoadError(
          code.includes("load_failed")
            ? "Organization directory is not available yet — run the organizations migration."
            : "Could not load organizations.",
        );
      } finally {
        setLoading(false);
      }
    },
    [onAuthFailure],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Desktop quick actions: "/" focuses search, Escape clears it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === "Escape") {
        if (document.activeElement === searchRef.current) searchRef.current?.blur();
        setQuery("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return organizations;
    return organizations.filter((o) =>
      [o.name, o.slug, o.owner_username].filter(Boolean).join(" ").toLowerCase().includes(q),
    );
  }, [organizations, query]);

  const totals = useMemo(
    () =>
      organizations.reduce(
        (acc, o) => ({
          tenants: acc.tenants + 1,
          carriers: acc.carriers + Number(o.companies_count),
          trucks: acc.trucks + Number(o.trucks_count) + Number(o.trailers_count),
          staff: acc.staff + Number(o.staff_count),
        }),
        { tenants: 0, carriers: 0, trucks: 0, staff: 0 },
      ),
    [organizations],
  );

  const handleAction = async (action: OrgAction) => {
    const org = action.org;
    const ownerId = org.owner_id;

    if (action.type === "invite") {
      await copyText(
        `${window.location.origin}/auth?org=${org.slug}`,
        `Invite link copied — ${org.slug}`,
      );
      return;
    }

    if (action.type === "status") {
      setConfirm(org);
      return;
    }

    if (!ownerId) return;
    setBusy(`${org.id}:${action.type}`);
    try {
      if (action.type === "password") {
        const res = await devResetPassword(ownerId);
        setRevealed({ username: org.owner_username ?? "owner", password: res.temp_password });
        toast.success("Password reset", {
          description: "All owner sessions were revoked. A change is forced at next sign-in.",
        });
      } else if (action.type === "word") {
        await devResetSecurityWord(ownerId);
        toast.success("Security word cleared", {
          description: "The owner creates a new security word at next sign-in.",
        });
      } else if (action.type === "unlock") {
        await devUnlockAccount(ownerId);
        toast.success("Account unlocked", {
          description: `${org.owner_username ?? "Owner"} can sign in immediately.`,
        });
      }
      void load(true);
    } catch (err) {
      const code = errorCode(err);
      if (/unauthorized|invalid_secret/.test(code)) onAuthFailure();
      else toast.error("That action could not be completed.");
    } finally {
      setBusy(null);
    }
  };

  const applyStatus = async () => {
    if (!confirm) return;
    const next = confirm.status === "active" ? "suspended" : "active";
    setBusy(`${confirm.id}:status`);
    try {
      await devSetOrganizationStatus(confirm.id, next);
      toast.success(
        next === "suspended" ? "Organization suspended" : "Organization reactivated",
        {
          description:
            next === "suspended"
              ? "Owner sessions revoked. Data is retained; sign-in and invite links are refused."
              : "Owners can sign in again with their existing credentials.",
        },
      );
      setConfirm(null);
      void load(true);
    } catch (err) {
      const code = errorCode(err);
      if (/unauthorized|invalid_secret/.test(code)) onAuthFailure();
      else toast.error("Could not update the organization status.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-white/85">
            <Building2 className="h-4 w-4 text-violet-400" /> Organizations
            <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[11px] font-medium text-white/40">
              tenants
            </span>
          </h2>
          <p className="mt-0.5 text-xs text-white/30">
            Top-level accounts. Each one owns its own carriers, trucks, cases and staff.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/25" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search organizations…  ( / )"
              className="h-10 w-full rounded-lg border border-white/[0.08] bg-white/[0.02] pl-9 pr-8 text-xs text-white/75 placeholder:text-white/20 outline-none focus:border-white/20"
              aria-label="Search organizations"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-white/30 hover:text-white/70"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            onClick={() => void load()}
            disabled={loading}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-white/45 transition-colors hover:bg-white/[0.06] hover:text-white/80 disabled:opacity-40"
            aria-label="Refresh organizations"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sprout className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <MetricTile label="Tenants" value={totals.tenants} icon={Building2} tone="text-violet-400" />
        <MetricTile
          label="Carrier companies"
          value={totals.carriers}
          icon={Users}
          tone="text-blue-400"
        />
        <MetricTile label="Vehicles" value={totals.trucks} icon={Truck} tone="text-amber-400" />
        <MetricTile label="Staff" value={totals.staff} icon={UserRound} tone="text-emerald-400" />
      </div>

      <OrganizationProvisionForm onCreated={() => void load(true)} />

      {loadError && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2.5">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <p className="text-[11px] text-amber-200/80">{loadError}</p>
        </div>
      )}

      {loading && organizations.length === 0 ? (
        <div className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-8 text-xs text-white/40">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading organizations…
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-8 text-center text-xs text-white/35">
          {organizations.length === 0
            ? "No organizations yet. Provision the first tenant above."
            : "No organizations match that search."}
        </div>
      ) : (
        <>
          <OrganizationsTable organizations={visible} busy={busy} onAction={handleAction} />
          <OrganizationCards organizations={visible} busy={busy} onAction={handleAction} />
        </>
      )}

      {/* Suspend / reactivate audit confirmation */}
      <AnimatePresence>
        {confirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
            onClick={() => setConfirm(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.98 }}
              transition={SPRING}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-xl border border-white/[0.08] bg-[#111113] p-5 shadow-2xl"
              role="dialog"
              aria-modal="true"
            >
              <h3 className="text-sm font-semibold text-white/85">
                {confirm.status === "active" ? "Suspend organization?" : "Reactivate organization?"}
              </h3>
              <p className="mt-1.5 text-xs text-white/40">
                {confirm.status === "active"
                  ? `${confirm.name} keeps all data, but every owner session is revoked and sign-in / invite links are refused until reactivated.`
                  : `${confirm.name} owners can sign in again with their existing credentials.`}
              </p>
              <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  onClick={() => setConfirm(null)}
                  className="h-11 rounded-lg border border-white/[0.08] bg-white/[0.03] px-4 text-xs text-white/60 transition-colors hover:bg-white/[0.06] sm:h-10"
                >
                  Cancel
                </button>
                <button
                  onClick={() => void applyStatus()}
                  disabled={busy?.endsWith(":status")}
                  className={cn(
                    "flex h-11 items-center justify-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors active:scale-[0.99] sm:h-10",
                    confirm.status === "active"
                      ? "bg-rose-500/90 text-white hover:bg-rose-500"
                      : "bg-emerald-500/90 text-emerald-950 hover:bg-emerald-400",
                  )}
                >
                  {busy?.endsWith(":status") && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {confirm.status === "active" ? "Suspend tenant" : "Reactivate tenant"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Temporary password reveal */}
      <AnimatePresence>
        {revealed && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
            onClick={() => setRevealed(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.98 }}
              transition={SPRING}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-xl border border-white/[0.08] bg-[#111113] p-5 shadow-2xl"
              role="dialog"
              aria-modal="true"
            >
              <h3 className="text-sm font-semibold text-white/85">New temporary password</h3>
              <p className="mt-1 text-[11px] text-white/35">
                Share it with {revealed.username}. A password change is forced at next sign-in.
              </p>
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2.5">
                <code className="min-w-0 flex-1 truncate font-mono text-sm text-emerald-300/90">
                  {revealed.password}
                </code>
                <button
                  onClick={() => copyText(revealed.password, "Password copied")}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/[0.08] text-white/40 hover:text-white/80"
                  aria-label="Copy password"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
              <button
                onClick={() => setRevealed(null)}
                className="mt-4 h-11 w-full rounded-lg bg-white/[0.06] text-xs font-medium text-white/75 transition-colors hover:bg-white/10 sm:h-10"
              >
                Done
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
