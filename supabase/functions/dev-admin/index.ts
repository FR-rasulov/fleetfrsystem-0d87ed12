// Dev-team command center backend.
//
// Separate from the owner portal: access requires a shared secret held only in
// the edge function environment (`DEV_ADMIN_SECRET`). The browser never ships
// the secret; the operator types it once per tab and it is kept in
// sessionStorage. All privileged work runs with the service role and the
// dev-only RPCs, which are granted to service_role alone.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.58.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-dev-admin-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const isStr = (v: unknown, max = 5000) =>
  typeof v === "string" && v.length > 0 && v.length <= max;

const optionalStr = (v: unknown, max = 500) =>
  v == null ? "" : typeof v === "string" ? v.slice(0, max) : "";

/** Constant-time string comparison (same length only). */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function configuredSecret(): string {
  return Deno.env.get("DEV_ADMIN_SECRET") ?? "";
}

// Basic in-memory brute-force guard (per isolate). Ten failures per IP in a
// 15-minute window lock the endpoint until it expires.
const failures = new Map<string, { count: number; first: number }>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;

function clientIp(req: Request): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("cf-connecting-ip") ||
    "unknown"
  );
}

function lockedOut(ip: string): boolean {
  const entry = failures.get(ip);
  if (!entry) return false;
  if (Date.now() - entry.first > WINDOW_MS) {
    failures.delete(ip);
    return false;
  }
  return entry.count >= MAX_FAILURES;
}

function recordFailure(ip: string) {
  const entry = failures.get(ip);
  if (!entry || Date.now() - entry.first > WINDOW_MS) {
    failures.set(ip, { count: 1, first: Date.now() });
  } else {
    entry.count += 1;
  }
}

const PASSWORD_ALPHABET =
  "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const PASSWORD_SYMBOLS = "!@#$%^&*?";

/** Cryptographically strong temporary password (at least 14 characters). */
function generateTempPassword(length = 16): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += PASSWORD_ALPHABET[bytes[i] % PASSWORD_ALPHABET.length];
  }
  const symbol = PASSWORD_SYMBOLS[bytes[0] % PASSWORD_SYMBOLS.length];
  return `${out.slice(0, 4)}${symbol}${out.slice(4)}`;
}

