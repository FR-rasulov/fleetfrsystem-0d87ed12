-- =============================================================================
-- FleetOps Demo Dataset — Comprehensive, Interconnected Seed Data
-- =============================================================================
-- PURPOSE: Populate the entire application with realistic, interconnected data
-- that covers every major workflow end-to-end.
--
-- DESIGN PRINCIPLES:
--   - Deterministic: uses fixed UUIDs so re-runnable without duplicates
--   - Interconnected: Companies → Vehicles → Cases → Payments → Shops → Inspections
--   - Realistic: real truck models, VIN patterns, realistic mileage, costs
--   - Compatible: works with the EXACT current schema (no schema changes)
--   - No mock users: auth user references are resolved from real auth.users
--
-- IMPORTANT:
--   - Run this AFTER all migrations have been applied.
--   - Run this via the Supabase SQL Editor (service_role required for auth.users).
--   - Safe to re-run: uses ON CONFLICT DO NOTHING for all inserts.
--   - Section 0 resolves real auth user UUIDs. If no auth users exist yet,
--     user-dependent data (cases.agent_id, shifts.agent_id, etc.) will reference
--     a sentinel NULL and the post-seed UPDATE block will skip gracefully.
-- =============================================================================

-- =============================================================================
-- SECTION 0: Resolve Real Auth User UUIDs
-- =============================================================================
-- This script runs with service_role privileges (SQL Editor), so it can read
-- auth.users to discover the actual registered user UUIDs. Users are ordered
-- by created_at ASC (oldest account = ADMIN, others = WORKER). This matches
-- the backfill logic in migration 20260806201458.
--
-- NO MOCK OR FAKE USERS ARE CREATED — only existing auth.users are referenced.
-- The auth user resolution block runs AFTER all data inserts (see end of file).
-- =============================================================================


-- =============================================================================
-- SECTION 1: Workflow Configuration (Lookup Tables)
-- =============================================================================

-- 1a. Workflow Statuses (Case statuses)
INSERT INTO public.workflow_statuses (id, name, color, "order", is_final) VALUES
  ('new',        'New',         '#3b82f6', 0, false),
  ('in-progress','In Progress', '#f59e0b', 1, false),
  ('waiting',    'Waiting',     '#8b5cf6', 2, false),
  ('done',       'Done',        '#22c55e', 3, true),
  ('cancelled',  'Cancelled',   '#ef4444', 4, true)
ON CONFLICT (id) DO NOTHING;

-- 1b. Inspection Statuses
INSERT INTO public.inspection_statuses (id, name, color, is_final) VALUES
  ('insp-pending', 'Pending',       '#94a3b8', false),
  ('insp-done',    'Done',          '#22c55e', true),
  ('insp-missed',  'Missed',        '#ef4444', true),
  ('insp-review',  'Needs Review',  '#f59e0b', false)
ON CONFLICT (id) DO NOTHING;

-- 1c. Resolution Methods
INSERT INTO public.resolution_methods (id, name) VALUES
  ('efs',              'EFS'),
  ('fleetone',         'FleetOne'),
  ('credit-card',      'Credit Card'),
  ('ta-national',      'TA National Account'),
  ('loves-account',    'Loves Account'),
  ('insurance-claim',  'Insurance Claim'),
  ('dealer-warranty',  'Dealer Warranty')
ON CONFLICT (id) DO NOTHING;

-- 1d. Operational Outcomes
INSERT INTO public.operational_outcomes (id, name) VALUES
  ('planned-yard',   'Planned at Yard'),
  ('no-expense',     'No Expense'),
  ('driver-fixed',   'Driver Fixed'),
  ('warranty-covered','Warranty Covered')
ON CONFLICT (id) DO NOTHING;

-- 1e. Responsible Party → Resolution Method mappings
INSERT INTO public.responsible_party_methods (responsible_party, method_id) VALUES
  ('Company',      'efs'),
  ('Company',      'fleetone'),
  ('Company',      'credit-card'),
  ('Company',      'ta-national'),
  ('Driver',       'efs'),
  ('Driver',       'credit-card'),
  ('Insurance',    'insurance-claim'),
  ('Warranty',     'dealer-warranty'),
  ('Third Party',  'efs'),
  ('Third Party',  'credit-card')
ON CONFLICT (responsible_party, method_id) DO NOTHING;

-- 1f. App Config (dropdowns)
INSERT INTO public.app_config (key, value) VALUES
  ('paymentMethods', '["Credit Card","Debit Card","Wire Transfer","Check","Cash","ACH","Comchek","T-Chek","EFS","Fleet One","Other"]'::jsonb),
  ('categories', '["Engine","Transmission","Brakes","Electrical","Tires","Suspension","Body/Frame","HVAC","Exhaust","Fuel System","Coolant","Steering","Trailer Specific","Preventive Maintenance","Other"]'::jsonb),
  ('responsibleParties', '["Company","Driver","Insurance","Warranty","Third Party","Other"]'::jsonb),
  ('vehicleStatuses', '["Active","Not Active","At Shop | Not Ready","At Shop | Ready","At Yard","At Parking"]'::jsonb),
  ('leaseProviders', '["Penske","Ryder","Compass","Idealease","Other"]'::jsonb),
  ('truckModels', '["Freightliner Cascadia","Volvo VNL","Kenworth T680","Peterbilt 579","International LT"]'::jsonb),
  ('trailerModels', '["Great Dane","Utility Reefer","Wabash DuraPlate","Hyundai Translead","Stoughton"]'::jsonb),
  ('shopServices', '["Tires","Brakes","Engine Diagnostics","Oil Change","Welding","Trailer Repair","Tow Service","Electrical","DOT Inspection","Mobile Repair"]'::jsonb)
ON CONFLICT (key) DO NOTHING;


-- =============================================================================
-- SECTION 2: Companies
-- =============================================================================
-- 4 realistic trucking/logistics companies

INSERT INTO public.companies (id, name, state, address, description, mc, dot, notes, supported_payment_methods, contacts) VALUES
('c0000001-0000-0000-0000-000000000001',
 'Midwest Express Hauling',
 'OH',
 '4200 Industrial Parkway, Columbus, OH 43228',
 'Full-service dry van and refrigerated carrier operating across the Midwest and Southeast corridors. Family-owned since 1998.',
 'MC-0284719',
 'DOT-8927461',
 'Preferred carrier for Walmart DC network. Fleet mix: 60% company-owned, 40% leased.',
 '["EFS","Credit Card","Fleet One"]'::jsonb,
 '[{"id":"cnt-001","role":"owner","name":"Robert Hensley","phone":"614-555-0142","email":"robert@midwestexpress.com","title":"Owner/CEO"},
   {"id":"cnt-002","role":"manager","name":"Karen Whitfield","phone":"614-555-0198","email":"karen@midwestexpress.com","title":"Fleet Manager"},
   {"id":"cnt-003","role":"employee","name":"David Chen","phone":"614-555-0234","email":"david@midwestexpress.com","title":"Dispatcher"}]'::jsonb),

('c0000002-0000-0000-0000-000000000002',
 'Southeastern Logistics Group',
 'GA',
 '1850 Commerce Drive NW, Atlanta, GA 30318',
 'Specialized in temperature-controlled freight serving grocery and pharmaceutical supply chains across the Southeast.',
 'MC-0341582',
 'DOT-6738291',
 'Hazmat certified. Strong Amazon DSP relationship. Expansion into Texas corridor planned Q2.',
 '["EFS","Wire Transfer","ACH"]'::jsonb,
 '[{"id":"cnt-004","role":"owner","name":"Marcus Thompson","phone":"404-555-0176","email":"marcus@southeastlog.com","title":"President"},
   {"id":"cnt-005","role":"manager","name":"Lisa Nguyen","phone":"404-555-0213","email":"lisa@southeastlog.com","title":"Operations Manager"}]'::jsonb),

('c0000003-0000-0000-0000-000000000003',
 'Great Plains Transportation',
 'TX',
 '9800 Dickerson Road, Fort Worth, TX 76118',
 'Long-haul carrier specializing in flatbed and heavy haul. Operating authority in 48 contiguous states.',
 'MC-0197834',
 'DOT-5512847',
 'Oversize/overweight permits maintained. Owner-operator model with 12 independent contractors.',
 '["Credit Card","Check","T-Chek","Fleet One"]'::jsonb,
 '[{"id":"cnt-006","role":"owner","name":"James Boettcher","phone":"817-555-0189","email":"james@greatplainstrans.com","title":"Owner"},
   {"id":"cnt-007","role":"manager","name":"Sandra Kowalski","phone":"817-555-0267","email":"sandra@greatplainstrans.com","title":"Fleet Coordinator"},
   {"id":"cnt-008","role":"employee","name":"Miguel Ramirez","phone":"817-555-0312","email":"miguel@greatplainstrans.com","title":"Yard Manager"}]'::jsonb),

