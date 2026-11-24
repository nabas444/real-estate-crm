# CARS MODULE: Implementation Plan (Single-Agency CRM)

> **Audience:** Antigravity (AI coding agent). Read this whole file before writing code.
> **Goal:** Add a complete **car sales** vertical to the existing single-agency Real Estate CRM (NATSTONE HOMES, `tenant_id = config.agencyId = 1`) with:
> 1. a dedicated **admin management module**,
> 2. a dedicated, polished **public Cars marketplace** (`/cars/*`) that is completely separate from the real-estate home page,
> 3. a **powerful search experience** for buyers,
> 4. **tasteful animations** and rich vehicle detail pages.
>
> Real estate features must keep working exactly as they do today.

---

## 0. Golden Rules (do not break these)

1. **No regressions.** Properties, projects, leads, deals, finance, client portal, team/roles, Website Editor, and the real-estate home page (`Portal.jsx`) must behave exactly as before.
2. **Additive, idempotent migrations only.** Use `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, guarded constraint changes. No `DROP` of existing data. Register the new migration in `server/src/scripts/migrations/migrate.js` (the pipeline that runs at startup).
3. **Single agency.** All new tables get `tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1`. All queries filter by `req.tenantId` / `config.agencyId` just like `routes/properties.js`. No multi-tenant UI, plans, or marketplace concepts.
4. **Mirror existing patterns** instead of inventing new ones: `routes/properties.js` (CRUD, validation, activity logging), `files` table + `FileUploader.jsx` (images/documents), `slug` + `ref_code`, `requirePermission`, `logActivity`, `ResponsiveImage.jsx`, `Compare.jsx`, `AnimatedCounter.jsx`, `LeafletMap.jsx`, `SEO.jsx`, i18n files (en/am/ar/fr/om), `saved_searches`, `favorites`/`client_favorites`, `appointments`, `deals`, `leads`, `transactions`, `notifications`.
5. **Keep the home page clean.** The real-estate home (`/`) gets only one small, optional "Cars" entry point (see §6.1). The cars marketplace lives under `/cars/*` with its own layout, hero, and sections.
6. **Isolation by namespace.** Cars code lives in its own folders/files (see §3). Do not bloat `public.js`, `Properties.jsx`, or `Portal.jsx`.
7. **Feature flag.** The whole module is controlled by a setting `modules.cars_enabled` (default **false** until the admin turns it on in Settings). When disabled: admin nav hidden, `/cars/*` shows the 404 page, `/api/public/vehicles*` returns 404.
8. **No new heavy dependencies** without asking (no animation libraries; use CSS + `IntersectionObserver`). Small utilities are fine if justified in the final report.
9. Never read, print, or modify real `.env` files. Do not commit secrets.
10. Work in phases (§12). After each phase: `npm run build` (client) passes, server boots, existing tests still pass. Commit per phase on a new branch `feature/cars-module`.
11. Run `npm run db:backup` in `/server` before the first migration.

---

## 1. Market Notes (configurable, verify wording with local staff)

The agency operates in **Ethiopia**. Make these first-class but **configurable**, not hard-coded:

| Topic | Requirement |
|---|---|
| Currency | Default **ETB**. Reuse existing currency settings/exchange rates and `CurrencyConverterWidget`. Optional USD display. |
| Contact channels | Prominent **Call**, **WhatsApp**, **Telegram** buttons on every vehicle (Telegram is widely used). |
| Languages | English, Amharic, Afaan Oromo, Arabic, French via existing i18n. All new UI strings must be added to every locale file (English fallback is acceptable for untranslated strings, but keys must exist). |
| Duty status | Field `duty_status`: `tax_paid`, `duty_free`, `bonded`, `not_applicable`. This is a major buying factor in this market; make it a filter and a visible badge. |
| Ownership paperwork | Track ownership book status (local term: **Libre**) and annual inspection sticker validity (local term: **Bolo**) as fields and as private documents. Label text editable via i18n. |
| Plate / region | Free-text `plate_number` (private by default) plus optional `plate_region`. Do not enforce a strict format. |
| Fuel / EV | Support `electric`, `plug_in_hybrid`, `hybrid`, `petrol`, `diesel`. Add EV-specific fields (battery kWh, range km, charge type). EVs are a growing share of listings, so give EV its own filter chip. |
| Steering | `lhd` / `rhd` filter (imports vary). |
| Condition | `new`, `used`, `certified` (inspected by us). Optional `origin`: `local`, `imported`. |

---

## 2. Feature Scope

### 2.1 Admin modules (staff-facing)

| # | Module | Purpose |
|---|---|---|
| A1 | **Vehicle Inventory** | Table + Kanban (by status) + filters, bulk actions (publish/unpublish, feature, change status, assign agent), CSV export. |
| A2 | **Vehicle Form** (create/edit) | Multi-step form: Basics → Specs → Pricing → Features → Media → Documents → Publishing. Draft auto-save. |
| A3 | **Vehicle Detail (admin)** | Full record: media, specs, price history, expenses, margin, inspection, documents, linked leads/test drives/deals, activity timeline. |
| A4 | **Catalog** | Manage makes, models, trims/body types, and the master **Features/Options list** (with categories and icons). |
| A5 | **Inquiries & Leads** | Car leads reuse `leads` (new `interest_type = 'vehicle'`) with a car-specific view (interested vehicle, budget, trade-in, financing interest). |
| A6 | **Test Drives** | Calendar + list using `appointments` (new type `test_drive`) with status, assigned agent, driver-license-checked flag, reminders. |
| A7 | **Car Deals pipeline** | Kanban: Inquiry → Test Drive → Negotiation → Deposit Received → Paperwork → Paid → Delivered (+ Lost). Linked to a vehicle and a client. |
| A8 | **Acquisition & Consignment** | Track how stock was acquired: `owned`, `consignment` (owner is a client, with agreed commission), `trade_in`. Trade-in requests from the public form land here. |
| A9 | **Reconditioning & Expenses** | Per-vehicle costs (purchase, transport, customs, repair, detailing, parts, marketing) → **gross margin** per vehicle. |
| A10 | **Inspection Reports** | Structured checklist (exterior, interior, engine, transmission, suspension, brakes, tires, electrics, AC, test-drive notes) with score; optional public summary on the listing. |
| A11 | **Finance Partners** | Banks/leasing partners (name, logo, min down payment %, max term, indicative rate) that power the public **loan calculator**. |
| A12 | **Cars Reports & Dashboard widgets** | Inventory by status, **stock aging** (0-30/31-60/61-90/90+ days), average days-to-sell, margin per vehicle/make, sales by agent, lead source, funnel (inquiry → test drive → sale), most viewed, stale-stock/price-drop suggestions. |
| A13 | **Cars Landing Page Editor** | New tab in the existing Website Editor to edit the `/cars` landing content (hero text/image, featured brands, trust badges, FAQ, showroom address/hours, WhatsApp/Telegram numbers). |
| A14 | **Settings → Cars** | Enable module, default currency, mileage unit (km/mi), listing expiry days, watermark toggle for photos, public visibility toggles (show VIN? show inspection score? show plate? default off). |

### 2.2 Public modules (buyer-facing, under `/cars/*`)

| # | Page | Route |
|---|---|---|
| P1 | **Cars Landing** | `/cars` |
| P2 | **Search results** | `/cars/search` (all filters in the query string) |
| P3 | **Browse by brand** | `/cars/brand/:makeSlug` and `/cars/brand/:makeSlug/:modelSlug` |
| P4 | **Browse by body type** | `/cars/body/:bodyType` (suv, sedan, hatchback, pickup, van, coupe, wagon, minibus…) |
| P5 | **Vehicle detail** | `/cars/:slug` |
| P6 | **Compare** | `/cars/compare` (up to 4 vehicles; reuse `Compare.jsx` patterns) |
| P7 | **Finance calculator** | `/cars/finance` (also embedded on detail pages) |
| P8 | **Sell / Trade-in your car** | `/cars/sell` (valuation request form with photo upload) |
| P9 | **Favorites & saved searches** | integrate with existing client portal + `saved_searches` |
| P10 | **Book a test drive / Make an offer / Reserve** | modals/forms from detail page |

---

## 3. Code Organization (create these, keep cars isolated)

```
server/src/
  routes/vehicles.js                 # admin CRUD + sub-resources (auth required)
  routes/vehicleCatalog.js           # makes/models/features/finance partners
  routes/publicVehicles.js           # public API (no auth), mounted at /api/public/vehicles
  services/vehicleSearchService.js   # query builder, facets, suggestions
  services/vehicleService.js         # slug/stock_no generation, price history, margin calc, sold flow
  jobs/vehicleAlerts.js              # saved-search alerts for vehicles (or extend the existing notifier)
  scripts/migrations/migrate-vehicles.js
  scripts/seeds/seed-vehicle-catalog.js   # popular makes/models/features (idempotent)

client/src/
  pages/vehicles/                    # ADMIN: VehicleInventory.jsx, VehicleForm.jsx, VehicleDetail.jsx,
                                     #   VehicleCatalog.jsx, TestDrives.jsx, CarDeals.jsx, TradeIns.jsx,
                                     #   CarReports.jsx, FinancePartners.jsx, CarsSettings.jsx
  pages/cars/                        # PUBLIC: CarsLanding.jsx, CarsSearch.jsx, CarsBrand.jsx,
                                     #   CarDetail.jsx, CarsCompare.jsx, CarsFinance.jsx, CarsSell.jsx
  components/cars/                   # CarCard.jsx, CarFilters.jsx, CarGallery.jsx, SpecGrid.jsx,
                                     #   FeaturePills.jsx, InspectionSummary.jsx, FinanceCalculator.jsx,
                                     #   TestDriveModal.jsx, MakeOfferModal.jsx, CarsHeader.jsx, CarsFooter.jsx,
                                     #   ModuleSwitcher.jsx, Reveal.jsx, SkeletonCard.jsx
  styles/cars.css                    # scoped variables + animations (class prefix .cars-)
```

Register routes in `server/src/index.js` and `client/src/App.jsx` (lazy-loaded pages, like the existing ones). Public cars pages are **lazy chunks** so they never slow the real-estate home.

---

## 4. Database Design

> Inspect `server/src/schema.sql` and the migration files first. Match naming/trigger conventions (`set_updated_at()` trigger, `tenant_id` default 1, indexes). The SQL below is a **design sketch**; refine types and constraints as needed.

### 4.1 Core tables

```sql
-- Makes & models
vehicle_makes   (id, tenant_id, name, slug UNIQUE per tenant, logo_url, sort_order, active, created_at)
vehicle_models  (id, tenant_id, make_id -> vehicle_makes ON DELETE CASCADE, name, slug, default_body_type, active)

-- Master features/options list (safety, comfort, tech, exterior, performance)
vehicle_feature_catalog (id, tenant_id, key, label, category, icon, sort_order, active)

-- The vehicle
vehicles (
  id, tenant_id,
  stock_no TEXT,                    -- e.g. CAR-000123, unique per tenant (like properties.ref_code)
  slug TEXT,                        -- seo slug: 2018-toyota-vitz-addis-ababa-123
  vin TEXT, plate_number TEXT, plate_region TEXT,
  make_id, model_id, trim TEXT, year INTEGER,
  body_type TEXT, condition TEXT CHECK (condition IN ('new','used','certified')),
  origin TEXT,                      -- local | imported
  mileage_km INTEGER,
  fuel_type TEXT, transmission TEXT, drivetrain TEXT,
  engine_cc INTEGER, power_hp INTEGER,
  battery_kwh NUMERIC, range_km INTEGER, charge_type TEXT,   -- EV fields
  seats INTEGER, doors INTEGER, steering TEXT,               -- lhd | rhd
  color_exterior TEXT, color_interior TEXT,
  duty_status TEXT, ownership_doc_status TEXT, inspection_sticker_until DATE,
  accident_history TEXT,            -- none | minor | major | unknown
  owners_count INTEGER,
  price NUMERIC(14,2) NOT NULL DEFAULT 0, currency VARCHAR(10) DEFAULT 'ETB',
  original_price NUMERIC(14,2),     -- for "price reduced" badge
  price_negotiable BOOLEAN DEFAULT true,
  min_price NUMERIC(14,2),          -- PRIVATE
  purchase_price NUMERIC(14,2),     -- PRIVATE
  acquisition_type TEXT DEFAULT 'owned',   -- owned | consignment | trade_in
  consignor_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  consignment_commission NUMERIC(6,2),
  description TEXT, highlights TEXT[], features TEXT[] DEFAULT '{}',  -- feature keys
  video_url TEXT,
  location TEXT, latitude NUMERIC(10,6), longitude NUMERIC(10,6),
  status TEXT DEFAULT 'draft' CHECK (status IN ('draft','available','reserved','sold','on_hold','in_transit','archived')),
  published BOOLEAN DEFAULT false, featured BOOLEAN DEFAULT false, featured_until TIMESTAMPTZ,
  agent_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  views INTEGER DEFAULT 0, inquiries INTEGER DEFAULT 0,
  listed_at TIMESTAMPTZ, sold_at TIMESTAMPTZ, sold_price NUMERIC(14,2),
  search_tsv tsvector,              -- maintained by trigger/generated: make+model+trim+year+description
  created_at, updated_at
);
-- Indexes: (tenant_id), (status, published), (make_id, model_id), (year), (price), (mileage_km),
-- (body_type), (fuel_type), GIN(search_tsv), GIN(features), UNIQUE(tenant_id, stock_no), UNIQUE(tenant_id, slug)
-- Enable pg_trgm (CREATE EXTENSION IF NOT EXISTS pg_trgm) and add trigram indexes on make/model names for typo-tolerant search.
```

### 4.2 Supporting tables

```sql
vehicle_inspections   (id, tenant_id, vehicle_id, inspected_by -> users, inspected_at, overall_score, checklist JSONB, notes, show_publicly BOOLEAN DEFAULT false, report_file_id)
vehicle_expenses      (id, tenant_id, vehicle_id, category, amount, currency, paid_at, vendor, notes, receipt_file_id, created_by)
vehicle_price_history (id, tenant_id, vehicle_id, old_price, new_price, changed_by, changed_at)
vehicle_finance_partners (id, tenant_id, name, type, logo_url, min_down_payment_pct, max_term_months, interest_rate_pct, notes, sort_order, active)
vehicle_trade_in_requests (id, tenant_id, name, phone, email, make, model, year, mileage_km, condition, expected_price, notes,
                           status DEFAULT 'new', valuation_amount, assigned_agent_id, lead_id, created_at, updated_at)
```

### 4.3 Extend existing tables (guarded, idempotent)

| Table | Change |
|---|---|
| `leads` | `interest_type TEXT DEFAULT 'property'` (`property`/`project`/`vehicle`), `interested_vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE SET NULL`, optional `trade_in_details JSONB`, `wants_financing BOOLEAN`. |
| `appointments` | `vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE SET NULL`; extend the `type` CHECK to include `test_drive` (drop and re-add the constraint safely inside a guarded `DO $$` block). |
| `deals` | `vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE SET NULL` and a `pipeline TEXT DEFAULT 'property'` (`property`/`vehicle`) so the vehicle pipeline has its own stages. **Inspect `deals` first** and adapt (stage names, constraints). |
| `saved_searches` | `module TEXT DEFAULT 'property'` (`property`/`vehicle`); `criteria` JSONB already exists. |
| `client_favorites` / `favorites` | **Inspect first.** Add a way to favorite vehicles (e.g. `vehicle_id` column or `entity_type/entity_id`). |
| `files` | Reuse with `entity_type = 'vehicle'` (photos, documents), `'vehicle_inspection'`, `'trade_in_request'`. Documents are `is_private = true`. Photos are public and use the existing image variants pipeline. |
| `settings` | Keys: `modules.cars_enabled`, `cars.*` (landing content, contact channels, toggles). |

### 4.4 Rules

- **Public vs private fields.** The public API must use an explicit **whitelist** of columns. Never expose: `purchase_price`, `min_price`, `plate_number` (unless toggled), consignor info, expenses, internal notes, private files, agent personal data beyond name/photo/phone.
- **Slug & stock number** generated server-side (like `ref_code`), collision-safe.
- **Price changes** write to `vehicle_price_history`; if the new price is lower, set `original_price` (if empty) so the UI can show "Price reduced".
- **Sold flow** (`PATCH /api/vehicles/:id/sold`): sets `status='sold'`, `sold_at`, `sold_price`; closes the linked deal; creates an income row in `transactions` (reuse finance); computes margin = `sold_price - purchase_price - sum(expenses)`; logs activity. For consignment, margin = commission.
- Seed script inserts popular makes/models and a default feature catalog (idempotent; admin can edit).

---

## 5. API Design

### 5.1 Admin API (`authRequired` + permissions + CSRF as existing)

```
GET    /api/vehicles                       list + filters + pagination + sort + CSV export (?format=csv)
POST   /api/vehicles                       create (draft allowed)
GET    /api/vehicles/:id                   full record (incl. private fields, if permitted)
PUT    /api/vehicles/:id                   update
PATCH  /api/vehicles/:id/status            status change (+ activity log)
PATCH  /api/vehicles/:id/publish           publish/unpublish, featured
PATCH  /api/vehicles/:id/sold              sold flow (see §4.4)
POST   /api/vehicles/:id/duplicate         clone as draft
DELETE /api/vehicles/:id                   delete (permission-gated; also archives files)
POST   /api/vehicles/bulk                  { ids, action, value }

GET/POST/PUT/DELETE /api/vehicles/:id/expenses
GET/POST/PUT/DELETE /api/vehicles/:id/inspections
GET                 /api/vehicles/:id/price-history
POST                /api/vehicles/:id/files        (reuse existing upload service; category photo|document)
PATCH               /api/vehicles/:id/files/reorder  (sort_order, set cover image)

GET/POST/PUT/DELETE /api/vehicle-catalog/makes | models | features | finance-partners
GET    /api/vehicle-trade-ins  ·  PATCH /api/vehicle-trade-ins/:id  (status, valuation, convert to lead)
GET    /api/vehicles/reports/summary | aging | margins | funnel | sources
```

### 5.2 Public API (`/api/public/vehicles`, rate-limited, flag-gated, whitelisted fields)

```
GET  /api/public/vehicles                 search + filters + sort + pagination  (see §7)
GET  /api/public/vehicles/facets          filter options with counts for the current filter state
GET  /api/public/vehicles/suggest?q=      autocomplete (makes, models, "Make Model", stock no)
GET  /api/public/vehicles/featured        featured + new arrivals
GET  /api/public/vehicles/makes           makes with available-vehicle counts (for brand grid)
GET  /api/public/vehicles/body-types      body types with counts
GET  /api/public/vehicles/:slug           detail (+ similar vehicles, + increments views once per session)
POST /api/public/vehicles/:id/inquiry     lead (name, phone, email?, message, wants_financing, trade-in info)
POST /api/public/vehicles/:id/test-drive  creates appointment(type=test_drive) + lead
POST /api/public/vehicles/:id/offer       lead with offered price
POST /api/public/vehicle-trade-in         trade-in/valuation request (+ photos)
GET  /api/public/vehicles/finance-partners
GET  /api/public/cars-config              landing content, contact channels, trust badges, showroom info
```

All POSTs: existing public POST rate limiter, honeypot field, Turnstile verification when configured, strict validation, no stack traces. Inquiries notify the assigned agent/admin using the existing notification/email service.

### 5.3 Permissions

Add to `ROLE_DEFAULT_PERMISSIONS` (server) and `can()` (client `auth.jsx`):

`vehicles:read`, `vehicles:write`, `vehicles:delete`, `vehicle_expenses:read`, `vehicle_expenses:write`, `vehicle_catalog:write`, `vehicle_reports:read`.

| Role | Access |
|---|---|
| admin | everything |
| manager | all except `vehicles:delete` |
| agent | read/write vehicles (own-assigned for edits if the existing agent scoping does this for properties), no expenses/purchase price |
| accountant | read vehicles, read/write expenses, reports |
| marketing | read vehicles, publish/feature, edit descriptions/media, landing editor |
| receptionist | read vehicles, manage test drives |

Custom roles (existing role editor) must be able to include the new permissions.

---

## 6. Public Experience Design

### 6.1 Separation from the real-estate home (important)

- `/` (Portal) stays **real estate only**. Add **one** unobtrusive link "Cars" in the header/nav (only when `modules.cars_enabled`) and, optionally, **one compact promo band** with a "Browse Cars" button below the hero (admin can hide it from the Website Editor). No car cards, filters, or car sections on the home page.
- `/cars` has its **own header** (`CarsHeader`) with a **Module Switcher** (`Properties | Cars`), its own hero, sections, and footer (`CarsFooter`) while reusing the brand logo, colors, language/currency selectors, and legal pages.
- Use a scoped CSS theme (`.cars-theme` with variables such as `--cars-accent`, `--cars-surface`) so the cars section feels distinct yet consistent. Support the existing dark/light behavior if the app has it.

### 6.2 Cars Landing page (`/cars`) section order

1. **Hero** with headline, subtext, background image (editable), and a **tabbed search card**: *Search* (make, model, price max, year min) · *By Budget* · *By Body Type* · *Electric*. Big primary button "Search N cars" (live count from `/facets`).
2. **Trust strip**: inspected vehicles, verified documents, financing support, after-sales help (icons + short text, editable).
3. **Browse by body type**: icon tiles (SUV, Sedan, Hatchback, Pickup, Van, Coupe, EV…) with counts.
4. **Featured vehicles**: horizontally scrollable carousel (snap scrolling, keyboard accessible).
5. **Browse by brand**: logo grid with counts (top 12 + "View all").
6. **Shop by budget**: chips (e.g. under 1M, 1M–2M, 2M–4M, 4M+ ETB; ranges editable in Cars Settings).
7. **New arrivals**: grid of the latest 8.
8. **Financing teaser**: mini calculator + partner logos → `/cars/finance`.
9. **Sell / Trade-in CTA** → `/cars/sell`.
10. **Why choose us / stats** with animated counters (cars sold, happy customers, years, cars in stock).
11. **Testimonials** (reuse reviews component, filtered for cars if a category exists, else general).
12. **Showroom**: map (Leaflet), address, opening hours, Call/WhatsApp/Telegram buttons.
13. **FAQ** accordion (editable).
14. **Footer**.

Every section is **hidden automatically if it has no data** (e.g. no featured cars).

### 6.3 Vehicle Detail page (`/cars/:slug`)

- Breadcrumbs: Cars › Brand › Model › Title.
- **Gallery**: large image, thumbnail strip, swipe on mobile, **fullscreen lightbox** with zoom, keyboard nav, optional video tab, optional 360/interior tab (only if media provided). Cover image first; first image loads eagerly, the rest lazy.
- **Title block**: year + make + model + trim, status badge (Available / Reserved / Sold), badges (Certified, Duty Free, Price Reduced, New Arrival, EV).
- **Price card** (sticky on desktop): price, "Negotiable" tag, estimated **monthly payment** (from finance partner defaults), buttons: **Call**, **WhatsApp**, **Telegram**, **Book Test Drive**, **Make an Offer**, **Reserve** (reservation creates a lead/deal in "Deposit pending"; payment itself is handled offline), **Add to Favorites**, **Compare**, **Share** (copy link, WhatsApp, Telegram, Facebook), **Print spec sheet** (print-friendly CSS or generated PDF).
- **Key facts strip**: year, mileage, fuel, transmission, engine, drivetrain, color, seats, steering, duty status.
- **Tabs / anchored sections**: Overview (description, highlights) · Specifications (full SpecGrid) · Features (grouped by category, icons) · Inspection report (score + checklist summary if public) · Documents verified (public badges only, e.g. "Ownership book verified") · Location (map) · Finance calculator.
- **Seller / agent card**: name, photo, phone, quick message form.
- **Similar vehicles** (same body type ± price band) and **Recently viewed** (localStorage).
- **Mobile sticky bottom bar** with Call / WhatsApp / Test Drive.
- **Sold vehicles**: page stays accessible (SEO) with a clear "Sold" ribbon, inquiry form replaced by "See similar cars".
- **SEO**: `SEO.jsx` meta + canonical + Open Graph image (cover), JSON-LD `Vehicle`/`Car` + `Offer` structured data, breadcrumb JSON-LD. Slug-based URLs. Add vehicles to `sitemap` (dynamic endpoint or generated file) and keep `robots.txt` valid.

### 6.4 Search results page (`/cars/search`)

- **Layout**: left filter panel on desktop; **bottom-sheet filter drawer** on mobile with "Show N results" button; sticky toolbar with result count, sort, view toggle (grid/list), and **active filter chips** (removable, "Clear all").
- **Filters**: see §7.
- **Result card (`CarCard`)**: cover image (lazy, with skeleton), badges, title, price, mileage · fuel · transmission · year, location, heart (favorite), compare checkbox, "Call" quick action. Hover/focus: gentle lift and image zoom.
- **Pagination**: server-side with **"Load more"** + URL page param (or classic pagination); preserve scroll on back navigation.
- **Empty state**: friendly message, suggestions (remove filters, widen price), **"Save this search / Alert me"** and **"Tell us what you want"** lead form.
- **Compare tray**: floating bar with selected cars (max 4) → `/cars/compare`.

---

## 7. Search & Filtering Specification

### 7.1 Filters (all combinable, all reflected in the URL)

| Group | Filters |
|---|---|
| Keyword | free text (make, model, trim, year, stock no., description) with autocomplete |
| Vehicle | **make** (multi), **model** (dependent on make, multi), trim (text), **body type** (multi), **condition** (new/used/certified), **origin** |
| Numbers | **price** min/max (slider + inputs), **year** min/max, **mileage** max, **engine cc** range, seats |
| Powertrain | **fuel** (multi, with an *Electric* quick chip), **transmission**, **drivetrain** |
| Market | **duty status**, **steering (LHD/RHD)**, **negotiable only**, **price reduced**, **certified/inspected only** |
| Appearance | **exterior color** (swatches) |
| Features | multi-select from the feature catalog (AND logic), grouped by category |
| Location | showroom/location text |
| Other | **new arrivals (last 14 days)**, **featured only**, **with video**, status (available only by default; "include reserved") |

### 7.2 Sorting

Newest · Price low→high · Price high→low · Year newest · Mileage lowest · Most viewed · Best match (when keyword present, ranked by tsvector rank + trigram similarity).

### 7.3 Implementation requirements

- A single **query-builder service** (`vehicleSearchService.js`) that composes parameterized SQL (no string concatenation of user input). Whitelist sort fields.
- **Facets endpoint** returns counts per option *given the other active filters* (e.g. models available for the selected make, body types with counts, price min/max bounds, year bounds). Keep it fast: use grouped counts and proper indexes; cache short-lived (e.g. 30–60 s) in memory.
- **Full-text + typo tolerance**: `search_tsv` (GIN) for tokens and `pg_trgm` similarity for make/model typos ("toyta vits" → Toyota Vitz). Fallback gracefully if `pg_trgm` is unavailable (log a warning).
- **Autocomplete** `/suggest`: returns grouped suggestions (Makes, Models, Cars) with counts, debounced (250 ms) on the client, keyboard navigable (↑ ↓ Enter Esc), accessible (`role="listbox"`).
- **Pagination**: default 12 per page (grid) / 10 (list), max 48. Return `{ items, total, page, pageSize, hasMore }`.
- **State in URL**: e.g. `/cars/search?make=toyota&model=vitz&yearMin=2015&priceMax=3000000&fuel=hybrid&sort=price_asc&page=2`. Shareable and SEO-friendly; parse safely, ignore unknown params.
- **Recent searches** (localStorage, last 5) shown under the search box.
- **Saved searches & alerts**: "Alert me" stores `saved_searches` with `module='vehicle'`; extend the existing alert notifier so newly published matching vehicles trigger email (respecting `notify_frequency` and unsubscribe token).
- **Performance targets**: API p95 < 400 ms on 5,000 vehicles; search page interactive < 2.5 s on mid-range mobile over 4G; images served as WebP/AVIF variants with correct `srcset`/`sizes`.
- **Security**: validate/clamp every param; max 20 filter values per field; rate-limit `/suggest` and search endpoints.

---

## 8. Animations & Interaction Design

Principles: **purposeful, subtle, fast (150–400 ms), GPU-friendly (transform/opacity only), and always disabled under `@media (prefers-reduced-motion: reduce)`.** No animation library; use CSS + a small `Reveal` component built on `IntersectionObserver`.

| Area | Animation |
|---|---|
| Landing hero | Gentle background image zoom/parallax (CSS), headline fade-up, search card slide-up; tab indicator slides between tabs. |
| Sections | **Scroll reveal** (fade + 16px rise, staggered 60 ms) via `Reveal`; trigger once. |
| Counters | Reuse `AnimatedCounter.jsx` when scrolled into view. |
| Brand/body tiles | Hover: lift + icon scale 1.05; focus-visible ring. |
| Car cards | Hover: translateY(-4px) + soft shadow, image scale 1.04 inside overflow-hidden; heart "pop" on favorite; compare checkbox check animation. |
| Carousels | CSS scroll-snap, arrow buttons with eased scrolling, drag/swipe on touch, edge fade masks. |
| Loading | **Skeleton cards** (shimmer) instead of spinners; progressive image fade-in (blur-up from tiny placeholder if available). |
| Filters | Mobile drawer slides up with backdrop fade; filter chips animate in/out; result count updates with a quick cross-fade; list re-render uses a short opacity transition (avoid layout jank). |
| Detail gallery | Crossfade between images, lightbox open with scale+fade, swipe gestures, thumbnail auto-scroll to active. |
| Price card | Sticky; CTA buttons have subtle press feedback; "Reserved/Sold" ribbon fades in. |
| Finance calculator | Numbers tween smoothly when sliders move; amortization bar animates. |
| Toasts/modals | Existing `Toast.jsx`; modals fade/scale 0.98→1. |
| Page transitions | Light fade between `/cars` routes (optional; skip if it causes flicker). |

Accessibility & performance: all interactive elements keyboard-accessible with visible focus, ARIA labels on icon buttons, color contrast ≥ 4.5:1, images with meaningful `alt`, no layout shift (reserve image aspect ratios 4:3), lazy-load below-the-fold, code-split the cars bundle.

---

## 9. Admin UI Details

- **Nav** (`Layout.jsx`): new group **"Cars"** (only when `modules.cars_enabled` and the user has `vehicles:read`): Inventory · Test Drives · Car Deals · Trade-ins · Catalog · Finance Partners · Car Reports · Cars Settings. Do not change existing nav items.
- **Inventory**: search box, filters (status, make, agent, published, aging bucket), sortable columns (photo, stock no, vehicle, price, mileage, status, days in stock, views, inquiries, agent), row actions (edit, publish toggle, mark sold, duplicate), bulk actions, **Kanban view** (status columns, drag to change status with confirmation for "sold").
- **Vehicle Form**: stepper with per-step validation; **VIN/stock duplicate warning**; make→model dependent dropdowns (with "add new" inline for admins); feature checklist grouped by category; **drag-and-drop multi-photo upload** with reorder, cover selection, per-photo delete, progress, compression/variants via the existing pipeline, limit 30 photos × 10 MB; documents uploader (private) with doc types: `ownership_book`, `inspection_sticker`, `insurance`, `customs`, `inspection_report`, `purchase_agreement`, `sale_agreement`, `transfer_form`, `id_copy`, `other`; **live preview** of how the public card looks; save as draft / publish.
- **Vehicle Detail (admin)**: summary header with margin widget (purchase + expenses vs. price), tabs: Overview · Media · Documents · Expenses · Inspection · Leads & Test drives · Deal · Activity.
- **Dashboard widgets** (existing `Dashboard.jsx`): cars in stock, available/reserved/sold counts, aging alert (>90 days), new car leads, today's test drives, month sales & margin. Visible only with cars permissions.
- **Notifications**: new car inquiry, test drive booked, trade-in request, price-drop suggestion for stale stock, documents expiring (inspection sticker, insurance) — reuse the existing notifications and reminder jobs.
- **Activity log**: every create/update/status/price/sold/publish action via `logActivity`.
- **Empty states and confirmations** for destructive actions; all text through i18n.

---

## 10. Integration with Existing Modules

| Existing | Integration |
|---|---|
| Leads | Car leads share the leads table/board; add an `interest_type` filter and a vehicle column; convert lead → client as today. |
| Clients | Buyers, sellers, and consignors are `clients`; client detail shows their vehicle deals/test drives/favorites. |
| Appointments/Calendar | Test drives appear in the calendar with a distinct color/icon; reminders reuse the 15-minute cron. |
| Deals | Vehicle pipeline uses the same Kanban component with its own stages. |
| Finance | Sale income and optional expense mirroring create `transactions`; reports can filter by "cars". |
| Files/Documents | Vehicle files use the existing storage service (R2/S3 in production) and private-file rules. |
| Client Portal | Clients can see favorite vehicles, saved car searches, their test drives and deal status. |
| Reviews/Testimonials | Reuse existing moderation; optional `category = 'cars'`. |
| Website Editor | Add the "Cars Landing" tab (A13). |
| Reports | New "Cars" tab (A12) with CSV export. |
| i18n/SEO | New keys in every locale; sitemap and structured data. |

---

## 11. Quality, Security & Testing

**Security checklist**
- Whitelisted public fields; private fields never leave the admin API; verified by an automated test that scans the public JSON for forbidden keys.
- Permission checks on every admin route and UI route (`RequirePermission`).
- Validate/sanitize all input; parameterized SQL; clamp numeric ranges; file type/size checks; sanitize rich text/description.
- Public forms: rate limit + honeypot + Turnstile (if configured); do not reveal whether a phone/email already exists.
- Feature flag enforced on the server (not only hidden in the UI).
- Uploaded images stripped of EXIF GPS data if the existing pipeline supports it (otherwise note as follow-up).

**Tests to add** (in the existing test style under `server/src/scripts/tests` or the current convention)
- Migration idempotency (run twice).
- CRUD + permissions per role.
- Public search: each filter, combinations, sorting, pagination, facet counts, injection attempts, unknown params.
- Sold flow: status, transaction created, margin math, deal closed.
- Public whitelist test (no private fields).
- Feature-flag off → 404.
- Inquiry/test-drive/offer/trade-in creation → lead/appointment created and notification triggered.
- Regression: existing property tests still pass.

**Manual verification script** (record results in the final report): create make/model → create vehicle with 5 photos → publish → find it on `/cars` and via search filters → open detail → submit inquiry and test drive → see them in admin → compare 2 cars → save a search → mark sold → check margin and reports → disable the module and confirm `/cars` returns 404 while `/` and properties work.

---

## 12. Phased Delivery Plan (check off as you go)

### Phase 0: Audit & decisions
- [x] Read `schema.sql`, migrations, `routes/properties.js`, `Properties.jsx`, `PropertyForm.jsx`, `Portal.jsx`, `Layout.jsx`, `auth.jsx`, `Compare.jsx`, `FileUploader.jsx`, storage service, saved-search notifier, `deals`/`favorites` schema.
- [x] Post a short audit: what will be reused, what needs adaptation, and any conflicts with this plan. Continue unless a decision below blocks you.
- [x] Take DB backup; create branch `feature/cars-module`.

### Phase 1: Database
- [x] `migrate-vehicles.js` (tables, indexes, extensions, extensions to leads/appointments/deals/saved_searches/favorites, settings defaults) registered in the pipeline, idempotent.
- [x] Seed script for makes/models/features.
- [x] Add `vehicles:*` permissions to roles (server + client).

### Phase 2: Admin API
- [x] Vehicles CRUD, status/publish/sold/duplicate/bulk, expenses, inspections, price history, files, catalog, finance partners, trade-ins, reports.
- [x] Activity logging, validation, tests.

### Phase 3: Public API & search
- [x] `vehicleSearchService` (filters, sort, facets, suggest), public routes, forms, rate limiting, whitelist, feature flag, caching.
- [x] Tests for search and whitelist.

### Phase 4: Admin UI
- [x] Nav group, Inventory (table + Kanban), Vehicle Form, Vehicle Detail, Catalog, Test Drives, Car Deals, Trade-ins, Finance Partners, Reports, Settings, dashboard widgets.

### Phase 5: Public UI
- [x] `CarsHeader/Footer/ModuleSwitcher`, scoped `cars.css`, `Reveal`, skeletons.
- [x] Landing, Search (filters, chips, drawer, compare tray), Brand/Body pages, Detail (gallery, price card, tabs, calculator, modals), Compare, Finance, Sell/Trade-in.
- [x] Minimal, toggleable "Cars" entry on the real-estate home/nav.

### Phase 6: Integrations
- [x] Leads/appointments/deals/finance/client-portal/notifications/alerts wiring; Cars Landing tab in Website Editor.

### Phase 7: Polish
- [x] Animations pass (§8), accessibility pass, i18n keys in all locales, SEO (meta, JSON-LD, sitemap), performance pass (lazy chunks, image sizes), empty/error states.

### Phase 8: Verify & report
- [x] Run all tests + manual script (§11), build passes, no console errors.
- [x] Final report: files added/changed, migrations, new env/settings (if any), known limitations, follow-ups.

---

## 13. Decisions (use these defaults unless the owner overrides)

| Question | Default |
|---|---|
| Show VIN publicly? | **No** (toggle in Cars Settings; if on, show only the last 6 characters). |
| Show plate number publicly? | **No**. |
| Online deposit/payment for reservations? | **No** in v1 (record deposit manually in the deal/finance). Leave a clean hook for a payment provider later. |
| Allow public users to create accounts? | **No**. Use inquiry forms; existing client portal/magic-link flow only. |
| Mileage unit | km (setting allows mi). |
| Photos watermark | Off by default; setting to enable later. |
| Sold cars visible publicly | Yes for 30 days with a "Sold" ribbon, then auto-hidden from search (still reachable by URL). |
| Vehicle listing expiry | 90 days, then flagged for renewal (not auto-deleted). |
| Budget chips | <1M, 1–2M, 2–4M, 4M+ ETB (editable). |

---

## 14. Definition of Done

- Admins can manage the full vehicle lifecycle (acquire → recondition → list → inquire → test drive → deal → sell → report) with correct permissions.
- `/cars` is a polished, animated, fully separate marketplace; the real-estate home remains unchanged except for the optional small "Cars" entry.
- Buyers can find cars quickly with fast, shareable, URL-driven search (filters, facets, autocomplete, sorting, compare, favorites, saved alerts) and take action via Call/WhatsApp/Telegram, inquiry, test drive, offer, or reservation.
- No private data leaks through the public API; the feature flag fully disables the module.
- All existing tests and the new tests pass; client build succeeds; accessibility and reduced-motion requirements are met.