function normalizeUsername(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

const USERNAME_RE = /^[a-z0-9._-]{3,64}$/;
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** URL-safe organization slug (lowercase, single dashes, no edges). */
function normalizeSlug(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const secret = configuredSecret();
  if (!secret) {
    console.error("DEV_ADMIN_SECRET is not configured");
    return json({ error: "dev_admin_not_configured" }, 503);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const action = body.action;
  if (!isStr(action, 64)) return json({ error: "invalid_action" }, 400);

  const supplied =
    req.headers.get("x-dev-admin-key") ??
    (typeof body.secret === "string" ? body.secret : "");
  const ip = clientIp(req);

  if (action === "login") {
    if (lockedOut(ip)) return json({ error: "too_many_attempts" }, 429);
    if (typeof supplied !== "string" || !timingSafeEqual(supplied, secret)) {
      recordFailure(ip);
      return json({ error: "invalid_secret" }, 401);
    }
    failures.delete(ip);
    return json({ ok: true });
  }

  if (lockedOut(ip)) return json({ error: "too_many_attempts" }, 429);

  if (!timingSafeEqual(supplied, secret)) {
    recordFailure(ip);
    return json({ error: "unauthorized" }, 401);
  }

  try {
    switch (action) {
      /* ----------------------------- organizations ----------------------------- */

      case "organizations": {
        const { data, error } = await admin.rpc("admin_organization_directory");
        if (error) {
          console.error("admin_organization_directory failed", error.message);
          return json({ error: "load_failed" }, 500);
        }
        return json({ organizations: data ?? [] });
      }

      case "check_org_slug": {
        const slug = normalizeSlug(body.slug);
        if (!slug || !SLUG_RE.test(slug)) return json({ error: "invalid_slug" }, 400);
        const { data, error } = await admin
          .from("organizations")
          .select("id")
          .eq("slug", slug)
          .maybeSingle();
        if (error) {
          console.error("check_org_slug failed", error.message);
          return json({ error: "check_failed" }, 500);
        }
        return json({ slug, available: !data });
      }

      // Provisioning a TENANT. This never creates an operational carrier
      // company: a new organization starts with an empty /companies. The outer
      // envelope is `organizations` -> `companies` -> `vehicles` -> `cases`.
      case "create_organization": {
        const name = optionalStr(body.name, 120).trim();
        const slug = normalizeSlug(body.slug);
        const username = normalizeUsername(body.username);
        const securityWord = optionalStr(body.security_word, 200).trim();

        if (!name) return json({ error: "invalid_name" }, 400);
        if (!slug || !SLUG_RE.test(slug)) return json({ error: "invalid_slug" }, 400);
        if (!USERNAME_RE.test(username)) return json({ error: "invalid_username" }, 400);
        if (securityWord.length < 4) return json({ error: "security_word_too_short" }, 400);

        const providedPassword =
          typeof body.temp_password === "string" ? body.temp_password : "";
        if (providedPassword && providedPassword.length < 12) {
          return json({ error: "password_too_short" }, 400);
        }
        const tempPassword = providedPassword || generateTempPassword(18);

        const { data, error } = await admin.rpc("admin_provision_organization", {
          p_name: name,
          p_slug: slug,
          p_username: username,
          p_temp_password: tempPassword,
          p_security_word: securityWord,
        });

        if (error) {
          const message = error.message ?? "";
          if (message.includes("slug_taken")) return json({ error: "slug_taken" }, 409);
          if (message.includes("username_taken")) return json({ error: "username_taken" }, 409);
          if (message.includes("password_too_short")) {
            return json({ error: "password_too_short" }, 400);
          }
          if (message.includes("security_word_too_short")) {
            return json({ error: "security_word_too_short" }, 400);
          }
          if (message.includes("invalid_slug")) return json({ error: "invalid_slug" }, 400);
          if (message.includes("invalid_username")) {
            return json({ error: "invalid_username" }, 400);
          }
          console.error("admin_provision_organization failed", message);
          return json({ error: "create_failed" }, 500);
        }

        const row = Array.isArray(data) ? data[0] : data;
        if (!row?.organization_id) return json({ error: "create_failed" }, 500);

        return json({
          ok: true,
          organization: {
            id: row.organization_id,
            slug: row.organization_slug,
            name,
            status: "active",
          },
          owner: { id: row.owner_id, username },
          temp_password: tempPassword,
          security_word_set: true,
          invite_path: `/auth?org=${row.organization_slug}`,
        });
      }

      case "set_organization_status": {
        const organizationId = body.organization_id;
        const status = body.status;
        if (!isStr(organizationId, 64)) {
          return json({ error: "invalid_organization" }, 400);
        }
        if (status !== "active" && status !== "suspended") {
          return json({ error: "invalid_status" }, 400);
        }
        const { data, error } = await admin.rpc("admin_set_organization_status", {
          p_organization_id: organizationId,
          p_status: status,
        });
        if (error) {
          const message = error.message ?? "";
          if (message.includes("organization_not_found")) {
            return json({ error: "organization_not_found" }, 404);
          }
          console.error("admin_set_organization_status failed", message);
          return json({ error: "update_failed" }, 500);
        }
        const row = Array.isArray(data) ? data[0] : data;
        return json({ ok: true, organization: row ?? null });
      }

      case "companies": {
        const { data, error } = await admin.rpc("admin_company_directory");
        if (error) {
          console.error("admin_company_directory failed", error.message);
          return json({ error: "load_failed" }, 500);
        }
        return json({ companies: data ?? [] });
      }

      case "owner_accounts": {
        const { data, error } = await admin.rpc("admin_owner_accounts");
        if (error) {
          console.error("admin_owner_accounts failed", error.message);
          return json({ error: "load_failed" }, 500);
        }
        return json({ owners: data ?? [] });
      }

      case "update_company": {
        const companyId = body.company_id;
        if (!isStr(companyId, 64)) return json({ error: "invalid_company" }, 400);
        const name = optionalStr(body.name, 120).trim();
        if (!name) return json({ error: "invalid_name" }, 400);

        const { data, error } = await admin.rpc("admin_update_company", {
          p_company_id: companyId,
          p_name: name,
          p_dot: optionalStr(body.dot, 40).trim(),
          p_mc: optionalStr(body.mc, 40).trim(),
          p_state: optionalStr(body.state, 40).trim(),
          p_address: optionalStr(body.address, 300).trim(),
        });

        if (error) {
          const message = error.message ?? "";
          if (message.includes("company_not_found")) {
            return json({ error: "company_not_found" }, 404);
          }
          if (message.includes("invalid_name")) {
            return json({ error: "invalid_name" }, 400);
          }
          console.error("admin_update_company failed", message);
          return json({ error: "update_failed" }, 500);
        }

        const row = Array.isArray(data) ? data[0] : data;
        return json({ ok: true, company: row ?? null });
      }

      case "check_username": {
        const username = normalizeUsername(body.username);
        if (!username || username.length > 64) {
          return json({ error: "invalid_username" }, 400);
        }
        const { data, error } = await admin
          .from("owner_accounts")
          .select("id")
          .eq("username", username)
          .maybeSingle();
        if (error) {
          console.error("check_username failed", error.message);
          return json({ error: "check_failed" }, 500);
        }
        return json({ username, available: !data });
      }

      case "create_company": {
        const name = optionalStr(body.name, 120).trim();
        const dot = optionalStr(body.dot, 40).trim();
        const mc = optionalStr(body.mc, 40).trim();
        const state = optionalStr(body.state, 40).trim();
        const address = optionalStr(body.address, 300).trim();
        const username = normalizeUsername(body.username);
        const securityWordSetup = body.security_word_setup !== false;

        if (!name) return json({ error: "invalid_name" }, 400);
        if (!/^[a-z0-9._-]{3,64}$/.test(username)) {
          return json({ error: "invalid_username" }, 400);
        }

        const providedPassword =
          typeof body.temp_password === "string" ? body.temp_password : "";
        if (providedPassword && providedPassword.length < 8) {
          return json({ error: "password_too_short" }, 400);
        }
        const tempPassword = providedPassword || generateTempPassword();

        const { data, error } = await admin.rpc("admin_provision_company", {
          p_name: name,
          p_dot: dot,
          p_mc: mc,
          p_state: state,
          p_address: address,
          p_username: username,
          p_temp_password: tempPassword,
          p_security_word_required: securityWordSetup,
        });

        if (error) {
          const message = error.message ?? "";
          if (message.includes("username_taken")) {
            return json({ error: "username_taken" }, 409);
          }
          if (message.includes("password_too_short")) {
            return json({ error: "password_too_short" }, 400);
          }
          if (message.includes("invalid_username")) {
            return json({ error: "invalid_username" }, 400);
          }
          console.error("admin_provision_company failed", message);
          return json({ error: "create_failed" }, 500);
        }

        const row = Array.isArray(data) ? data[0] : data;
        if (!row?.company_id) return json({ error: "create_failed" }, 500);

        // When `securityWordSetup` is true the hash stays NULL and the owner is
        // prompted to create a word at first sign-in. When false the account is
        // flagged as password-only and skips that step.
        return json({
          ok: true,
          company: {
            id: row.company_id,
            slug: row.company_slug,
            name,
            dot: dot || null,
            mc: mc || null,
            state,
            address: address || null,
          },
          owner: { id: row.owner_id, username },
          temp_password: tempPassword,
          security_word_setup: securityWordSetup,
          invite_path: `/auth?company=${row.company_slug}`,
        });
      }

      case "reset_password": {
        const ownerId = body.owner_id;
        if (!isStr(ownerId, 64)) return json({ error: "invalid_owner" }, 400);

        const tempPassword = generateTempPassword();
        const { error } = await admin.rpc("admin_set_owner_password", {
          p_owner_id: ownerId,
          p_new_password: tempPassword,
          p_force_change: true,
        });
        if (error) {
          console.error("admin_set_owner_password failed", error.message);
          return json({ error: "reset_failed" }, 500);
        }
        return json({
          ok: true,
          temp_password: tempPassword,
          must_change_password: true,
        });
      }

      case "reset_security_word": {
        const ownerId = body.owner_id;
        if (!isStr(ownerId, 64)) return json({ error: "invalid_owner" }, 400);
        const { error } = await admin.rpc("admin_reset_security_word", {
          p_owner_id: ownerId,
        });
        if (error) {
          console.error("admin_reset_security_word failed", error.message);
          return json({ error: "reset_failed" }, 500);
        }
        return json({ ok: true });
      }

      case "unlock_account": {
        const ownerId = body.owner_id;
        if (!isStr(ownerId, 64)) return json({ error: "invalid_owner" }, 400);
        const { error } = await admin.rpc("admin_unlock_owner", { p_owner_id: ownerId });
        if (error) {
          console.error("admin_unlock_owner failed", error.message);
          return json({ error: "unlock_failed" }, 500);
        }
        return json({ ok: true });
      }

      default:
        return json({ error: "unknown_action" }, 400);
    }
  } catch (e) {
    console.error("dev-admin error", e);
    return json({ error: "internal_error" }, 500);
  }
});