('c0000004-0000-0000-0000-000000000004',
 'Pacific Coast Freight',
 'CA',
 '22400 S Vermont Avenue, Carson, CA 90745',
 'Intermodal and drayage carrier serving ports of LA/Long Beach. Cross-dock facility in Carson.',
 'MC-0412698',
 'DOT-3928174',
 'Port congestion surcharge policy in place. Growing e-commerce last-mile division.',
 '["Credit Card","ACH","EFS"]'::jsonb,
 '[{"id":"cnt-009","role":"owner","name":"Christine Park","phone":"310-555-0156","email":"chris@pacificcoastfreight.com","title":"CEO"},
   {"id":"cnt-010","role":"manager","name":"Brian Okafor","phone":"310-555-0221","email":"brian@pacificcoastfreight.com","title":"Maintenance Director"}]'::jsonb)
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- SECTION 3: Vehicles
-- =============================================================================

-- --- MIDWEST EXPRESS HAULING (Company 1) ---
INSERT INTO public.vehicles (id, company_id, type, unit_number, vin, model, year, assigned_driver, ownership_type, lease_provider, state_registered, status, maintenance_enabled, oil_type, current_mileage, oil_change_interval, last_oil_change_mileage, current_mileage_date, last_oil_change_date, compliance_inspections, notes) VALUES

('d0000001-0000-0000-0000-000000000001',
 'c0000001-0000-0000-0000-000000000001', 'Truck', 'T-101',
 '1FUGAP957YHA12345', 'Freightliner Cascadia', 2022,
 'James Rodriguez', 'Company Owned', NULL, 'OH', 'Active',
 true, '15W-40 Diesel', 287450, 25000, 265000,
 '2026-08-20T10:00:00Z', '2026-05-15T14:30:00Z',
 '[{"id":"comp-001","performedDate":"2025-09-15T00:00:00Z","expirationDate":"2026-09-15T00:00:00Z","notes":"Annual DOT inspection — passed clean","attachmentIds":[],"archived":false,"createdAt":"2025-09-15T00:00:00Z"}]'::jsonb,
 'Primary linehaul unit on Columbus-Atlanta lane. Driver prefers synthetic blend.'),

('d0000002-0000-0000-0000-000000000002',
 'c0000001-0000-0000-0000-000000000001', 'Truck', 'T-102',
 '2FWCAAP5XPAU67890', 'Volvo VNL', 2024,
 'Sarah Mitchell', 'Company Owned', NULL, 'OH', 'Active',
 true, '10W-30 Full Synthetic', 45200, 30000, 18000,
 '2026-08-22T08:00:00Z', '2026-07-01T09:00:00Z',
 '[{"id":"comp-002","performedDate":"2026-01-20T00:00:00Z","expirationDate":"2027-01-20T00:00:00Z","notes":"New unit — first annual","attachmentIds":[],"archived":false,"createdAt":"2026-01-20T00:00:00Z"}]'::jsonb,
 'Brand new unit. Assigned to premium dedicated route.'),

('d0000003-0000-0000-0000-000000000003',
 'c0000001-0000-0000-0000-000000000001', 'Truck', 'T-103',
 '3AKUHHRC7NSS23456', 'Kenworth T680', 2020,
 NULL, 'Lease', 'Penske', 'OH', 'At Shop | Not Ready',
 true, '15W-40 Diesel', 412800, 25000, 390000,
 '2026-08-01T12:00:00Z', '2026-06-10T11:00:00Z',
 '[{"id":"comp-003","performedDate":"2025-06-01T00:00:00Z","expirationDate":"2026-06-01T00:00:00Z","notes":"DOT inspection — expired, renewal in progress","attachmentIds":[],"archived":false,"createdAt":"2025-06-01T00:00:00Z"}]'::jsonb,
 'Leased unit. Currently in shop for transmission rebuild. ETA 5 business days.'),

('d0000004-0000-0000-0000-000000000004',
 'c0000001-0000-0000-0000-000000000001', 'Truck', 'T-104',
 '4V4NC9EH8LN78901', 'Peterbilt 579', 2019,
 'Kevin Hartley', 'Company Owned', NULL, 'OH', 'Active',
 true, '15W-40 Diesel', 534200, 25000, 515000,
 '2026-08-18T16:00:00Z', '2026-04-22T10:00:00Z',
 '[{"id":"comp-004","performedDate":"2026-03-10T00:00:00Z","expirationDate":"2027-03-10T00:00:00Z","notes":"Annual DOT — passed, minor brake adjustment noted","attachmentIds":[],"archived":false,"createdAt":"2026-03-10T00:00:00Z"}]'::jsonb,
 'Veteran unit. Driver Kevin is our most experienced — 22 years.'),

('d0000005-0000-0000-0000-000000000005',
 'c0000001-0000-0000-0000-000000000001', 'Truck', 'T-105',
 '5NLCBHE94PN12340', 'International LT', 2021,
 NULL, 'Lease', 'Ryder', 'OH', 'At Yard',
 false, NULL, 198000, NULL, NULL,
 NULL, NULL,
 '[]'::jsonb,
 'Stored at yard awaiting lease return inspection. Lease expires Sept 2026.'),

('d0000006-0000-0000-0000-000000000006',
 'c0000001-0000-0000-0000-000000000001', 'Trailer', 'R-201',
 '1GRDU2722LW123456', 'Great Dane', 2023,
 NULL, 'Company Owned', NULL, 'OH', 'Active',
 false, NULL, NULL, NULL, NULL, NULL, NULL,
 '[]'::jsonb,
 '53-ft dry van. Newly wrapped with company livery.'),

('d0000007-0000-0000-0000-000000000007',
 'c0000001-0000-0000-0000-000000000001', 'Trailer', 'R-202',
 '2UFGA5427PW789012', 'Utility Reefer', 2021,
 NULL, 'Company Owned', NULL, 'OH', 'Active',
 false, NULL, NULL, NULL, NULL, NULL, NULL,
 '[]'::jsonb,
 'Reefer unit. Carrier reefers running R-201 dry on T-101 and T-104.'),

('d0000008-0000-0000-0000-000000000008',
 'c0000001-0000-0000-0000-000000000001', 'Truck&Trailer', 'T-106',
 '6TJKBHR31MV34567', 'Freightliner Cascadia', 2022,
 'Mike Johnson', 'Company Owned', NULL, 'OH', 'Active',
 true, '10W-30 Full Synthetic', 156800, 30000, 132000,
 '2026-08-25T09:00:00Z', '2026-06-15T08:00:00Z',
 '[{"id":"comp-005","performedDate":"2026-02-01T00:00:00Z","expirationDate":"2027-02-01T00:00:00Z","notes":"Clean DOT annual","attachmentIds":[],"archived":false,"createdAt":"2026-02-01T00:00:00Z"}]'::jsonb,
 'Paired with R-203 flatbed. Dedicated lumber route.'),

('d0000009-0000-0000-0000-000000000009',
 'c0000001-0000-0000-0000-000000000001', 'Trailer', 'R-203',
 '3WDTB7214VW456789', 'Wabash DuraPlate', 2020,
 NULL, 'Company Owned', NULL, 'OH', 'Active',
 false, NULL, NULL, NULL, NULL, NULL, NULL,
 '[]'::jsonb,
 'Flatbed. Paired with T-106 for dedicated lumber runs.'),

-- --- SOUTHEASTERN LOGISTICS GROUP (Company 2) ---
('d0000010-0000-0000-0000-000000000010',
 'c0000002-0000-0000-0000-000000000002', 'Truck', 'T-301',
 '7YLUHDL58PA567890', 'Volvo VNL', 2023,
 'Anthony Davis', 'Company Owned', NULL, 'GA', 'Active',
 true, '15W-40 Diesel', 112400, 25000, 90000,
 '2026-08-21T07:00:00Z', '2026-07-10T10:00:00Z',
 '[{"id":"comp-006","performedDate":"2026-04-05T00:00:00Z","expirationDate":"2027-04-05T00:00:00Z","notes":"DOT annual — passed clean","attachmentIds":[],"archived":false,"createdAt":"2026-04-05T00:00:00Z"}]'::jsonb,
 'Reefer-certified unit. Temperature logger calibrated Feb 2026.'),

('d0000011-0000-0000-0000-000000000011',
 'c0000002-0000-0000-0000-000000000002', 'Truck', 'T-302',
 '8ZKVJEM32QA901234', 'Kenworth T680', 2021,
 'Derrick Wilson', 'Lease', 'Idealease', 'GA', 'Active',
 true, '15W-40 Diesel', 345600, 25000, 325000,
 '2026-08-19T14:00:00Z', '2026-05-28T09:30:00Z',
 '[{"id":"comp-007","performedDate":"2025-11-15T00:00:00Z","expirationDate":"2026-11-15T00:00:00Z","notes":"DOT annual — minor air leak noted, corrected","attachmentIds":[],"archived":false,"createdAt":"2025-11-15T00:00:00Z"}]'::jsonb,
 'Leased via Idealease. Derrick prefers this unit over T-301.'),

