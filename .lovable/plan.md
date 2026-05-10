# Implementation Plan — Premium UX Pass

Large multi-area pass. Below is the scoped plan. Existing working logic stays intact; we extend.

## 1. Gallery — Delete + Multi-select

- Add hover delete button (trash icon) on every media tile and file row in `Gallery.tsx`.
- Confirmation modal (`AlertDialog`) before delete.
- "Select" mode toggle in sticky toolbar:
  - Shows checkboxes on tiles/rows
  - Selected count + "Delete selected" + "Clear" buttons
  - Bulk delete with single confirm modal
- Delete action: removes attachment from Supabase `attachments` table + storage object + strips id from any `cases.attachments` / `companies.attachments` / `vehicles.attachments` JSON arrays where it appears (centralized helper in `FleetContext`).
- Layout structure left ready for future bulk actions (toolbar slot pattern).

## 2. Companies vehicle table — responsiveness & scanability

- `Companies.tsx` vehicle table:
  - Sticky `thead` (`sticky top-0 bg-background z-10`).
  - Controlled row height (`h-12`), `whitespace-nowrap` cells with `max-w-` + `truncate`.
  - "Model • Year" column gets minimum width and word-wrap fallback so it never clips.
  - VIN cell: short form, tooltip ONLY when full VIN exceeds visible chars.
  - Secondary info (driver, notes) muted (`text-muted-foreground text-xs`).
  - Mobile (`md:` breakpoint): table collapses into stacked cards (one card per vehicle, key/value pairs).

## 3. Company Overview redesign (`Companies.tsx` detail view)

- Replace current overview block with a dashboard layout:
  - Header card: logo upload (square, fallback to initials avatar from name) + name + DOT/MC inline.
  - Owner contact card (primary, prominent).
  - Managers/Employees repeatable card list (name, role, phone, email) — add/edit/remove.
  - Payment methods card (multi-select chips, reuses `dropdowns.paymentMethods`).
  - Description with line-clamp-3 + "Show more" toggle.
- Storage:
  - Logo: upload to `attachments` bucket at `companies/{id}/logo`, store URL in new `companies.logo_url` column.
  - Contacts: new `companies.contacts` jsonb column `[{id, role: 'owner'|'manager'|'employee', name, phone, email}]`.
  - Owner is just `contacts` entry with `role='owner'` (single).

## 4. Liability / Resolution system

### Schema
- New tables:
  - `resolution_methods` (id text, name text, created_at)
  - `operational_outcomes` (id text, name text, created_at)
  - `responsible_party_methods` (responsible_party text, method_id text, PRIMARY KEY both)  — many-to-many mapping
- New columns on `cases`:
  - `resolution_method_id text NULL`
  - `operational_outcome_id text NULL`
- Keep `responsible_party` as dynamic text (no schema change there).

### UI
- `CaseFormDialog` / Case detail editor: cascading selects
  1. Responsible Party (existing dynamic list)
  2. Resolution Method (filtered by mapping; "Other" allowed)
  3. Operational Outcome (optional)
- Payment section stays financial only (amount, method, notes, date) — no liability fields mixed in.

## 5. Settings page expansion

In `SettingsPage.tsx` add:
- Responsible Parties section (already exists — keep).
- Resolution Methods (new `DynamicListSection` driven by new table).
- Operational Outcomes (new `DynamicListSection` driven by new table).
- Mapping editor: for each Responsible Party, multi-select of allowed Resolution Methods (matrix-style compact UI).

`FleetContext` extended with: `resolutionMethods`, `operationalOutcomes`, `partyMethodMap` + setters and Supabase sync.

## 6. General polish

- Audit dropdown component consistency (Select size, padding) across new UIs.
- Tighten spacing in tables (py-2 instead of py-3 where dense).
- No new animations beyond existing transitions.

---

## Migration plan (SQL)

```sql
-- Company logo + contacts
ALTER TABLE companies ADD COLUMN logo_url text;
ALTER TABLE companies ADD COLUMN contacts jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Resolution + outcomes
CREATE TABLE resolution_methods (
  id text PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE resolution_methods ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public all resolution_methods" ON resolution_methods FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE operational_outcomes (
  id text PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE operational_outcomes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public all operational_outcomes" ON operational_outcomes FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE responsible_party_methods (
  responsible_party text NOT NULL,
  method_id text NOT NULL REFERENCES resolution_methods(id) ON DELETE CASCADE,
  PRIMARY KEY (responsible_party, method_id)
);
ALTER TABLE responsible_party_methods ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public all rpm" ON responsible_party_methods FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE cases ADD COLUMN resolution_method_id text;
ALTER TABLE cases ADD COLUMN operational_outcome_id text;
```

## Files (created/edited)

- migration: schema additions above
- `src/store/FleetContext.tsx` — add new state slices, CRUD, attachment global delete helper
- `src/pages/Gallery.tsx` — delete + multi-select
- `src/pages/Companies.tsx` — vehicle table + Company Overview redesign
- `src/components/CompanyOverview.tsx` (new) — dashboard layout
- `src/components/ContactCard.tsx` (new) — repeatable contact UI
- `src/components/CaseFormDialog.tsx` — cascading liability selects
- `src/pages/CaseDetail.tsx` — show resolution/outcome
- `src/pages/SettingsPage.tsx` — new sections + mapping matrix
- `src/types/index.ts` — extend types

## Out of scope (explicitly)

- No move/tag/export bulk Gallery actions.
- No CRM logic beyond lightweight contact cards.
- No redesign of unaffected pages.

This is a large pass — once approved I'll execute the migration first, then code in the order above.
