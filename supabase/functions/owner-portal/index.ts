// Owner Portal backend.
// All owner-privileged reads/writes happen here with the service role, guarded by
// an owner session token. No owner RPC is callable directly from the browser.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.58.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

// Single-row company branding identity.
const BRANDING_ID = "00000000-0000-0000-0000-000000000001";
const DEFAULT_BRAND_NAME = "FleetOps";

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

// The branding bucket is private, so the logo is exposed through a
// long-lived signed URL that is refreshed on every `get_branding` read.
const LOGO_SIGN_TTL = 60 * 60 * 24 * 7; // 7 days

async function signedBrandingUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await admin.storage
    .from("branding")
    .createSignedUrl(path, LOGO_SIGN_TTL);
  if (error) {
    console.error("branding sign failed", error.message);
    return null;
  }
  return data?.signedUrl ?? null;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const isStr = (v: unknown, max = 5000) =>
  typeof v === "string" && v.length > 0 && v.length <= max;

const isUuidArray = (v: unknown) =>
  Array.isArray(v) &&
  v.length <= 1000 &&
  v.every((x) => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x));

async function verify(token: unknown): Promise<string | null> {
  if (!isStr(token, 200)) return null;
  const { data, error } = await admin.rpc("owner_verify_session", { p_token: token });
  if (error || !data) return null;
  return data as string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const action = body.action;
  if (!isStr(action, 64)) return json({ error: "invalid_action" }, 400);

  try {
    // ---- unauthenticated action ----
    if (action === "login") {
      const { username, password } = body;
      if (!isStr(username, 200) || !isStr(password, 200)) {
        return json({ error: "invalid_credentials" });
      }
      const { data, error } = await admin.rpc("owner_login", {
        // Usernames are case-insensitive and ignore stray spaces ("Owner " == "owner")
        p_username: username.trim().toLowerCase(),
        p_password: password,
      });
      if (error?.message?.includes("too_many_attempts")) {
        return json({ error: "too_many_attempts" });
      }
      if (error || !data?.[0]?.token) {
        // Expected user error: reply 200 with an error code so clients don't treat it as a crash
        return json({ error: "invalid_credentials" });
      }
      const { data: step } = await admin.rpc("owner_security_word_status", { p_token: data[0].token });
      return json({ session: data[0], security_step: step ?? "verify" });
    }

    // ---- second step: personal security word (pending session only) ----
    if (action === "security_word") {
      if (!isStr(body.token, 200) || !isStr(body.word, 200)) {
        return json({ error: "invalid_word" });
      }
      const { data, error } = await admin.rpc("owner_complete_security_word", {
        p_token: body.token,
        p_word: body.word,
      });
      if (error) {
        const m = error.message ?? "";
        if (m.includes("word_too_short")) return json({ error: "word_too_short" });
        return json({ error: "session_expired" });
      }
      if (data !== true) return json({ error: "wrong_word" });
      return json({ ok: true });
    }

    // ---- public action: branding is read-only and shared with every user ----
    if (action === "get_branding") {
      const { data } = await admin
        .from("company_branding")
        .select("name, logo_storage_path")
        .eq("id", BRANDING_ID)
        .maybeSingle();
      return json({
        name: data?.name ?? DEFAULT_BRAND_NAME,
        logo_url: await signedBrandingUrl(data?.logo_storage_path ?? null),
      });
    }

    // ---- everything below requires a valid owner session ----
    const ownerId = await verify(body.token);
    if (!ownerId && action !== "logout") return json({ error: "unauthorized" }, 401);

    // An owner that still owes a password change may only verify, change the
    // password, or log out — no owner data or admin action is reachable first.
    const mustChange = await (async () => {
      const { data } = await admin.rpc("owner_must_change_password", { p_token: body.token });
      return data === true;
    })();
    const PRE_CHANGE_ACTIONS = new Set(["logout", "verify", "change_password"]);
    if (mustChange && !PRE_CHANGE_ACTIONS.has(action)) {
      return json({ error: "password_change_required" }, 403);
    }

    switch (action) {
      case "logout": {
        if (isStr(body.token, 200)) {
          await admin.rpc("owner_logout", { p_token: body.token });
        }
        return json({ ok: true });
      }

      case "verify":
        return json({ ok: true, owner_id: ownerId, must_change_password: mustChange });

      case "change_password": {
        if (!isStr(body.new_password, 200) || (body.new_password as string).length < 12) {
          return json({ error: "password_too_short" }, 400);
        }
        const { error } = await admin.rpc("owner_change_password", {
          p_token: body.token,
          p_new_password: body.new_password,
        });
        if (error) {
          return json(
            { error: error.message?.includes("password_reuse") ? "password_reuse" : "change_failed" },
            400,
          );
        }
        return json({ ok: true });
      }

      case "overview": {
        const [profiles, lastSeen, activity, cases, vehicles, companies, shops, payments, roles] =
          await Promise.all([
            admin.from("profiles").select("id, email, display_name, avatar_url, created_at")
              .order("created_at", { ascending: false }),
            admin.from("user_last_seen").select("user_id, last_seen_at, online_status"),
            admin.from("activity_events").select("*").order("created_at", { ascending: false }).limit(2000),
            admin.from("cases").select("id, category, open_date, done_date"),
            admin.from("vehicles").select("id"),
            admin.from("companies").select("id"),
            admin.from("shops").select("id, status"),
            admin.from("payments").select("amount, paid_amount, savings_amount, created_at"),
            admin.from("user_roles").select("user_id, role"),
          ]);
        return json({
          profiles: profiles.data ?? [],
          lastSeen: lastSeen.data ?? [],
          activity: activity.data ?? [],
          cases: cases.data ?? [],
          vehicles: vehicles.data ?? [],
          companies: companies.data ?? [],
          shops: shops.data ?? [],
          payments: payments.data ?? [],
          roles: roles.data ?? [],
        });
      }

      case "audit_export": {
        // Full audit trail for a date range (owner only), capped for safety
        const from = isStr(body.from, 40) ? new Date(body.from as string) : null;
        const to = isStr(body.to, 40) ? new Date(body.to as string) : null;
        if ((from && isNaN(from.getTime())) || (to && isNaN(to.getTime()))) {
          return json({ error: "invalid_range" }, 400);
        }
        let q = admin.from("activity_events")
          .select("id, created_at, actor_id, actor_snapshot, action, entity_type, entity_id, metadata")
          .order("created_at", { ascending: false })
          .limit(10000);
        if (from) q = q.gte("created_at", from.toISOString());
        if (to) q = q.lte("created_at", to.toISOString());
        if (isStr(body.user_id, 64)) q = q.eq("actor_id", body.user_id as string);
        const { data, error } = await q;
        if (error) return json({ error: "export_failed" }, 500);
        return json({ events: data ?? [] });
      }

      case "user_detail": {
        const userId = body.user_id;
        if (!isStr(userId, 64)) return json({ error: "invalid_user" }, 400);
        const [activity, recipients] = await Promise.all([
          admin.from("activity_events").select("*").eq("actor_id", userId)
            .order("created_at", { ascending: false }).limit(50),
          admin.from("owner_announcement_recipients")
            .select("*, owner_announcements(title, message, created_at)")
            .eq("recipient_user_id", userId)
            .order("created_at", { ascending: false }).limit(50),
        ]);
        return json({ activity: activity.data ?? [], announcements: recipients.data ?? [] });
      }

      case "announcements": {
        const [profiles, announcements] = await Promise.all([
          admin.from("profiles").select("id, email, display_name").order("display_name"),
          admin.from("owner_announcements").select("*")
            .order("created_at", { ascending: false }).limit(50),
        ]);
        return json({ profiles: profiles.data ?? [], announcements: announcements.data ?? [] });
      }

      case "create_announcement": {
        const { title, message, send_to_all, recipient_ids, excluded_ids } = body;
        if (!isStr(title, 200) || !isStr(message, 5000)) {
          return json({ error: "invalid_input" }, 400);
        }
        if (!isUuidArray(recipient_ids ?? []) || !isUuidArray(excluded_ids ?? [])) {
          return json({ error: "invalid_recipients" }, 400);
        }
        const { data, error } = await admin.rpc("owner_create_announcement", {
          p_token: body.token,
          p_title: (title as string).trim(),
          p_message: (message as string).trim(),
          p_send_to_all: !!send_to_all,
          p_recipient_ids: (recipient_ids as string[]) ?? [],
          p_excluded_ids: (excluded_ids as string[]) ?? [],
        });
        if (error) {
          console.error("create_announcement failed", error.message);
          return json({ error: "send_failed" }, 400);
        }
        return json({ id: data });
      }

      case "update_branding": {
        const name = typeof body.name === "string" ? body.name.trim() : "";
        if (!isStr(name, 100)) return json({ error: "invalid_name" }, 400);
        const dataUrl = body.logo_data_url;

        let newLogoPath: string | null = null;
        if (typeof dataUrl === "string" && dataUrl.length > 0) {
          const m = /^data:(image\/(?:png|jpeg|webp|gif|svg\+xml));base64,(.+)$/s.exec(dataUrl);
          if (!m) return json({ error: "invalid_logo" }, 400);
          const mime = m[1];
          const b64 = m[2];
          // Cap payload ~4.5 MB base64 (~3.3 MB binary) — logos are small.
          if (b64.length > 4_500_000) return json({ error: "logo_too_large" }, 400);
          const ext = mime === "image/svg+xml" ? "svg" : mime.split("/")[1];
          const path = `logo-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
          const { error: upErr } = await admin.storage
            .from("branding")
            .upload(path, base64ToBytes(b64), { contentType: mime, upsert: false });
          if (upErr) {
            console.error("branding logo upload failed", upErr.message);
            return json({ error: "logo_upload_failed" }, 400);
          }
          newLogoPath = path;
        }

        // Preserve the existing logo unless a new one was uploaded.
        const { data: existing } = await admin
          .from("company_branding")
          .select("name, logo_storage_path")
          .eq("id", BRANDING_ID)
          .maybeSingle();
        const oldPath: string | null = existing?.logo_storage_path ?? null;
        const finalPath = newLogoPath ?? oldPath;

        // Upsert (rather than update) so branding still works even if the
        // seeded row is ever missing on the target database.
        const { error } = await admin.from("company_branding").upsert(
          {
            id: BRANDING_ID,
            name,
            logo_url: null,
            logo_storage_path: finalPath,
            updated_by: ownerId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" },
        );
        if (error) {
          console.error("update_branding failed", error.message);
          if (newLogoPath) {
            await admin.storage.from("branding").remove([newLogoPath]).catch(() => {});
          }
          return json({ error: "update_failed" }, 400);
        }

        if (newLogoPath && oldPath && oldPath !== newLogoPath) {
          await admin.storage.from("branding").remove([oldPath]).catch(() => {});
        }

        return json({
          ok: true,
          branding: {
            name,
            logo_url: await signedBrandingUrl(finalPath),
          },
        });
      }

      case "reset_branding": {
        const { data: existing } = await admin
          .from("company_branding")
          .select("logo_storage_path")
          .eq("id", BRANDING_ID)
          .maybeSingle();
        const oldPath: string | null = existing?.logo_storage_path ?? null;

        const { error } = await admin.from("company_branding").upsert(
          {
            id: BRANDING_ID,
            name: DEFAULT_BRAND_NAME,
            logo_url: null,
            logo_storage_path: null,
            updated_by: ownerId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" },
        );
        if (error) {
          console.error("reset_branding failed", error.message);
          return json({ error: "reset_failed" }, 400);
        }
        if (oldPath) {
          await admin.storage.from("branding").remove([oldPath]).catch(() => {});
        }
        return json({
          ok: true,
          branding: { name: DEFAULT_BRAND_NAME, logo_url: null },
        });
      }

      case "access_requests": {
        const { data, error } = await admin
          .from("access_requests")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(500);
        if (error) return json({ error: "load_failed" }, 400);
        return json({ requests: data ?? [] });
      }

      case "decide_access_request": {
        const { user_id, decision } = body;
        if (!isStr(user_id, 64)) return json({ error: "invalid_user" }, 400);
        if (decision !== "approve" && decision !== "deny") return json({ error: "invalid_decision" }, 400);
        await admin.from("user_roles").delete().eq("user_id", user_id);
        if (decision === "approve") {
          const { error } = await admin.from("user_roles").insert({ user_id, role: "worker" });
          if (error) return json({ error: "role_update_failed" }, 400);
        }
        const status = decision === "approve" ? "approved" : "denied";
        const { error } = await admin
          .from("access_requests")
          .update({ status, decided_at: new Date().toISOString() })
          .eq("user_id", user_id);
        if (error) return json({ error: "update_failed" }, 400);
        return json({ ok: true, status });
      }

      case "set_user_role": {
        const { user_id, role } = body;
        if (!isStr(user_id, 64)) return json({ error: "invalid_user" }, 400);
        if (role === null || role === "none") {
          await admin.from("user_roles").delete().eq("user_id", user_id);
          return json({ ok: true, role: null });
        }
        if (role !== "admin" && role !== "worker") return json({ error: "invalid_role" }, 400);
        await admin.from("user_roles").delete().eq("user_id", user_id);
        const { error } = await admin.from("user_roles").insert({ user_id, role });
        if (error) return json({ error: "role_update_failed" }, 400);
        return json({ ok: true, role });
      }

      default:
        return json({ error: "unknown_action" }, 400);
    }
  } catch (e) {
    console.error("owner-portal error", e);
    return json({ error: "internal_error" }, 500);
  }
});