('d0000012-0000-0000-0000-000000000012',
 'c0000002-0000-0000-0000-000000000002', 'Truck', 'T-303',
 '9ALWKFN87RB567890', 'Peterbilt 579', 2025,
 NULL, 'Company Owned', NULL, 'GA', 'At Shop | Ready',
 true, '10W-30 Full Synthetic', 18200, 30000, 0,
 '2026-08-15T11:00:00Z', NULL,
 '[{"id":"comp-008","performedDate":"2026-06-01T00:00:00Z","expirationDate":"2027-06-01T00:00:00Z","notes":"New unit — pre-delivery inspection complete","attachmentIds":[],"archived":false,"createdAt":"2026-06-01T00:00:00Z"}]'::jsonb,
 'Brand new 2025 unit. In shop for PDI wrap and ELD installation.'),

('d0000013-0000-0000-0000-000000000013',
 'c0000002-0000-0000-0000-000000000002', 'Trailer', 'R-301',
 'BALTR9245LG345678', 'Utility Reefer', 2022,
 NULL, 'Company Owned', NULL, 'GA', 'Active',
 false, NULL, NULL, NULL, NULL, NULL, NULL,
 '[]'::jsonb,
 '48-ft reefer. Carrier C-100 unit. Thermo King SLXi-400.'),

('d0000014-0000-0000-0000-000000000014',
 'c0000002-0000-0000-0000-000000000002', 'Trailer', 'R-302',
 'CDMTR7123MW678901', 'Hyundai Translead', 2020,
 NULL, 'Company Owned', NULL, 'GA', 'Active',
 false, NULL, NULL, NULL, NULL, NULL, NULL,
 '[]'::jsonb,
 '53-ft dry van. Scuff rail recently replaced.'),

('d0000015-0000-0000-0000-000000000015',
 'c0000002-0000-0000-0000-000000000002', 'Trailer', 'R-303',
 'DEFUA6543NW123456', 'Great Dane', 2019,
 NULL, 'Lease', 'Penske', 'GA', 'At Parking',
 false, NULL, NULL, NULL, NULL, NULL, NULL,
 '[]'::jsonb,
 'Leased dry van, stored at Atlanta yard. Lease return inspection pending.'),

-- --- GREAT PLAINS TRANSPORTATION (Company 3) ---
('d0000016-0000-0000-0000-000000000016',
 'c0000003-0000-0000-0000-000000000003', 'Truck', 'T-501',
 'FGHUA2876PW901234', 'Peterbilt 579', 2020,
 'Carlos Mendez', 'Owner Operator', NULL, 'TX', 'Active',
 true, '15W-40 Diesel', 478300, 25000, 460000,
 '2026-08-23T13:00:00Z', '2026-07-05T08:00:00Z',
 '[{"id":"comp-009","performedDate":"2026-01-10T00:00:00Z","expirationDate":"2027-01-10T00:00:00Z","notes":"DOT annual — passed. Brake pads at 40%","attachmentIds":[],"archived":false,"createdAt":"2026-01-10T00:00:00Z"}]'::jsonb,
 'Owner-operator. Carlos handles his own PM but reports to us for tracking.'),

('d0000017-0000-0000-0000-000000000017',
 'c0000003-0000-0000-0000-000000000003', 'Truck', 'T-502',
 'GHKVB9432RX567890', 'International LT', 2022,
 'Patricia Holmes', 'Company Owned', NULL, 'TX', 'Active',
 true, '15W-40 Diesel', 189500, 25000, 175000,
 '2026-08-24T10:00:00Z', '2026-06-20T14:00:00Z',
 '[{"id":"comp-010","performedDate":"2026-05-20T00:00:00Z","expirationDate":"2027-05-20T00:00:00Z","notes":"DOT annual — passed clean","attachmentIds":[],"archived":false,"createdAt":"2026-05-20T00:00:00Z"}]'::jsonb,
 'Patricia is our most safety-conscious driver. Zero incidents in 3 years.'),

('d0000018-0000-0000-0000-000000000018',
 'c0000003-0000-0000-0000-000000000003', 'Trailer', 'R-501',
 'IJKUC8765TY123456', 'Stoughton', 2021,
 NULL, 'Company Owned', NULL, 'TX', 'Active',
 false, NULL, NULL, NULL, NULL, NULL, NULL,
 '[]'::jsonb,
 'Flatbed, 48-ft. Steel frame, upgraded winches.'),

('d0000019-0000-0000-0000-000000000019',
 'c0000003-0000-0000-0000-000000000003', 'Truck&Trailer', 'T-503',
 'JKLMN0987UV678901', 'Freightliner Cascadia', 2021,
 'Tony Nguyen', 'Company Owned', NULL, 'TX', 'At Yard',
 true, '15W-40 Diesel', 267800, 25000, 250000,
 '2026-08-10T09:00:00Z', '2026-03-15T11:00:00Z',
 '[]'::jsonb,
 'Currently at yard. Tony on medical leave — unit parked until return.'),

('d0000020-0000-0000-0000-000000000020',
 'c0000003-0000-0000-0000-000000000003', 'Trailer', 'R-502',
 'LMNOP5432WX901234', 'Utility Reefer', 2018,
 NULL, 'Company Owned', NULL, 'TX', 'Active',
 false, NULL, NULL, NULL, NULL, NULL, NULL,
 '[]'::jsonb,
 'Older reefer. Thermo King needing compressor service (see case CS-3003).'),

-- --- PACIFIC COAST FREIGHT (Company 4) ---
('d0000021-0000-0000-0000-000000000021',
 'c0000004-0000-0000-0000-000000000004', 'Truck', 'T-701',
 'MNOPQ7654AB345678', 'Kenworth T680', 2023,
 'Rachel Kim', 'Company Owned', NULL, 'CA', 'Active',
 true, '10W-30 Full Synthetic', 87600, 30000, 62000,
 '2026-08-26T08:00:00Z', '2026-07-20T10:00:00Z',
 '[{"id":"comp-011","performedDate":"2026-03-01T00:00:00Z","expirationDate":"2027-03-01T00:00:00Z","notes":"Annual DOT — passed. CARB compliance verified","attachmentIds":[],"archived":false,"createdAt":"2026-03-01T00:00:00Z"}]'::jsonb,
 'Port drayage unit. CARB-compliant. Rachel handles Long Beach terminal runs.'),

('d0000022-0000-0000-0000-000000000022',
 'c0000004-0000-0000-0000-000000000004', 'Truck', 'T-702',
 'NOPQR6543BC789012', 'Freightliner Cascadia', 2020,
 'Daniel Park', 'Company Owned', NULL, 'CA', 'Active',
 true, '15W-40 Diesel', 312400, 25000, 290000,
 '2026-08-17T15:00:00Z', '2026-05-05T09:00:00Z',
 '[{"id":"comp-012","performedDate":"2025-12-10T00:00:00Z","expirationDate":"2026-12-10T00:00:00Z","notes":"DOT annual — passed. Tires due for replacement within 6 months","attachmentIds":[],"archived":false,"createdAt":"2025-12-10T00:00:00Z"}]'::jsonb,
 'High-mileage unit. Daniel reports a persistent coolant leak — monitoring.'),

('d0000023-0000-0000-0000-000000000023',
 'c0000004-0000-0000-0000-000000000004', 'Trailer', 'R-701',
 'OPQRS5432CD901234', 'Wabash DuraPlate', 2022,
 NULL, 'Company Owned', NULL, 'CA', 'Active',
 false, NULL, NULL, NULL, NULL, NULL, NULL,
 '[]'::jsonb,
 '53-ft dry van for intermodal. Frequently goes on chassis.'),

('d0000024-0000-0000-0000-000000000024',
 'c0000004-0000-0000-0000-000000000004', 'Trailer', 'R-702',
 'PQRST4321EF567890', 'Great Dane', 2019,
 NULL, 'Company Owned', NULL, 'CA', 'At Shop | Not Ready',
 false, NULL, NULL, NULL, NULL, NULL, NULL,
 '[]'::jsonb,
 'Dry van in shop for structural repair — floor panel replacement after forklift damage.')
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- SECTION 4: Shops
-- =============================================================================

INSERT INTO public.shops (id, name, address, state, city, phone, email, hourly_rate, discount_notes, internal_notes, status, services, is_pinned) VALUES
('bb000001-0000-0000-0000-000000000001',
 'Highway Heavy Truck Repair',
 '3200 Freeway Blvd, Columbus, OH 43204', 'OH', 'Columbus',
 '614-555-3001', 'dispatch@highwayheavy.com', 125.00,
 '10% discount on labor for fleets over 5 trucks. Mention account #MW-4421.',
 'Trust them for transmissions and differentials. Ask for Mike Sr.',
 'Preferred',
 '["Engine Diagnostics","Transmission","Brakes","Welding","DOT Inspection"]'::jsonb,
 true),

