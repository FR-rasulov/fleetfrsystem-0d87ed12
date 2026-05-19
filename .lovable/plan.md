# Premium Identity & Activity Attribution Foundation

A staged build that adds Supabase Auth, an operational profile layer, and a unified activity logger — without rewriting existing premium upload, gallery, maintenance, or compliance systems.

---

## 1. Authentication (Supabase Auth)

- Enable **Email/Password** + **Google** sign-in (managed Lovable Cloud OAuth).
- Email auto-confirm OFF (standard verification flow).
- Add an `AuthGate` wrapper around the app. Unauthenticated users see the login screen — no guest mode.
- Routes: `/auth` (login/register/forgot), `/reset-password` (required for password reset flow).
- Session bootstrap uses `onAuthStateChange` listener set up BEFORE `getSession()`.

### Login screen
- Premium dark FleetOps style, centered card, minimal motion (fade + subtle lift).
- Tabs: **Sign In / Register**. Google button on top, divider, then email/password.
- "Forgot password" link triggers reset email.

---

## 2. Profile system (operational identity)

New table `profiles` (separate from `auth.users`):

```
id (uuid, PK)              -- = auth.users.id
email (text)
auth_provider (text)       -- 'google' | 'email'
display_name (text)
avatar_url (text, null)
avatar_storage_path (text, null)
created_at, updated_at
```

- RLS: anyone authenticated can `SELECT` (needed to render attribution everywhere); user can only `UPDATE` their own row.
- Trigger `handle_new_user` on `auth.users` insert → auto-create profile, pulling Google `full_name` + `avatar_url` from `raw_user_meta_data`.
- First-login onboarding modal (only if `display_name` is empty / equals email): editable display name, avatar preview, optional avatar upload to `attachments` bucket, **Continue**.

### Header profile menu
- Avatar + name dropdown top-right of `AppLayout`.
- Items: **Profile**, **Settings** (placeholder, links to existing `/settings`), **Sign Out**.
- "Profile" opens a right-side `Sheet` panel (not a page) containing:
  - Avatar uploader (reuses existing premium upload hook)
  - Display name editor (debounced save)
  - Email (readonly), Auth provider (readonly), Created date (readonly)

---

## 3. Centralized activity logger

New module `src/lib/activity.ts`:

```ts
logActivity({
  action,         // 'case.created', 'vehicle.updated', 'file.uploaded', ...
  entityType,     // 'case' | 'vehicle' | 'company' | 'shop' | 'file' | 'inspection' | 'pm' | 'gallery' | 'note'
  entityId,
  metadata,       // free-form: { from, to, fileName, ... }
})
```

Internally writes to a new `activity_events` table:

```
id, actor_id, actor_snapshot (jsonb: { displayName, avatarUrl, email }),
action, entity_type, entity_id, metadata (jsonb),
read_by (jsonb, default []),    -- future notification hooks
created_at
```

**Immutable snapshots:** actor identity is copied into `actor_snapshot` at write time. History never re-renders against the latest profile.

The existing `activity_logs` table (case-scoped chat/timeline) stays as-is for case messages. We extend its writes to also include actor snapshot fields (new columns: `actor_id`, `actor_snapshot`).

### Where logging is wired
Only meaningful operational actions — no UI noise:
- Cases: created/updated/status change, message sent, payment, service stop
- Companies: created/updated
- Vehicles: created/updated, mileage updated, PM updated, maintenance enabled, compliance enabled
- Compliance: inspection renewed/deleted, file uploaded/deleted
- Shops: created/updated/deleted
- Gallery / Files / Vehicle files / Inspection uploads: upload, delete
- Notes: added/edited

Wiring happens inside `FleetContext` mutator methods + the shared `usePremiumUploads` hook so we don't duplicate per-screen.

---

## 4. Attribution UX

### Reusable components
- `<UserBadge profile />` — avatar + name inline.
- `<RelativeTime date />` — "2h ago" with exact-time tooltip.
- `<UploaderAttribution actorSnapshot uploadedAt />` — compact "Uploaded by Jonathan • 2h ago" line under file names.

### Timelines / histories
Natural phrasing: `"Jonathan renewed inspection"`, `"Jonathan updated mileage 1,400 → 1,500"`, `"Jonathan uploaded inspection.pdf"`.

Used in:
- Case detail activity feed
- Vehicle accordion **History** tab
- Maintenance & Compliance slide panel

Operational tables (Companies vehicle rows, MaintenanceCompliance table) stay clean — no avatars.

---

## 5. Realtime + multi-user readiness

- Enable Supabase Realtime on: `cases`, `vehicles`, `activity_logs`, `activity_events`, `companies`, `shops`.
- FleetContext subscribes to changes and merges updates into local state (debounced).
- Optimistic writes preserved; conflict resolution = last-write-wins on simple fields.

---

## 6. Notification-ready hooks (architecture only, no UI)

- `activity_events.read_by` jsonb array reserved for per-user read state.
- `metadata` shape standardized so future reminder/assignment fields slot in without migration churn.

---

## Files to create
- `src/pages/Auth.tsx`, `src/pages/ResetPassword.tsx`
- `src/components/auth/AuthGate.tsx`, `OnboardingModal.tsx`
- `src/components/profile/ProfileMenu.tsx`, `ProfilePanel.tsx`, `UserBadge.tsx`
- `src/components/common/RelativeTime.tsx`, `UploaderAttribution.tsx`
- `src/hooks/useAuth.tsx`, `src/hooks/useProfile.ts`, `src/hooks/useProfiles.ts` (batch lookup)
- `src/lib/activity.ts`

## Files to edit (minimal, surgical)
- `src/App.tsx` — add `AuthProvider`, `AuthGate`, auth routes
- `src/components/AppLayout.tsx` — mount `ProfileMenu`
- `src/store/FleetContext.tsx` — wire `logActivity` into mutators, subscribe to realtime
- `src/hooks/usePremiumUploads.ts` — log upload/delete events with actor snapshot
- Existing timeline/history renderers — use `UserBadge` + natural phrasing

## Migrations
1. `profiles` table + RLS + `handle_new_user` trigger
2. `activity_events` table + RLS + indexes on `(entity_type, entity_id)` and `created_at`
3. Add `actor_id`, `actor_snapshot` columns to `activity_logs`
4. Add tables to `supabase_realtime` publication

## Out of scope (per spec)
Admin, RBAC, teams, invitations, approvals, notification center, reminders engine — but `activity_events` schema is built to host them later.

---

After approval I'll execute migrations first, then wire code in one pass.
