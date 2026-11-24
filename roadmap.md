# Roadmap

- [ ] Record the complete operational walkthrough, including company and global oil/DOT flows, using approved labeled examples without changing existing records; exclude Dev Admin and Owner Portal.

- [x] Owner portal sign-in reset (temporary password, lockout cleared, case-insensitive username)
- [x] Warm empty states (company cases, dashboard, vehicle files)
- [x] Cases: open new-case form from "Add first case" buttons (?new=1)
- [x] Cases: mobile card view
- [x] Cases: select-all, bulk status change, bulk assign
- [x] Cases: keyboard shortcuts (/, N, Ctrl/Cmd+A, Esc)
- [x] Tenants: trucks/cases/payments from a removed carrier account no longer leak into the shared workspace
- [x] PM: oil-change panel resets per unit; "missing baseline" no longer reads as overdue; mark-oil-changed syncs the odometer
- [x] DOT: 30-day renewal alert window for registration/insurance/annual DOT
- [x] DOT: weekly inspection grid shows the correct Monday in US timezones
- [x] Control panel: live active-incident load per agent + shared pinnable shift handovers
- [x] Shops: Inactive is a real status, active count includes Preferred, average labor rate no longer diluted
- [x] Exports: 1-click PDF and CSV case/expense reports (alongside Excel, incl. parts/labor/towing split)
- [x] Compliance: DOT, registration and insurance tracked as separate documents with per-document renewal + 30-day alerts
- [x] Inspections: multi-point weekly checklist with issue flags surfaced on the grid
- [x] PM: scheduled brake/fluid service items with mileage + day intervals, folded into workspace status and exports
- [x] Dispatcher: unassigned triage count, explicit offline presence, timezone follows the viewer
- [x] Shops: vetting record (insurance expiry, W-9, notes) and per-service labor rates
- [x] Fleet & compliance export: PDF, CSV and Excel from one menu
- Open: per-carrier accounts and RLS isolation (needs DB/auth migration)
- Dropped by user: email alerts for expiring inspections