('bb000002-0000-0000-0000-000000000002',
 'Atlanta Mobile Diesel Service',
 '1850 Metropolitan Pkwy SW, Atlanta, GA 30315', 'GA', 'Atlanta',
 '404-555-3002', 'service@atlantamobilediesel.com', 150.00,
 'Mobile service premium — no shop rate discount but waived trip fee for 3+ units.',
 '24/7 roadside available. Best for breakdowns on I-75/I-85 corridor.',
 'Active',
 '["Mobile Repair","Engine Diagnostics","Tires","Brakes","Tow Service"]'::jsonb,
 false),

('bb000003-0000-0000-0000-000000000003',
 'Fort Worth Trailer & Truck Center',
 '4501 NE 28th St, Fort Worth, TX 76117', 'TX', 'Fort Worth',
 '817-555-3003', 'shop@fwtc.com', 110.00,
 'Flat rate $110/hr. 15% discount for pre-booked fleet work.',
 'Good for trailer work — specialize in reefer units. Weekend hours Sat 8-2.',
 'Preferred',
 '["Trailer Repair","Reefer Service","Welding","Electrical","DOT Inspection","Tires"]'::jsonb,
 true),

('bb000004-0000-0000-0000-000000000004',
 'West Coast Fleet Solutions',
 '2600 E 223rd St, Carson, CA 90745', 'CA', 'Carson',
 '310-555-3004', 'fleet@westcoastfleet.com', 145.00,
 'Negotiated rate for Pacific Coast Freight. Ask for Brian Okafor pre-approval.',
 'On-site at our Carson yard. Best for port prep and CARB compliance.',
 'Preferred',
 '["Engine Diagnostics","Oil Change","Brakes","DOT Inspection","Electrical","Mobile Repair"]'::jsonb,
 true),

('bb000005-0000-0000-0000-000000000005',
 'Loves Travel Stop — Columbus',
 '4255 Alum Creek Dr, Groveport, OH 43125', 'OH', 'Groveport',
 '614-555-3005', NULL, NULL,
 'National account billing. No cash discount.',
 'Roadside/after-hours only. For breakdowns when no shop is available.',
 'Active',
 '["Tires","DOT Inspection","Tow Service"]'::jsonb,
 false)
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- SECTION 5: Cases
-- =============================================================================
-- NOTE: agent_id uses sentinel placeholders (USER_A/B/C) that are replaced
-- by the auth user resolution block in Section 0.

INSERT INTO public.cases (id, case_number, company_id, vehicle_id, driver_name, category, issue_description, status_id, agent_id, address, responsible_party, resolution_method_id, operational_outcome_id, open_date, done_date, created_at) VALUES

-- CS-1001: Open — Engine issue on T-101 (Company 1)
('cc000001-0000-0000-0000-000000000001',
 'CS-1001',
 'c0000001-0000-0000-0000-000000000001',
 'd0000001-0000-0000-0000-000000000001',
 'James Rodriguez',
 'Engine',
 'Truck losing power on grades. Turbo boost pressure dropping below 22 psi. Driver reports black smoke under load. Possible turbo actuator or boost leak.',
 'in-progress',
 '00000000-0000-0000-0000-000000000001',
 'I-71 near mile marker 89, Columbus OH',
 'Company', 'efs', NULL,
 '2026-08-10T08:30:00Z', NULL, '2026-08-10T08:30:00Z'),

-- CS-1002: Done — Brake issue on T-104 (Company 1)
('cc000002-0000-0000-0000-000000000002',
 'CS-1002',
 'c0000001-0000-0000-0000-000000000001',
 'd0000004-0000-0000-0000-000000000004',
 'Kevin Hartley',
 'Brakes',
 'Front brake pads worn to 15%. DOT violation imminent if not addressed within 2 weeks. Air pressure holding but pads are thin.',
 'done',
 '00000000-0000-0000-0000-000000000001',
 NULL, 'Company', 'efs', 'planned-yard',
 '2026-07-25T10:00:00Z', '2026-08-02T14:00:00Z', '2026-07-25T10:00:00Z'),

-- CS-1003: Waiting — Transmission on T-103 (Company 1)
('cc000003-0000-0000-0000-000000000003',
 'CS-1003',
 'c0000001-0000-0000-0000-000000000001',
 'd0000003-0000-0000-0000-000000000003',
 'N/A — Unit offline',
 'Transmission',
 'Transmission slipping between 3rd and 4th gear. Hesitation on shifts, RPM flares. Unit towed to Highway Heavy Truck Repair. Waiting on parts — Fuller 10-speed rebuild kit on backorder.',
 'waiting',
 '00000000-0000-0000-0000-000000000002',
 'Highway Heavy Truck Repair, 3200 Freeway Blvd, Columbus OH',
 'Company', 'credit-card', NULL,
 '2026-08-05T09:00:00Z', NULL, '2026-08-05T09:00:00Z'),

-- CS-1004: New — Electrical on T-102 (Company 1)
('cc000004-0000-0000-0000-000000000004',
 'CS-1004',
 'c0000001-0000-0000-0000-000000000001',
 'd0000002-0000-0000-0000-000000000002',
 'Sarah Mitchell',
 'Electrical',
 'Intermittent ABS warning light. Occurs mostly during wet conditions. Trailer ABS connector may be corroded. Need diagnostic scan.',
 'new', NULL, NULL,
 'Company', NULL, NULL,
 '2026-08-26T07:15:00Z', NULL, '2026-08-26T07:15:00Z'),

-- CS-2001: Done — Tires on T-301 (Company 2)
('cc000005-0000-0000-0000-000000000005',
 'CS-2001',
 'c0000002-0000-0000-0000-000000000002',
 'd0000010-0000-0000-0000-000000000010',
 'Anthony Davis',
 'Tires',
 'Steer tires at 3/32 tread depth. DOT minimum. Both steer tires need replacement before next load. Driver near Atlanta terminal.',
 'done',
 '00000000-0000-0000-0000-000000000002',
 'Atlanta Mobile Diesel Service, 1850 Metropolitan Pkwy SW, Atlanta GA',
 'Company', 'fleetone', 'planned-yard',
 '2026-07-18T11:00:00Z', '2026-07-20T16:00:00Z', '2026-07-18T11:00:00Z'),

-- CS-2002: In Progress — HVAC on T-302 (Company 2)
('cc000006-0000-0000-0000-000000000006',
 'CS-2002',
 'c0000002-0000-0000-0000-000000000002',
 'd0000011-0000-0000-0000-000000000011',
 'Derrick Wilson',
 'HVAC',
 'AC compressor clutch cycling rapidly. Cabin temperature not dropping below 80F even on max. Refrigerant level was topped off 2 weeks ago — may be a deeper issue. Georgia heat makes this urgent.',
 'in-progress',
 '00000000-0000-0000-0000-000000000002',
 NULL, 'Company', 'efs', NULL,
 '2026-08-15T13:00:00Z', NULL, '2026-08-15T13:00:00Z'),

-- CS-2003: Done — PM on T-301 (Company 2)
('cc000007-0000-0000-0000-000000000007',
 'CS-2003',
 'c0000002-0000-0000-0000-000000000002',
 'd0000010-0000-0000-0000-000000000010',
 'Anthony Davis',
 'Preventive Maintenance',
 'Scheduled 100k service: oil/filter, fuel filters, coolant flush, air filter, belt inspection. Unit passed all checks.',
 'done',
 '00000000-0000-0000-0000-000000000002',
 NULL, 'Company', 'efs', 'planned-yard',
 '2026-06-28T08:00:00Z', '2026-07-01T12:00:00Z', '2026-06-28T08:00:00Z'),

-- CS-3001: In Progress — Steering on T-501 (Company 3)
('cc000008-0000-0000-0000-000000000008',
 'CS-3001',
 'c0000003-0000-0000-0000-000000000003',
 'd0000016-0000-0000-0000-000000000016',
 'Carlos Mendez',
 'Steering',
 'Excessive play in steering wheel — approximately 3 inches of free movement before truck responds. Wear indicator on steering box suggests rebuild needed. Carlos reports it worsened over last 500 miles.',
 'in-progress',
 '00000000-0000-0000-0000-000000000001',
 'Fort Worth Trailer & Truck Center, 4501 NE 28th St, Fort Worth TX',
 'Driver', 'efs', NULL,
 '2026-08-20T06:45:00Z', NULL, '2026-08-20T06:45:00Z'),

