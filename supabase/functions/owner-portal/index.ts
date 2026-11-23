// Owner Portal backend.
// All owner-privileged reads/writes happen here with the service role, guarded by
// an owner session token. No owner RPC is callable directly from the browser.
//
// Multi-tenant rules:
//  - an ORGANIZATION is the tenant; an owner only ever sees its own tenant;
//  - carrier companies, trucks, cases, staff and branding all resolve through
//    the owner's organization (company scoping is kept as a legacy fallback);
//  - branding is resolved per organization, then per company, then the global
//    FleetOps identity;
//  - the browser never gets direct table access.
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

const DEFAULT_BRAND_NAME = "FleetOps";
const LOGO_SIGN_TTL = 60 * 60 * 24 * 7; // 7 days

interface CompanyIdentity {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
}

interface OrganizationIdentity {
  id: string;
  name: string;
  slug: string;
  status: string;
}

interface BrandingPayload {
  name: string;
  logo_url: string | null;
  company: CompanyIdentity | null;
  organization: OrganizationIdentity | null;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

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

const EMPTY = Promise.resolve({ data: [] as unknown[], error: null });

async function verify(token: unknown): Promise<string | null> {
  if (!isStr(token, 200)) return null;
  const { data, error } = await admin.rpc("owner_verify_session", { p_token: token });
  if (error || !data) return null;
  return data as string;
}

interface OwnerContext {
  ownerId: string;
  companyId: string | null;
  company: CompanyIdentity | null;
  organizationId: string | null;
  organization: OrganizationIdentity | null;
}

async function ownerContext(ownerId: string): Promise<OwnerContext> {
  const { data: account } = await admin
    .from("owner_accounts")
    .select("company_id, organization_id")
    .eq("id", ownerId)
    .maybeSingle();

  const companyId: string | null = account?.company_id ?? null;
  const organizationId: string | null = account?.organization_id ?? null;
  const company = companyId ? await companyById(companyId) : null;
  const organization = organizationId ? await organizationById(organizationId) : null;
  return { ownerId, companyId, company, organizationId, organization };
}

async function companyById(companyId: string): Promise<CompanyIdentity | null> {
  const { data } = await admin
    .from("companies")
    .select("id, name, slug, logo_url")
    .eq("id", companyId)
    .maybeSingle();
  return (data as CompanyIdentity | null) ?? null;
}

async function companyBySlug(slug: string): Promise<CompanyIdentity | null> {
  const { data } = await admin
    .from("companies")
    .select("id, name, slug, logo_url")
    .eq("slug", slug)
    .maybeSingle();
  return (data as CompanyIdentity | null) ?? null;
}

async function organizationById(organizationId: string): Promise<OrganizationIdentity | null> {
  const { data } = await admin
    .from("organizations")
    .select("id, name, slug, status")
    .eq("id", organizationId)
    .maybeSingle();
  return (data as OrganizationIdentity | null) ?? null;
}

async function organizationBySlug(slug: string): Promise<OrganizationIdentity | null> {
  const { data } = await admin
    .from("organizations")
    .select("id, name, slug, status")
    .eq("slug", slug)
    .maybeSingle();
  return (data as OrganizationIdentity | null) ?? null;
}

/** Branding for one tenant: organization row, then company row, then global. */
async function brandingFor(
  company: CompanyIdentity | null,
  organization: OrganizationIdentity | null = null,
): Promise<BrandingPayload> {
  let q = admin
    .from("company_branding")
    .select("name, logo_storage_path, logo_url");
  if (organization) q = q.eq("organization_id", organization.id);
  else q = company ? q.eq("company_id", company.id) : q.is("company_id", null);
  const { data } = await q.limit(1).maybeSingle();

  const signed = await signedBrandingUrl(data?.logo_storage_path ?? null);
  return {
    name: data?.name ?? organization?.name ?? company?.name ?? DEFAULT_BRAND_NAME,
    // A signed URL from the private bucket wins; otherwise a tenant may have a
    // public logo URL on its company record.
    logo_url: signed ?? data?.logo_url ?? company?.logo_url ?? null,
    company,
    organization,
  };
}

async function ownerCompanyId(ownerId: string): Promise<string | null> {
  const { data } = await admin
    .from("owner_accounts")
    .select("company_id")
    .eq("id", ownerId)
    .maybeSingle();
  return data?.company_id ?? null;
}

/** Company of the signed-in worker (Supabase auth JWT), if any. */
async function userCompanyId(req: Request): Promise<string | null> {
  const header = req.headers.get("Authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ")
    ? header.slice(7).trim()
    : null;
  if (!token) return null;

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return null;

  const { data: request } = await admin
    .from("access_requests")
    .select("company_id")
    .eq("user_id", data.user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return request?.company_id ?? null;
}

async function isCompanyMember(companyId: string | null, userId: string): Promise<boolean> {
  if (!companyId) return true;
  const { data } = await admin
    .from("access_requests")
    .select("user_id")
    .eq("company_id", companyId)
    .eq("user_id", userId)
    .maybeSingle();
  return !!data;
}

async function companyWorkerIds(companyId: string | null): Promise<string[]> {
  if (!companyId) return [];
  const { data } = await admin
    .from("access_requests")
    .select("user_id")
    .eq("company_id", companyId);
  return [...new Set((data ?? []).map((r: { user_id: string }) => r.user_id))];
}

/** Organization of the signed-in worker (Supabase auth JWT), if any. */
async function userOrganizationId(req: Request): Promise<string | null> {
  const header = req.headers.get("Authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ")
    ? header.slice(7).trim()
    : null;
  if (!token) return null;

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return null;

  const { data: profile } = await admin
    .from("profiles")
    .select("organization_id")
    .eq("id", data.user.id)
    .maybeSingle();
  if (profile?.organization_id) return profile.organization_id as string;

  const { data: request } = await admin
    .from("access_requests")
    .select("organization_id")
    .eq("user_id", data.user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (request?.organization_id as string | null) ?? null;
}

/** Every worker of a tenant (approved or still pending). */
async function organizationWorkerIds(organizationId: string | null): Promise<string[]> {
  if (!organizationId) return [];
  const { data } = await admin
    .from("access_requests")
    .select("user_id")
    .eq("organization_id", organizationId);
  return [...new Set((data ?? []).map((r: { user_id: string }) => r.user_id))];
}

/** Tenant metrics for `verify` so the owner shell opens without a second call. */
async function organizationMetrics(organizationId: string | null) {
  if (!organizationId) return null;
  const [companies, vehicles, cases, staff] = await Promise.all([
    admin.from("companies").select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId).is("deleted_at", null),
    admin.from("vehicles").select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId).is("deleted_at", null),
    admin.from("cases").select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId).is("deleted_at", null).is("done_date", null),
    admin.from("access_requests").select("user_id", { count: "exact", head: true })
      .eq("organization_id", organizationId).eq("status", "approved"),
  ]);
  return {
    companies: companies.count ?? 0,
    vehicles: vehicles.count ?? 0,
    active_cases: cases.count ?? 0,
    staff: staff.count ?? 0,
  };
}

