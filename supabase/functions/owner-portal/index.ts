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
        return json({ error: "invalid_credentials" }, 400);
      }
      const { data, error } = await admin.rpc("owner_login", {
        p_username: username,
        p_password: password,
      });
      if (error || !data?.[0]?.token) {
        console.error("owner login failed", error?.message);
        return json({ error: "invalid_credentials" }, 401);
      }
      return json({ session: data[0] });
    }

    // ---- everything below requires a valid owner session ----
    const ownerId = await verify(body.token);
    if (!ownerId && action !== "logout") return json({ error: "unauthorized" }, 401);

    switch (action) {
      case "logout": {
        if (isStr(body.token, 200)) {
          await admin.rpc("owner_logout", { p_token: body.token });
        }
        return json({ ok: true });
      }

      case "verify":
        return json({ ok: true, owner_id: ownerId });

      case "change_password": {
        if (!isStr(body.new_password, 200) || (body.new_password as string).length < 8) {
          return json({ error: "password_too_short" }, 400);
        }
        const { error } = await admin.rpc("owner_change_password", {
          p_token: body.token,
          p_new_password: body.new_password,
        });
        if (error) return json({ error: "change_failed" }, 400);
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