-- CS-3002: Done — Body/Frame on T-503 (Company 3)
('cc000009-0000-0000-0000-000000000009',
 'CS-3002',
 'c0000003-0000-0000-0000-000000000003',
 'd0000019-0000-0000-0000-000000000019',
 'Tony Nguyen',
 'Body/Frame',
 'Cracked fairing bracket on passenger side. Wind noise at highway speeds. Minor cosmetic but needs repair before lease inspection. Unit at yard.',
 'done',
 '00000000-0000-0000-0000-000000000001',
 NULL, 'Company', 'efs', 'planned-yard',
 '2026-07-10T09:00:00Z', '2026-07-15T11:00:00Z', '2026-07-10T09:00:00Z'),

-- CS-3003: New — Refrigeration on R-502 (Company 3)
('cc000010-0000-0000-0000-000000000010',
 'CS-3003',
 'c0000003-0000-0000-0000-000000000003',
 'd0000020-0000-0000-0000-000000000020',
 'Tony Nguyen',
 'Other',
 'Reefer unit R-502 compressor not maintaining set point of -10F. Unit fluctuating between -2F and +8F. Thermo King SLXi throwing fault code 061. Temperature-sensitive load at risk.',
 'new', NULL,
 'Fort Worth TX — awaiting tow to FWTC',
 'Warranty', 'dealer-warranty', NULL,
 '2026-08-26T05:30:00Z', NULL, '2026-08-26T05:30:00Z'),

-- CS-4001: Done — Engine on T-702 (Company 4)
('cc000011-0000-0000-0000-000000000011',
 'CS-4001',
 'c0000004-0000-0000-0000-000000000004',
 'd0000022-0000-0000-0000-000000000022',
 'Daniel Park',
 'Coolant',
 'Slow coolant leak from hose clamp on upper radiator. Loss of approximately 1 gallon per 500 miles. Topping off between loads. Clamped temporarily but needs proper hose replacement.',
 'done',
 '00000000-0000-0000-0000-000000000002',
 'West Coast Fleet Solutions, 2600 E 223rd St, Carson CA',
 'Company', 'efs', 'planned-yard',
 '2026-08-01T10:00:00Z', '2026-08-05T15:00:00Z', '2026-08-01T10:00:00Z'),

-- CS-4002: In Progress — Trailer floor on R-702 (Company 4)
('cc000012-0000-0000-0000-000000000012',
 'CS-4002',
 'c0000004-0000-0000-0000-000000000004',
 'd0000024-0000-0000-0000-000000000024',
 'N/A — Unit offline',
 'Trailer Specific',
 'Forklift puncture through trailer floor panel. 3-foot gash in aluminum flooring near rear door. Cargo currently unloaded. Full floor section replacement needed. Unit at Carson yard.',
 'in-progress',
 '00000000-0000-0000-0000-000000000001',
 'Carson yard — Bay 3',
 'Third Party', 'efs', NULL,
 '2026-08-12T07:00:00Z', NULL, '2026-08-12T07:00:00Z'),

-- CS-4003: Cancelled — Electrical on T-701 (Company 4)
('cc000013-0000-0000-0000-000000000013',
 'CS-4003',
 'c0000004-0000-0000-0000-000000000004',
 'd0000021-0000-0000-0000-000000000021',
 'Rachel Kim',
 'Electrical',
 'Marker lights on passenger side flickering. Initially thought wiring harness issue. Turned out to be loose ground — driver reseated connector and issue resolved itself.',
 'cancelled',
 '00000000-0000-0000-0000-000000000001',
 NULL, 'Driver', NULL, 'driver-fixed',
 '2026-08-08T14:00:00Z', '2026-08-08T16:00:00Z', '2026-08-08T14:00:00Z')
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- SECTION 6: Payments
-- =============================================================================

INSERT INTO public.payments (id, case_id, amount, method, original_amount, paid_amount, savings_amount, savings_reason, created_at) VALUES
('fa000001-0000-0000-0000-000000000001', 'cc000002-0000-0000-0000-000000000002', 485.00, 'EFS', 540.00, 485.00, 55.00, 'Negotiated 10% fleet discount at Highway Heavy', '2026-08-02T14:00:00Z'),
('fa000002-0000-0000-0000-000000000002', 'cc000005-0000-0000-0000-000000000005', 1340.00, 'Fleet One', 1340.00, 1340.00, 0.00, NULL, '2026-07-20T16:00:00Z'),
('fa000003-0000-0000-0000-000000000003', 'cc000007-0000-0000-0000-000000000007', 890.00, 'EFS', 975.00, 890.00, 85.00, 'Fleet discount + warranty-covered air filter', '2026-07-01T12:00:00Z'),
('fa000004-0000-0000-0000-000000000004', 'cc000009-0000-0000-0000-000000000009', 325.00, 'Credit Card', 375.00, 325.00, 50.00, 'Bundled with T-503 yard visit', '2026-07-15T11:00:00Z'),
('fa000005-0000-0000-0000-000000000005', 'cc000011-0000-0000-0000-000000000011', 210.00, 'EFS', 210.00, 210.00, 0.00, NULL, '2026-08-05T15:00:00Z'),
('fa000006-0000-0000-0000-000000000006', 'cc000013-0000-0000-0000-000000000013', 0.00, 'No Charge', NULL, NULL, NULL, NULL, '2026-08-08T16:00:00Z')
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- SECTION 7: Service Stops
-- =============================================================================

INSERT INTO public.service_stops (id, case_id, shop_name, address, phone, note, created_at) VALUES
('ee000001-0000-0000-0000-000000000001', 'cc000002-0000-0000-0000-000000000002', 'Highway Heavy Truck Repair', '3200 Freeway Blvd, Columbus, OH 43204', '614-555-3001', 'Both front brake pads replaced. Rotors resurfaced. Air system tested — all good.', '2026-07-28T10:00:00Z'),
('ee000002-0000-0000-0000-000000000002', 'cc000005-0000-0000-0000-000000000005', 'Atlanta Mobile Diesel Service', '1850 Metropolitan Pkwy SW, Atlanta, GA 30315', '404-555-3002', 'Mobile service at driver location. Both steer tires replaced with Bridgestone M726. Alignment checked — within spec.', '2026-07-19T14:00:00Z'),
('ee000003-0000-0000-0000-000000000003', 'cc000007-0000-0000-0000-000000000007', 'Atlanta Mobile Diesel Service', '1850 Metropolitan Pkwy SW, Atlanta, GA 30315', '404-555-3002', '100k service completed at yard. All filters replaced, coolant flushed, belts inspected.', '2026-06-29T09:00:00Z'),
('ee000004-0000-0000-0000-000000000004', 'cc000011-0000-0000-0000-000000000011', 'West Coast Fleet Solutions', '2600 E 223rd St, Carson, CA 90745', '310-555-3004', 'Upper radiator hose replaced, clamps upgraded to worm-drive. System pressure tested.', '2026-08-03T11:00:00Z'),
('ee000005-0000-0000-0000-000000000005', 'cc000012-0000-0000-0000-000000000012', 'West Coast Fleet Solutions', '2600 E 223rd St, Carson, CA 90745', '310-555-3004', 'Floor section ordered — 2 week lead time. Unit down until repair complete.', '2026-08-14T08:00:00Z')
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- SECTION 8: Case Shops (many-to-many)
-- =============================================================================

INSERT INTO public.case_shops (id, case_id, shop_id, shop_name_snapshot, shop_address_snapshot, shop_phone_snapshot, shop_email_snapshot, note, created_at) VALUES
('ca000001-0000-0000-0000-000000000000', 'cc000003-0000-0000-0000-000000000003', 'bb000001-0000-0000-0000-000000000001', 'Highway Heavy Truck Repair', '3200 Freeway Blvd, Columbus, OH 43204', '614-555-3001', 'dispatch@highwayheavy.com', 'Transmission rebuild. Parts ETA Aug 12. Shop estimate $6,200.', '2026-08-05T09:00:00Z'),
('ca000002-0000-0000-0000-000000000000', 'cc000008-0000-0000-0000-000000000008', 'bb000003-0000-0000-0000-000000000003', 'Fort Worth Trailer & Truck Center', '4501 NE 28th St, Fort Worth, TX 76117', '817-555-3003', 'shop@fwtc.com', 'Steering box rebuild. Appointment scheduled for Aug 22.', '2026-08-20T07:00:00Z'),
('ca000003-0000-0000-0000-000000000000', 'cc000012-0000-0000-0000-000000000012', 'bb000004-0000-0000-0000-000000000004', 'West Coast Fleet Solutions', '2600 E 223rd St, Carson, CA 90745', '310-555-3004', 'fleet@westcoastfleet.com', 'Floor panel replacement in progress. Bay 3.', '2026-08-12T07:00:00Z')
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- SECTION 9: Weekly Inspections
-- =============================================================================
-- Dynamic week calculation (6 weeks back from current week).
-- Dates are YYYY-MM-DD strings for consistent key matching.

DO $$
DECLARE
  v_monday date;
  v_week date[];
  i int;