/** Tenant-aware membership check (organization first, company fallback). */
async function isTenantMember(ctx: OwnerContext | null, userId: string): Promise<boolean> {
  if (!ctx) return false;
  if (ctx.organizationId) {
    const { data } = await admin
      .from("access_requests")
      .select("user_id")
      .eq("organization_id", ctx.organizationId)
      .eq("user_id", userId)
      .maybeSingle();
    return !!data;
  }
  return isCompanyMember(ctx.companyId, userId);
}

/** Find the branding row id for a tenant (null target = global row). */
async function brandingRowId(companyId: string | null): Promise<string | null> {
  let q = admin.from("company_branding").select("id");
  q = companyId ? q.eq("company_id", companyId) : q.is("company_id", null);
  const { data } = await q.maybeSingle();
  return data?.id ?? null;
}

async function brandingRowFor(
  organizationId: string | null,
  companyId: string | null,
) {
  let q = admin.from("company_branding").select("id, name, logo_storage_path");
  if (organizationId) q = q.eq("organization_id", organizationId);
  else q = companyId ? q.eq("company_id", companyId) : q.is("company_id", null);
  const { data } = await q.limit(1).maybeSingle();
  return data ?? null;
}

async function brandingRow(companyId: string | null) {
  let q = admin
    .from("company_branding")
    .select("id, name, logo_storage_path");
  q = companyId ? q.eq("company_id", companyId) : q.is("company_id", null);
  const { data } = await q.limit(1).maybeSingle();
  return data ?? null;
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

  const rawAction = body.action;
  if (!isStr(rawAction, 64)) return json({ error: "invalid_action" }, 400);
  const action = rawAction as string;

  try {
    // ---- unauthenticated: owner password step ----
    if (action === "login") {
      const { username, password } = body;
      if (!isStr(username, 200) || !isStr(password, 200)) {
        return json({ error: "invalid_credentials" });
      }
      const { data, error } = await admin.rpc("owner_login", {
        // Usernames are case-insensitive and ignore stray spaces ("Owner " == "owner")
        p_username: String(username).trim().toLowerCase(),
        p_password: password,
      });
      if (error?.message?.includes("too_many_attempts")) {
        return json({ error: "too_many_attempts" });
      }
      if (error || !data?.[0]?.token) {
        return json({ error: "invalid_credentials" });
      }
      const { data: step, error: stepError } = await admin.rpc(
        "owner_security_word_status",
        { p_token: data[0].token },
      );
      const owner = await ownerContext(data[0].owner_id as string);

      // A suspended tenant cannot sign in; the session it just created is
      // revoked so a pre-suspension token cannot be refreshed either.
      if (owner.organization && owner.organization.status !== "active") {
        await admin.rpc("owner_logout", { p_token: data[0].token });
        return json({ error: "organization_suspended" }, 403);
      }

      return json({
        session: data[0],
        // NULL means this owner account does not require a security word.
        // If the status check itself fails, fail closed and ask for the word.
        security_step: stepError ? "verify" : (step ?? null),
        company: owner.company,
        organization: owner.organization,
      });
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

    // ---- public: company identity behind /auth?company=<slug> ----
    if (action === "company_lookup") {
      const slug = typeof body.company === "string" ? body.company.trim().toLowerCase() : "";
      if (!slug) return json({ error: "invalid_company" }, 400);
      const company = await companyBySlug(slug);
      if (!company) return json({ found: false }, 404);
      const branding = await brandingFor(company);
      return json({
        found: true,
        company,
        branding: { name: branding.name, logo_url: branding.logo_url },
      });
    }

    // ---- public: organization identity behind /auth?org=<slug> ----
    if (action === "organization_lookup") {
      const slug = typeof body.org === "string" ? body.org.trim().toLowerCase() : "";
      if (!slug) return json({ error: "invalid_organization" }, 400);
      const organization = await organizationBySlug(slug);
      if (!organization) return json({ found: false }, 404);
      const branding = await brandingFor(null, organization);
      return json({
        found: true,
        organization,
        branding: { name: branding.name, logo_url: branding.logo_url },
      });
    }

    // ---- public: branding for the owner, worker, invite link, or default ----
    if (action === "get_branding") {
      const ownerId = await verify(body.token);
      if (ownerId) {
        const owner = await ownerContext(ownerId);
        return json(await brandingFor(owner.company, owner.organization));
      }

      // A signed-in worker is branded by their own tenant.
      const workerOrganizationId = await userOrganizationId(req);
      if (workerOrganizationId) {
        const organization = await organizationById(workerOrganizationId);
        return json(await brandingFor(null, organization));
      }

      const workerCompanyId = await userCompanyId(req);
      if (workerCompanyId) {
        const company = await companyById(workerCompanyId);
        return json(await brandingFor(company));
      }

      // Invite links: organization slug first, then the legacy company slug.
      if (typeof body.company === "string" && body.company.trim()) {
        const slug = body.company.trim().toLowerCase();
        const organization = await organizationBySlug(slug);
        if (organization) return json(await brandingFor(null, organization));
        const company = await companyBySlug(slug);
        if (company) return json(await brandingFor(company));
      }

      return json(await brandingFor(null));
    }

    // ---- everything below requires a valid owner session ----
    const ownerId = await verify(body.token);
    if (!ownerId && action !== "logout") return json({ error: "unauthorized" }, 401);

    // An owner that still owes a password change may only verify, change the
    // password, or log out — no owner data or admin action is reachable first.
    const mustChange = await (async () => {
      const { data } = await admin.rpc("owner_must_change_password", {
        p_token: body.token,
      });
      return data === true;
    })();
    const PRE_CHANGE_ACTIONS = new Set(["logout", "verify", "change_password"]);
    if (mustChange && !PRE_CHANGE_ACTIONS.has(action)) {
      return json({ error: "password_change_required" }, 403);
    }

    const ctx = ownerId ? await ownerContext(ownerId) : null;
    const companyId = ctx?.companyId ?? null;
    const organizationId = ctx?.organizationId ?? null;

    switch (action) {
      case "logout": {
        if (isStr(body.token, 200)) {
          await admin.rpc("owner_logout", { p_token: body.token });
        }
        return json({ ok: true });
      }

      case "verify":
        return json({
          ok: true,
          owner_id: ownerId,
          must_change_password: mustChange,
          company: ctx?.company ?? null,
          organization: ctx?.organization ?? null,
          metrics: await organizationMetrics(ctx?.organizationId ?? null),
        });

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
            {
              error: error.message?.includes("password_reuse")
                ? "password_reuse"
                : "change_failed",
            },
            400,
          );
        }
        return json({ ok: true });
      }

      case "overview": {
        const workerIds = organizationId
          ? await organizationWorkerIds(organizationId)
          : await companyWorkerIds(companyId);

        // Every read below is pinned to the owner's tenant.
        const tenantScope = organizationId
          ? { column: "organization_id" as const, value: organizationId }
          : companyId
            ? { column: "company_id" as const, value: companyId }
            : null;

        if (!tenantScope) {
          return json({
            profiles: [],
            lastSeen: [],
            activity: [],
            cases: [],
            vehicles: [],
            companies: [],
            shops: [],
            payments: [],
            roles: [],
            company: ctx?.company ?? null,
            organization: ctx?.organization ?? null,
            metrics: null,
          });
        }

        const scoped = (table: string, columns: string) =>
          admin.from(table).select(columns).eq(tenantScope.column, tenantScope.value);

        const [profiles, lastSeen, activity, cases, vehicles, companies, roles] =
          await Promise.all([
            workerIds.length
              ? admin
                  .from("profiles")
                  .select("id, email, display_name, avatar_url, created_at")
                  .in("id", workerIds)
                  .order("created_at", { ascending: false })
              : scoped("profiles", "id, email, display_name, avatar_url, created_at").order(
                  "created_at",
                  { ascending: false },
                ),
            workerIds.length
              ? admin
                  .from("user_last_seen")
                  .select("user_id, last_seen_at, online_status")
                  .in("user_id", workerIds)
              : scoped("user_last_seen", "user_id, last_seen_at, online_status"),
            workerIds.length
              ? admin
                  .from("activity_events")
                  .select("*")
                  .in("actor_id", workerIds)
                  .order("created_at", { ascending: false })
                  .limit(2000)
              : scoped("activity_events", "*")
                  .order("created_at", { ascending: false })
                  .limit(2000),
            scoped("cases", "id, category, open_date, done_date, status_id"),
            scoped("vehicles", "id"),
            scoped("companies", "id"),
            workerIds.length
              ? admin.from("user_roles").select("user_id, role").in("user_id", workerIds)
              : EMPTY,
          ]);

        const caseIds = ((cases.data ?? []) as unknown as { id: string }[]).map((c) => c.id);
        const [payments, caseShops] = await Promise.all([
          caseIds.length
            ? admin
                .from("payments")
                .select("amount, paid_amount, savings_amount, created_at")
                .in("case_id", caseIds)
            : EMPTY,
          caseIds.length
            ? admin.from("case_shops").select("shop_id").in("case_id", caseIds)
            : EMPTY,
        ]);

        const shopIds = [
          ...new Set(
            ((caseShops.data ?? []) as { shop_id: string | null }[])
              .map((row) => row.shop_id)
              .filter((id): id is string => !!id),
          ),
        ];

        let scopedShops: unknown[] = [];
        if (shopIds.length) {
          const { data } = await admin.from("shops").select("id, status").in("id", shopIds);
          scopedShops = data ?? [];
        } else {
          const { data } = await admin
            .from("shops")
            .select("id, status")
            .eq(tenantScope.column, tenantScope.value);
          scopedShops = data ?? [];
        }

        return json({
          profiles: profiles.data ?? [],
          lastSeen: lastSeen.data ?? [],
          activity: activity.data ?? [],
          cases: cases.data ?? [],
          vehicles: vehicles.data ?? [],
          companies: companies.data ?? [],
          shops: scopedShops,
          payments: payments.data ?? [],
          roles: roles.data ?? [],
          company: ctx?.company ?? null,
          organization: ctx?.organization ?? null,
          metrics: await organizationMetrics(organizationId),
        });
      }

      case "audit_export": {
        // Full audit trail for a date range (owner only), capped for safety
        const from = isStr(body.from, 40) ? new Date(body.from as string) : null;
        const to = isStr(body.to, 40) ? new Date(body.to as string) : null;
        if ((from && isNaN(from.getTime())) || (to && isNaN(to.getTime()))) {
          return json({ error: "invalid_range" }, 400);
        }

        const workerIds = organizationId
          ? await organizationWorkerIds(organizationId)
          : await companyWorkerIds(companyId);
        if (!workerIds.length) return json({ events: [] });

        const requestedUser = isStr(body.user_id, 64) ? (body.user_id as string) : null;
        if (requestedUser) {
          if (!(await isTenantMember(ctx, requestedUser))) {
            return json({ events: [] });
          }
        }

        let q = admin
          .from("activity_events")
          .select(
            "id, created_at, actor_id, actor_snapshot, action, entity_type, entity_id, metadata",
          )
          .order("created_at", { ascending: false })
          .limit(10000);
        if (from) q = q.gte("created_at", from.toISOString());
        if (to) q = q.lte("created_at", to.toISOString());
        if (requestedUser) q = q.eq("actor_id", requestedUser);
        else q = q.in("actor_id", workerIds);
        const { data, error } = await q;
        if (error) return json({ error: "export_failed" }, 500);
        return json({ events: data ?? [] });
      }

      case "user_detail": {
        const userId = body.user_id;
        if (!isStr(userId, 64)) return json({ error: "invalid_user" }, 400);
        if (!(await isTenantMember(ctx, userId as string))) {
          return json({ error: "not_in_company" }, 403);
        }
        const [activity, recipients] = await Promise.all([
          admin
            .from("activity_events")
            .select("*")
            .eq("actor_id", userId)
            .order("created_at", { ascending: false })
            .limit(50),
          admin
            .from("owner_announcement_recipients")
            .select("*, owner_announcements(title, message, created_at)")
            .eq("recipient_user_id", userId)
            .order("created_at", { ascending: false })
            .limit(50),
        ]);
        return json({ activity: activity.data ?? [], announcements: recipients.data ?? [] });
      }

      case "announcements": {
        const workerIds = organizationId
          ? await organizationWorkerIds(organizationId)
          : await companyWorkerIds(companyId);

        const [profiles, announcements] = await Promise.all([
          workerIds.length
            ? admin
                .from("profiles")
                .select("id, email, display_name")
                .in("id", workerIds)
                .order("display_name")
            : organizationId
              ? admin
                  .from("profiles")
                  .select("id, email, display_name")
                  .eq("organization_id", organizationId)
                  .order("display_name")
              : EMPTY,
          admin
            .from("owner_announcements")
            .select("*")
            .eq("owner_id", ownerId)
            .order("created_at", { ascending: false })
            .limit(50),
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
        // The RPC itself scopes recipients to the owner's company.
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
          const folder = companyId ?? "global";
          const path = `${folder}/logo-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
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
        const existing = await brandingRowFor(organizationId, companyId);
        const oldPath: string | null = existing?.logo_storage_path ?? null;
        const finalPath = newLogoPath ?? oldPath;
        const values = {
          name,
          logo_url: null,
          logo_storage_path: finalPath,
          updated_by: ownerId,
          updated_at: new Date().toISOString(),
        };

        const { error } = existing
          ? await admin.from("company_branding").update(values).eq("id", existing.id)
          : await admin
              .from("company_branding")
              .insert({ ...values, company_id: companyId, organization_id: organizationId });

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
            logo_url: (await signedBrandingUrl(finalPath)) ?? ctx?.company?.logo_url ?? null,
          },
        });
      }

      case "reset_branding": {
        if (!companyId) {
          const existing = await brandingRow(null);
          const { error } = existing
            ? await admin
                .from("company_branding")
                .update({
                  name: DEFAULT_BRAND_NAME,
                  logo_url: null,
                  logo_storage_path: null,
                  updated_by: ownerId,
                  updated_at: new Date().toISOString(),
                })
                .eq("id", existing.id)
            : await admin.from("company_branding").insert({
                name: DEFAULT_BRAND_NAME,
                company_id: null,
                updated_by: ownerId,
              });
          if (error) return json({ error: "reset_failed" }, 400);
          return json({ ok: true, branding: { name: DEFAULT_BRAND_NAME, logo_url: null } });
        }

        const existing = await brandingRowFor(organizationId, companyId);
        const oldPath: string | null = existing?.logo_storage_path ?? null;
        const defaultName =
          ctx?.organization?.name ?? ctx?.company?.name ?? DEFAULT_BRAND_NAME;
        const { error } = existing
          ? await admin
              .from("company_branding")
              .update({
                name: defaultName,
                logo_url: null,
                logo_storage_path: null,
                updated_by: ownerId,
                updated_at: new Date().toISOString(),
              })
              .eq("id", existing.id)
          : await admin.from("company_branding").insert({
              name: defaultName,
              company_id: companyId,
              organization_id: organizationId,
              updated_by: ownerId,
            });
        if (error) {
          console.error("reset_branding failed", error.message);
          return json({ error: "reset_failed" }, 400);
        }
        if (oldPath) {
          await admin.storage.from("branding").remove([oldPath]).catch(() => {});
        }
        return json({
          ok: true,
          branding: {
            name: defaultName,
            logo_url: ctx?.company?.logo_url ?? null,
          },
        });
      }

      case "access_requests": {
        let q = admin
          .from("access_requests")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(500);
        if (organizationId) q = q.eq("organization_id", organizationId);
        else if (companyId) q = q.eq("company_id", companyId);
        else return json({ requests: [] });
        const { data, error } = await q;
        if (error) return json({ error: "load_failed" }, 400);
        return json({ requests: data ?? [] });
      }

      case "decide_access_request": {
        const { user_id, decision } = body;
        if (!isStr(user_id, 64)) return json({ error: "invalid_user" }, 400);
        if (decision !== "approve" && decision !== "deny") {
          return json({ error: "invalid_decision" }, 400);
        }

        let requestQuery = admin
          .from("access_requests")
          .select("user_id, company_id, organization_id")
          .eq("user_id", user_id);
        if (organizationId) requestQuery = requestQuery.eq("organization_id", organizationId);
        else if (companyId) requestQuery = requestQuery.eq("company_id", companyId);
        const { data: requestRow } = await requestQuery.maybeSingle();
        if (!requestRow) return json({ error: "request_not_found" }, 404);

        await admin.from("user_roles").delete().eq("user_id", user_id);
        if (decision === "approve") {
          const { error } = await admin
            .from("user_roles")
            .insert({ user_id, role: "worker" });
          if (error) return json({ error: "role_update_failed" }, 400);

          // Approval pins the worker to this tenant for every future query.
          if (organizationId) {
            await admin
              .from("profiles")
              .update({ organization_id: organizationId })
              .eq("id", user_id);
          }
        }

        const status = decision === "approve" ? "approved" : "denied";
        let updateQuery = admin
          .from("access_requests")
          .update({ status, decided_at: new Date().toISOString() })
          .eq("user_id", user_id);
        if (organizationId) updateQuery = updateQuery.eq("organization_id", organizationId);
        else if (companyId) updateQuery = updateQuery.eq("company_id", companyId);
        const { error } = await updateQuery;
        if (error) return json({ error: "update_failed" }, 400);
        return json({ ok: true, status });
      }

      case "set_user_role": {
        const { user_id, role } = body;
        if (!isStr(user_id, 64)) return json({ error: "invalid_user" }, 400);
        if (!(await isCompanyMember(companyId, user_id as string))) {
          return json({ error: "not_in_company" }, 403);
        }
        if (role === null || role === "none") {
          await admin.from("user_roles").delete().eq("user_id", user_id);
          return json({ ok: true, role: null });
        }
        if (role !== "admin" && role !== "worker") {
          return json({ error: "invalid_role" }, 400);
        }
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