BEGIN
  v_monday := date_trunc('week', current_date)::date;
  v_week := ARRAY[]::date[];

  FOR i IN REVERSE 5..0 LOOP
    v_week := array_append(v_week, (v_monday - (i * 7))::date);
  END LOOP;

  -- T-101: Done weeks 1-4, Needs Review week 5
  INSERT INTO public.weekly_inspections (id, vehicle_id, week_start, status_id, notes, completed_at, created_by) VALUES
    (gen_random_uuid(), 'd0000001-0000-0000-0000-000000000001', v_week[1], 'insp-done', 'All systems check good. Oil level normal.', (v_week[1]::date + interval '3 days')::timestamptz, '{"id":"00000000-0000-0000-0000-000000000001","displayName":"Fleet Admin","avatarUrl":null}'::jsonb),
    (gen_random_uuid(), 'd0000001-0000-0000-0000-000000000001', v_week[2], 'insp-done', 'Passed. Minor tire pressure adjustment.', (v_week[2]::date + interval '2 days')::timestamptz, '{"id":"00000000-0000-0000-0000-000000000001","displayName":"Fleet Admin","avatarUrl":null}'::jsonb),
    (gen_random_uuid(), 'd0000001-0000-0000-0000-000000000001', v_week[3], 'insp-done', 'Completed. All lights functional.', (v_week[3]::date + interval '1 day')::timestamptz, '{"id":"00000000-0000-0000-0000-000000000001","displayName":"Fleet Admin","avatarUrl":null}'::jsonb),
    (gen_random_uuid(), 'd0000001-0000-0000-0000-000000000001', v_week[4], 'insp-done', 'Clean inspection. Engine sounds normal.', (v_week[4]::date + interval '2 days')::timestamptz, '{"id":"00000000-0000-0000-0000-000000000001","displayName":"Fleet Admin","avatarUrl":null}'::jsonb),
    (gen_random_uuid(), 'd0000001-0000-0000-0000-000000000001', v_week[5], 'insp-review', 'Turbo boost issue noted — needs follow-up.', (v_week[5]::date + interval '3 days')::timestamptz, '{"id":"00000000-0000-0000-0000-000000000001","displayName":"Fleet Admin","avatarUrl":null}'::jsonb)
  ON CONFLICT (vehicle_id, week_start) DO NOTHING;

  -- T-102: Done weeks 1-3, Missed week 4, Done week 5
  INSERT INTO public.weekly_inspections (id, vehicle_id, week_start, status_id, notes, completed_at) VALUES
    (gen_random_uuid(), 'd0000002-0000-0000-0000-000000000002', v_week[1], 'insp-done', 'New unit. Everything excellent.', (v_week[1]::date + interval '1 day')::timestamptz),
    (gen_random_uuid(), 'd0000002-0000-0000-0000-000000000002', v_week[2], 'insp-done', 'Passed. No issues.', (v_week[2]::date + interval '2 days')::timestamptz),
    (gen_random_uuid(), 'd0000002-0000-0000-0000-000000000002', v_week[3], 'insp-done', 'Completed.', (v_week[3]::date + interval '1 day')::timestamptz),
    (gen_random_uuid(), 'd0000002-0000-0000-0000-000000000002', v_week[4], 'insp-missed', NULL, NULL),
    (gen_random_uuid(), 'd0000002-0000-0000-0000-000000000002', v_week[5], 'insp-done', 'Completed late. ABS issue noted.', (v_week[5]::date + interval '4 days')::timestamptz)
  ON CONFLICT (vehicle_id, week_start) DO NOTHING;

  -- T-104: Done all 5 weeks
  INSERT INTO public.weekly_inspections (id, vehicle_id, week_start, status_id, notes, completed_at) VALUES
    (gen_random_uuid(), 'd0000004-0000-0000-0000-000000000004', v_week[1], 'insp-done', 'All good. Brake pads recently replaced.', (v_week[1]::date + interval '2 days')::timestamptz),
    (gen_random_uuid(), 'd0000004-0000-0000-0000-000000000004', v_week[2], 'insp-done', 'Passed. Tire pressure checked.', (v_week[2]::date + interval '1 day')::timestamptz),
    (gen_random_uuid(), 'd0000004-0000-0000-0000-000000000004', v_week[3], 'insp-done', 'Clean inspection.', (v_week[3]::date + interval '2 days')::timestamptz),
    (gen_random_uuid(), 'd0000004-0000-0000-0000-000000000004', v_week[4], 'insp-done', 'All lights and signals functional.', (v_week[4]::date + interval '1 day')::timestamptz),
    (gen_random_uuid(), 'd0000004-0000-0000-0000-000000000004', v_week[5], 'insp-done', 'Passed. Driver reports smooth operation.', (v_week[5]::date + interval '1 day')::timestamptz)
  ON CONFLICT (vehicle_id, week_start) DO NOTHING;

  -- T-301: Done weeks 1-2, Missed week 3, Done weeks 4-5
  INSERT INTO public.weekly_inspections (id, vehicle_id, week_start, status_id, notes, completed_at) VALUES
    (gen_random_uuid(), 'd0000010-0000-0000-0000-000000000010', v_week[1], 'insp-done', 'PM service completed. All filters replaced.', (v_week[1]::date + interval '3 days')::timestamptz),
    (gen_random_uuid(), 'd0000010-0000-0000-0000-000000000010', v_week[2], 'insp-done', 'Good condition.', (v_week[2]::date + interval '2 days')::timestamptz),
    (gen_random_uuid(), 'd0000010-0000-0000-0000-000000000010', v_week[3], 'insp-missed', NULL, NULL),
    (gen_random_uuid(), 'd0000010-0000-0000-0000-000000000010', v_week[4], 'insp-done', 'Back on track. Tires good.', (v_week[4]::date + interval '2 days')::timestamptz),
    (gen_random_uuid(), 'd0000010-0000-0000-0000-000000000010', v_week[5], 'insp-done', 'Passed.', (v_week[5]::date + interval '1 day')::timestamptz)
  ON CONFLICT (vehicle_id, week_start) DO NOTHING;

  -- T-501: Done weeks 1-3, Missed week 4, Needs Review current
  INSERT INTO public.weekly_inspections (id, vehicle_id, week_start, status_id, notes, completed_at) VALUES
    (gen_random_uuid(), 'd0000016-0000-0000-0000-000000000016', v_week[1], 'insp-done', 'Owner-operator self-inspection passed.', (v_week[1]::date + interval '2 days')::timestamptz),
    (gen_random_uuid(), 'd0000016-0000-0000-0000-000000000016', v_week[2], 'insp-done', 'Good. Steering play increasing slightly.', (v_week[2]::date + interval '3 days')::timestamptz),
    (gen_random_uuid(), 'd0000016-0000-0000-0000-000000000016', v_week[3], 'insp-done', 'Passed but flagged steering for monitoring.', (v_week[3]::date + interval '1 day')::timestamptz),
    (gen_random_uuid(), 'd0000016-0000-0000-0000-000000000016', v_week[4], 'insp-missed', NULL, NULL),
    (gen_random_uuid(), 'd0000016-0000-0000-0000-000000000016', v_week[5], 'insp-review', 'Steering issue worsening. Needs repair.', (v_week[5]::date + interval '1 day')::timestamptz)
  ON CONFLICT (vehicle_id, week_start) DO NOTHING;

  -- T-701: Done all 5 weeks
  INSERT INTO public.weekly_inspections (id, vehicle_id, week_start, status_id, notes, completed_at) VALUES
    (gen_random_uuid(), 'd0000021-0000-0000-0000-000000000021', v_week[1], 'insp-done', 'Port drayage unit. All systems go.', (v_week[1]::date + interval '1 day')::timestamptz),
    (gen_random_uuid(), 'd0000021-0000-0000-0000-000000000021', v_week[2], 'insp-done', 'Passed. CARB sticker intact.', (v_week[2]::date + interval '2 days')::timestamptz),
    (gen_random_uuid(), 'd0000021-0000-0000-0000-000000000021', v_week[3], 'insp-done', 'All good.', (v_week[3]::date + interval '1 day')::timestamptz),
    (gen_random_uuid(), 'd0000021-0000-0000-0000-000000000021', v_week[4], 'insp-done', 'Passed. Tire tread deep.', (v_week[4]::date + interval '1 day')::timestamptz),
    (gen_random_uuid(), 'd0000021-0000-0000-0000-000000000021', v_week[5], 'insp-done', 'Completed. Marker light issue resolved.', (v_week[5]::date + interval '2 days')::timestamptz)
  ON CONFLICT (vehicle_id, week_start) DO NOTHING;

END $$;


-- =============================================================================
-- SECTION 10: Activity Logs (Case Chat History)
-- =============================================================================

INSERT INTO public.activity_logs (id, case_id, type, message, metadata, created_at, actor_id, actor_snapshot) VALUES
('a1000001-0000-0000-0000-000000000001', 'cc000001-0000-0000-0000-000000000001', 'created', 'Case CS-1001 created. Engine power loss reported by driver James Rodriguez.', NULL, '2026-08-10T08:30:00Z', '00000000-0000-0000-0000-000000000001', '{"displayName":"Fleet Admin","avatarUrl":null}'::jsonb),
('a1000002-0000-0000-0000-000000000002', 'cc000001-0000-0000-0000-000000000001', 'note', 'Spoke with James. Truck losing power on grades for about a week. Black smoke under heavy load. Boost gauge reads low.', NULL, '2026-08-10T09:15:00Z', '00000000-0000-0000-0000-000000000001', '{"displayName":"Fleet Admin","avatarUrl":null}'::jsonb),
('a1000003-0000-0000-0000-000000000003', 'cc000001-0000-0000-0000-000000000001', 'status_change', 'Status changed to In Progress.', '{"from":"New","to":"In Progress"}', '2026-08-10T10:00:00Z', '00000000-0000-0000-0000-000000000001', '{"displayName":"Fleet Admin","avatarUrl":null}'::jsonb),
('a1000004-0000-0000-0000-000000000004', 'cc000001-0000-0000-0000-000000000001', 'note', 'Scheduled diagnostic at Highway Heavy for Aug 12. Need to verify boost pressure and check turbo actuator vacuum lines.', NULL, '2026-08-11T14:00:00Z', '00000000-0000-0000-0000-000000000001', '{"displayName":"Fleet Admin","avatarUrl":null}'::jsonb),
('a1000005-0000-0000-0000-000000000005', 'cc000001-0000-0000-0000-000000000001', 'note', 'Diagnostic complete. Shop confirmed actuator vacuum line cracked. Turbo actuator needs replacement. Parts on order — ETA 3-5 days.', NULL, '2026-08-13T16:00:00Z', '00000000-0000-0000-0000-000000000002', '{"displayName":"Support Agent","avatarUrl":null}'::jsonb),
('a1000006-0000-0000-0000-000000000006', 'cc000003-0000-0000-0000-000000000003', 'created', 'Case CS-1003 created. Transmission slipping on T-103.', NULL, '2026-08-05T09:00:00Z', '00000000-0000-0000-0000-000000000002', '{"displayName":"Support Agent","avatarUrl":null}'::jsonb),
('a1000007-0000-0000-0000-000000000007', 'cc000003-0000-0000-0000-000000000003', 'note', 'Unit towed to Highway Heavy. Full diagnostic confirms internal gear wear on 3rd/4th synchro. Fuller 10-speed rebuild needed.', NULL, '2026-08-06T14:00:00Z', '00000000-0000-0000-0000-000000000002', '{"displayName":"Support Agent","avatarUrl":null}'::jsonb),
('a1000008-0000-0000-0000-000000000008', 'cc000003-0000-0000-0000-000000000003', 'status_change', 'Status changed to Waiting. Parts on backorder.', '{"from":"In Progress","to":"Waiting"}', '2026-08-08T10:00:00Z', '00000000-0000-0000-0000-000000000002', '{"displayName":"Support Agent","avatarUrl":null}'::jsonb),
('a1000009-0000-0000-0000-000000000009', 'cc000005-0000-0000-0000-000000000005', 'created', 'Case CS-2001 created. Steer tires on T-301 at DOT minimum.', NULL, '2026-07-18T11:00:00Z', '00000000-0000-0000-0000-000000000002', '{"displayName":"Support Agent","avatarUrl":null}'::jsonb),
('a1000010-0000-0000-0000-000000000010', 'cc000005-0000-0000-0000-000000000005', 'note', 'Mobile service dispatched. Anthony Davis at Atlanta terminal, pull into lot B for service.', NULL, '2026-07-19T08:00:00Z', '00000000-0000-0000-0000-000000000002', '{"displayName":"Support Agent","avatarUrl":null}'::jsonb),
('a1000011-0000-0000-0000-000000000011', 'cc000005-0000-0000-0000-000000000005', 'payment', 'Payment recorded: $1,340.00 via Fleet One. Bridgestone M726 steer tires x2.', NULL, '2026-07-20T16:00:00Z', '00000000-0000-0000-0000-000000000002', '{"displayName":"Support Agent","avatarUrl":null}'::jsonb),
('a1000012-0000-0000-0000-000000000012', 'cc000008-0000-0000-0000-000000000008', 'created', 'Case CS-3001 created. Excessive steering play on T-501. Carlos reports it worsening.', NULL, '2026-08-20T06:45:00Z', '00000000-0000-0000-0000-000000000001', '{"displayName":"Fleet Admin","avatarUrl":null}'::jsonb),
('a1000013-0000-0000-0000-000000000013', 'cc000008-0000-0000-0000-000000000008', 'note', 'Unit directed to FWTC. Carlos to drop off at end of his current load. Appointment set for Aug 22.', NULL, '2026-08-20T10:00:00Z', '00000000-0000-0000-0000-000000000001', '{"displayName":"Fleet Admin","avatarUrl":null}'::jsonb),
('a1000014-0000-0000-0000-000000000014', 'cc000012-0000-0000-0000-000000000012', 'created', 'Case CS-4002 created. Forklift damage to R-702 floor. Unit out of service.', NULL, '2026-08-12T07:00:00Z', '00000000-0000-0000-0000-000000000001', '{"displayName":"Fleet Admin","avatarUrl":null}'::jsonb),
('a1000015-0000-0000-0000-000000000015', 'cc000012-0000-0000-0000-000000000012', 'note', 'West Coast Fleet Solutions confirmed 2-week lead time for aluminum floor panel. Bay 3 reserved.', NULL, '2026-08-12T11:00:00Z', '00000000-0000-0000-0000-000000000001', '{"displayName":"Fleet Admin","avatarUrl":null}'::jsonb)
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- SECTION 11: Vehicle Events (Audit History)
-- =============================================================================

INSERT INTO public.vehicle_events (id, vehicle_id, action, field, previous_value, new_value, metadata, created_at) VALUES
('ea000001-0000-0000-0000-000000000001', 'd0000001-0000-0000-0000-000000000001', 'mileage.updated', 'currentMileage', '282000', '287450', '{"unit":"miles"}'::jsonb, '2026-08-20T10:00:00Z'),
('ea000002-0000-0000-0000-000000000002', 'd0000001-0000-0000-0000-000000000001', 'oil_change.logged', 'lastOilChangeMileage', '242000', '265000', '{"oilType":"15W-40 Diesel","interval":25000}'::jsonb, '2026-05-15T14:30:00Z'),
('ea000003-0000-0000-0000-000000000003', 'd0000004-0000-0000-0000-000000000004', 'mileage.updated', 'currentMileage', '528000', '534200', '{"unit":"miles"}'::jsonb, '2026-08-18T16:00:00Z'),
('ea000004-0000-0000-0000-000000000004', 'd0000004-0000-0000-0000-000000000004', 'oil_change.logged', 'lastOilChangeMileage', '490000', '515000', '{"oilType":"15W-40 Diesel","interval":25000}'::jsonb, '2026-04-22T10:00:00Z'),
('ea000005-0000-0000-0000-000000000005', 'd0000003-0000-0000-0000-000000000003', 'maintenance.enabled', 'maintenanceEnabled', 'false', 'true', '{}'::jsonb, '2026-01-15T09:00:00Z'),
('ea000006-0000-0000-0000-000000000006', 'd0000002-0000-0000-0000-000000000002', 'vehicle.created', NULL, NULL, NULL, '{"unitNumber":"T-102","model":"Volvo VNL","year":2024}'::jsonb, '2026-01-10T08:00:00Z'),
('ea000007-0000-0000-0000-000000000007', 'd0000010-0000-0000-0000-000000000010', 'oil_change.logged', 'lastOilChangeMileage', '65000', '90000', '{"oilType":"15W-40 Diesel","interval":25000}'::jsonb, '2026-07-10T10:00:00Z'),
('ea000008-0000-0000-0000-000000000008', 'd0000010-0000-0000-0000-000000000010', 'mileage.updated', 'currentMileage', '105000', '112400', '{"unit":"miles"}'::jsonb, '2026-08-21T07:00:00Z'),
('ea000009-0000-0000-0000-000000000009', 'd0000021-0000-0000-0000-000000000021', 'mileage.updated', 'currentMileage', '80000', '87600', '{"unit":"miles"}'::jsonb, '2026-08-26T08:00:00Z'),
('ea000010-0000-0000-0000-000000000010', 'd0000021-0000-0000-0000-000000000021', 'compliance.renewed', 'complianceInspections', 'expired', 'valid', '{"performedDate":"2026-03-01","expirationDate":"2027-03-01","notes":"Annual DOT — passed"}'::jsonb, '2026-03-01T00:00:00Z')
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- SECTION 12: Activity Events (System-wide Audit)
-- =============================================================================

INSERT INTO public.activity_events (id, action, entity_type, entity_id, metadata, created_at) VALUES
('ae000001-0000-0000-0000-000000000001', 'company.created', 'company', 'c0000001-0000-0000-0000-000000000001', '{"name":"Midwest Express Hauling"}'::jsonb, '2026-01-15T10:00:00Z'),
('ae000002-0000-0000-0000-000000000002', 'company.created', 'company', 'c0000002-0000-0000-0000-000000000002', '{"name":"Southeastern Logistics Group"}'::jsonb, '2026-01-15T10:05:00Z'),
('ae000003-0000-0000-0000-000000000003', 'company.created', 'company', 'c0000003-0000-0000-0000-000000000003', '{"name":"Great Plains Transportation"}'::jsonb, '2026-01-15T10:10:00Z'),
('ae000004-0000-0000-0000-000000000004', 'company.created', 'company', 'c0000004-0000-0000-0000-000000000004', '{"name":"Pacific Coast Freight"}'::jsonb, '2026-01-15T10:15:00Z'),
('ae000005-0000-0000-0000-000000000005', 'vehicle.created', 'vehicle', 'd0000001-0000-0000-0000-000000000001', '{"unit":"T-101","type":"Truck"}'::jsonb, '2026-01-20T08:00:00Z')
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- SECTION 13: Shifts (Agent Schedules)
-- =============================================================================
-- Shifts reference sentinel placeholder UUIDs which are replaced by
-- Section 0's auth user resolution block.

INSERT INTO public.shifts (id, agent_id, day, start_time, end_time) VALUES
-- USER_A: Mon-Fri 8am-5pm (fleet admin)
('5f001000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000001', 'mon', '08:00', '17:00'),
('5f002000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000001', 'tue', '08:00', '17:00'),
('5f003000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000001', 'wed', '08:00', '17:00'),
('5f004000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000001', 'thu', '08:00', '17:00'),
('5f005000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000001', 'fri', '08:00', '17:00'),
-- USER_B: Mon-Sat 7am-3pm (support agent)
('5f006000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000002', 'mon', '07:00', '15:00'),
('5f007000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000002', 'tue', '07:00', '15:00'),
('5f008000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000002', 'wed', '07:00', '15:00'),
('5f009000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000002', 'thu', '07:00', '15:00'),
('5f010000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000002', 'fri', '07:00', '15:00'),
('5f011000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000002', 'sat', '08:00', '12:00'),
-- USER_C: Mon-Fri 9am-6pm (afternoon coverage)
('5f012000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000003', 'mon', '09:00', '18:00'),
('5f013000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000003', 'tue', '09:00', '18:00'),
('5f014000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000003', 'wed', '09:00', '18:00'),
('5f015000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000003', 'thu', '09:00', '18:00'),
('5f016000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000003', 'fri', '09:00', '18:00')
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- SECTION 14: Company Branding
-- =============================================================================

INSERT INTO public.company_branding (id, name)
VALUES ('00000000-0000-0000-0000-000000000001', 'FleetOps')
ON CONFLICT (id) DO NOTHING;


-- =============================================================================
-- SECTION 15: Auth User Resolution
-- =============================================================================
-- This block runs AFTER all data inserts. It queries auth.users to discover
-- the real registered user UUIDs, then replaces the sentinel placeholder
-- UUIDs (00000000-0000-0000-0000-000000000001/2/3) used in the seed data.
--
-- Requires service_role privileges (SQL Editor).
-- If no auth users exist, placeholders remain harmless (no agents shown).
-- =============================================================================

DO $$
DECLARE
  v_user_a uuid;
  v_user_b uuid;
  v_user_c uuid;
  v_user_a_name text;
  v_user_b_name text;
  v_user_c_name text;
  v_user_count int;
BEGIN
  SELECT count(*) INTO v_user_count FROM auth.users;

  IF v_user_count = 0 THEN
    RAISE NOTICE 'No auth users found. Placeholder UUIDs remain. Create accounts via the app UI, then re-run this seed.';
    RETURN;
  END IF;

  -- Fetch the first 3 users ordered by account creation (oldest first)
  SELECT u.id, COALESCE(p.display_name, u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1))
    INTO v_user_a, v_user_a_name
    FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id
    ORDER BY u.created_at ASC LIMIT 1;

  SELECT u.id, COALESCE(p.display_name, u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1))
    INTO v_user_b, v_user_b_name
    FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id
    ORDER BY u.created_at ASC OFFSET 1 LIMIT 1;

  SELECT u.id, COALESCE(p.display_name, u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1))
    INTO v_user_c, v_user_c_name
    FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id
    ORDER BY u.created_at ASC OFFSET 2 LIMIT 1;

  RAISE NOTICE 'Resolved auth users:';
  IF v_user_a IS NOT NULL THEN RAISE NOTICE '  USER_A (admin): % - %', v_user_a, v_user_a_name; END IF;
  IF v_user_b IS NOT NULL THEN RAISE NOTICE '  USER_B:         % - %', v_user_b, v_user_b_name; END IF;
  IF v_user_c IS NOT NULL THEN RAISE NOTICE '  USER_C:         % - %', v_user_c, v_user_c_name; END IF;

  -- Replace placeholder UUIDs in cases, shifts, activity_logs, weekly_inspections
  IF v_user_a IS NOT NULL THEN
    UPDATE public.cases SET agent_id = v_user_a WHERE agent_id = '00000000-0000-0000-0000-000000000001';
    UPDATE public.shifts SET agent_id = v_user_a WHERE agent_id = '00000000-0000-0000-0000-000000000001';
    UPDATE public.activity_logs SET actor_id = v_user_a,
      actor_snapshot = jsonb_build_object('displayName', v_user_a_name, 'avatarUrl', null, 'email', null)
      WHERE actor_id = '00000000-0000-0000-0000-000000000001';
    UPDATE public.weekly_inspections
      SET created_by = jsonb_build_object('id', v_user_a, 'displayName', v_user_a_name, 'avatarUrl', null)
      WHERE created_by->>'id' = '00000000-0000-0000-0000-000000000001';
    RAISE NOTICE '  USER_A placeholders replaced';
  END IF;

  IF v_user_b IS NOT NULL THEN
    UPDATE public.cases SET agent_id = v_user_b WHERE agent_id = '00000000-0000-0000-0000-000000000002';
    UPDATE public.shifts SET agent_id = v_user_b WHERE agent_id = '00000000-0000-0000-0000-000000000002';
    UPDATE public.activity_logs SET actor_id = v_user_b,
      actor_snapshot = jsonb_build_object('displayName', v_user_b_name, 'avatarUrl', null, 'email', null)
      WHERE actor_id = '00000000-0000-0000-0000-000000000002';
    UPDATE public.weekly_inspections
      SET created_by = jsonb_build_object('id', v_user_b, 'displayName', v_user_b_name, 'avatarUrl', null)
      WHERE created_by->>'id' = '00000000-0000-0000-0000-000000000002';
    RAISE NOTICE '  USER_B placeholders replaced';
  END IF;

  IF v_user_c IS NOT NULL THEN
    UPDATE public.shifts SET agent_id = v_user_c WHERE agent_id = '00000000-0000-0000-0000-000000000003';
    RAISE NOTICE '  USER_C placeholders replaced';
  END IF;

  -- Ensure roles: first = admin, rest = worker (matches migration backfill)
  IF v_user_a IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (v_user_a, 'admin'::public.app_role) ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  IF v_user_b IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (v_user_b, 'worker'::public.app_role) ON CONFLICT (user_id, role) DO NOTHING;
    INSERT INTO public.user_roles (user_id, role) VALUES (v_user_b, 'admin'::public.app_role) ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  IF v_user_c IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (v_user_c, 'worker'::public.app_role) ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  -- Ensure profiles are marked onboarded
  IF v_user_a IS NOT NULL THEN UPDATE public.profiles SET onboarded = true WHERE id = v_user_a AND onboarded = false; END IF;
  IF v_user_b IS NOT NULL THEN UPDATE public.profiles SET onboarded = true WHERE id = v_user_b AND onboarded = false; END IF;
  IF v_user_c IS NOT NULL THEN UPDATE public.profiles SET onboarded = true WHERE id = v_user_c AND onboarded = false; END IF;

  RAISE NOTICE 'Auth user resolution complete.';
END $$;


-- =============================================================================
-- SEED COMPLETE
-- =============================================================================
-- Summary:
--   4 companies, 24 vehicles, 13 cases, 6 payments, 5 shops
--   5 service stops, 3 case-shops, 30 weekly inspections
--   15 activity logs, 10 vehicle events, 5 activity events
--   16 shift entries, all lookup/config tables
--
-- Auth user resolution happens in Section 15 at the end of this script.
-- If no auth users exist yet, placeholder UUIDs remain harmless (no agents shown).
-- Create accounts via the app UI, then re-run this seed to resolve them.
