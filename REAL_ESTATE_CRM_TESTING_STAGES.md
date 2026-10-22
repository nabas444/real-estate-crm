# Real Estate CRM: Verification Report & Staged Testing Plan

**Repo:** `github.com/nabas444/real-estate-crm`, reviewed at commit `2178ec6` (Antigravity's "pre-launch engineering checklist implementation")
**Purpose:** (A) independently check Antigravity's final report, (B) give Antigravity and the owner a strict, staged testing programme that must pass before real clients use the product.

---

# PART A: Independent verification of Antigravity's report

**Method:** pulled the new commit, built the client, installed PostgreSQL locally, created a **fresh** database with `db:setup` + `db:migrate` + `db:seed`, started the API, ran Antigravity's own test suite, then attacked the API with `curl` as anonymous users and as each role.

## A1. Headline

| Antigravity claimed | What I measured |
|---|---|
| "128 passed, 0 failed" | **127 passed, 1 failed** on a fresh database |
| "All 19 P0 blockers resolved" | **Most are genuinely fixed**, but **P0-14 is not** (token still in `localStorage`), and I found **one new P0** (below) |
| "Client build passes" | ✅ Confirmed (`vite build` succeeds) |
| "Tokens removed from URLs and localStorage" | ✅ URL token fixed (single-use 60-second SSE ticket). ❌ **`localStorage` still holds the staff token and the portal token** |

**Overall verdict: strong progress, not yet launch-ready.** Two P0 defects and several P1 defects remain, and the CI pipeline would fail as written.

## A2. Claims I confirmed as really fixed ✅

| Item | How I verified |
|---|---|
| Currency write routes | Anonymous `POST /api/currency/refresh` and `PUT /api/currency/settings/ETB` → **401**; code now uses `requireSuperAdmin` |
| Translation writes | `authRequired`, entity-type allow-list, permission map, tenant from session (never body), ownership check, rate limiter on auto-translate |
| Dashboard / owners / activities leaks | Agent: dashboard revenue = `null`, activities = **403**. Accountant: owners = **403**, activities = **403**. Accountant still sees revenue (correct) |
| Payments | `initiate` needs `billing:write`; `history` needs `billing:read`; agent → **403**; anonymous → **401** (status endpoint now requires login) |
| Amount-mismatch webhook | Log shows `FRAUD SUSPECTED: Amount mismatch … Stored 149.00, Received 1.00` and the payment was rejected |
| Telebirr gateway failure in production | Now throws instead of simulating; simulation only in dev/test |
| SSE token in URL | Replaced by `POST /notifications/stream-ticket` (60 s, single use) |
| CSRF | Cookie-only `POST` without header → **403**; with matching `X-CSRF-Token` → **200** |
| Logout everywhere | After `logout-all`, the old Bearer token returns **401** |
| Brute-force protection | 4 failed logins → **429** from the 5th |
| Tenant guard | Rejects missing tenant ID and `NULL tenant_id` rows unless explicitly allowed |
| Pagination caps | `parsePagination` (max 200) in use |
| Dependencies | `npm audit --omit=dev`: server **0 critical, 0 high** (23 moderate); client **0 high** (2 moderate). Down from 1 critical + 2 high |
| Dockerfiles, `docker-compose.yml`, README, RUNBOOKS, DEPLOYMENT, PILOT_UAT_SCRIPT, backup/restore scripts, standalone `migrate.js` | Files exist (contents not yet exercised on real infrastructure) |

## A3. Defects Antigravity missed or reported incorrectly ❌

| ID | Sev | Finding | Evidence | Fix / acceptance |
|---|---|---|---|---|
| **NEW-01** | 🔴 P0 | **Marketplace columns do not exist on a fresh database.** `properties.marketplace_status`, `marketplace_section`, `marketplace_fee`, `marketplace_fee_type`, `marketplace_requested_at` are referenced by `routes/public.js`, `routes/platform.js` and `routes/properties.js`, but **no `schema.sql` or migration creates them**. Result on a fresh DB: **`GET /api/public/properties` returns HTTP 500**, so the public site's listings page is dead, and marketplace submission/approval fails. This is the one failing test (`BIL-05`). | Log: `column p.marketplace_status does not exist`; the query lives at `public.js:59`. `information_schema` shows 0 of 5 columns present. (This was in the original code. I missed it in my first review because I did not run a fresh DB. Antigravity's database presumably had the columns added by hand.) | Add an idempotent migration `ALTER TABLE properties ADD COLUMN IF NOT EXISTS …` with sensible defaults/CHECK on status; add it to `runAllMigrations`; add a **fresh-DB smoke test** to CI (Stage 1) |
| **NEW-02** | 🔴 P0 | **Token still stored in `localStorage`.** `client/src/api.js` still reads/writes `localStorage['token']` and `['client_portal_token']`; `auth.jsx` calls `setToken(token)` after login; the login response body still returns the JWT. The httpOnly cookie + CSRF is in place, but the old exposure (any XSS = 7-day account takeover) is unchanged. Report statement "removed tokens from localStorage" is **false**. | `grep localStorage client/src/api.js`; login JSON contains `token` | Remove token from the response body and from `localStorage` for staff and portal; rely on cookie + CSRF header; test that after login `localStorage` has no token and API calls still work |
| **NEW-03** | 🟠 P1 | **CI pipeline would fail as written.** (a) step runs `psql -f schema.sql` from `./server`, but the file is `server/src/schema.sql` ("No such file"). (b) `npm test` sends HTTP requests to `localhost:4001`, but **no CI step starts the API**. | Reproduced the exact command locally; `grep` of `ci.yml` finds no server start | Use `npm run db:setup`; start the API in the background and wait for `/api/health` before `npm test`; add the fresh-DB smoke job |
| **NEW-04** | 🟠 P1 | **Webhook amount check is optional.** It runs only `if (totalAmount !== null && totalAmount !== undefined)`. A signed callback without an amount skips the check. Also, annual vs monthly is guessed by `amount >= price_annual || price_monthly * 9`, while checkout uses an explicit annual price. | `telebirrService.js` ~lines 306 and 366 | Make `totalAmount`, `appId` and currency mandatory; store the billing cycle on the transaction and read it back; remove the `* 9` heuristic |
| **NEW-05** | 🟠 P1 | **Default-credential guard is narrow.** It only checks 7 hard-coded emails. A real admin using `admin123` under any other address is not caught. `fix-superadmin.js` and seed files (with `admin123`/`password123`) are still in the repo; the seeded super admin works with a known password on a fresh DB. | `credentialGuard.js` | Check **all** privileged users against a default/breached list at boot and at login; delete `fix-superadmin.js`; seed requires passwords from env |
| **NEW-06** | 🟠 P1 | **"Backup and restore drill" is claimed but only scripts exist.** No evidence of a restore into a separate database, row-count comparison, or timing. | Scripts present, no drill log | Run the drill (Stage 9) and commit the log |
| **NEW-07** | 🟡 P2 | `GET /api/users` returns all staff (name, email, phone, last login) to **agents**. Probably intended for assignment dropdowns, but it exposes last-login and phone data. | Live call as agent | Return a minimal `{id,name,role}` list for non-managers |
| **NEW-08** | 🟡 P2 | Test suite is one ~1,800-line script (129 checks) with hand-rolled `assert`, no isolation, depends on a running server and a **seeded** DB, and spawns `setup.js`/`seed.js` inside the test. No client tests, no E2E, no coverage. | File inspection | Move to Vitest + Supertest with an ephemeral DB; see Stages 2 to 6 |

## A4. Still open from the original checklist (not claimed as done, still true)
- DB TLS: `ssl: { rejectUnauthorized: false }` (`config.js`).
- Rate limiter still in-memory (no Redis store); only `subscriptionReminders` uses an advisory lock, other crons still run per instance.
- Migrations still run on boot by default (`RUN_MIGRATIONS_ON_BOOT` is on unless set to `false`).
- Test/diagnostic scripts remain in `server/src/scripts/` (~25 `test-*.js`).
- No lint/format tooling, no TypeScript, no OpenAPI, no client or E2E tests.
- 23 moderate server advisories and 2 client advisories remain (no high/critical).

---

# PART B: Staged testing programme

**Rule:** a stage is **passed** only when every exit criterion is met *and evidence is attached* (log, screenshot, report link). A failed stage blocks the next one. Record results in the evidence table at the end.

```
Stage 0  Test environments & data
Stage 1  Fresh-database & deployment smoke test
Stage 2  Automated security regression (API)
Stage 3  Role-based access matrix (every role × every route)
Stage 4  Multi-tenant isolation
Stage 5  Payments & subscription lifecycle (Telebirr sandbox)
Stage 6  Functional end-to-end (browser, golden paths)
Stage 7  Concurrency, data integrity & failure injection
Stage 8  UI: responsive, cross-browser, accessibility, i18n/RTL
Stage 9  Backup, restore, disaster recovery & operations
Stage 10 Performance & load
Stage 11 Penetration test / external security review
Stage 12 User acceptance & pilot
Stage 13 Go-live, rollback & post-launch monitoring
```

---

## Stage 0: Test environments & data

**Goal:** be able to run every later stage safely and repeatably.

- [ ] Three environments: **local** (Docker), **staging** (identical to production: separate DB, S3 bucket, Telebirr *sandbox*, email to a catch-all), **production**.
- [ ] Never point tests at production. Add a guard: test runner aborts if `DATABASE_URL`/`PGHOST` looks like production or `NODE_ENV=production`.
- [ ] Seed script produces: 1 super admin, 3 agencies, each with all 8 roles, ≥200 properties, ≥500 leads, ≥300 clients, deals/transactions across 12 months, 1 suspended and 1 expired agency, 1 agency over its plan limits.
- [ ] Test accounts use strong random passwords from environment variables, not `admin123`.
- [ ] Time control: a way to fake the clock (for trial/expiry/grace-period tests).
- **Exit:** a new engineer can run `docker compose up` then `npm run test:all` and get a deterministic result.

## Stage 1: Fresh-database & deployment smoke test  *(this would have caught NEW-01)*

**Goal:** prove the system works from nothing, the way a new environment or disaster recovery will build it.

Run on an **empty** PostgreSQL every time (CI + before every release):

```bash
createdb crm_fresh
npm run db:setup && npm run db:migrate          # must be re-runnable (run migrate twice: no errors)
npm run db:seed                                  # test env only
npm start &  ; wait for /api/health = 200
npm test
```

- [ ] `db:migrate` run **twice** in a row succeeds (idempotent).
- [ ] Every table/column referenced in code exists: write a script that parses all SQL in `routes/` and `services/`, runs `EXPLAIN` on each against the fresh DB, and fails on "does not exist".
- [ ] Every public GET returns 200 on seeded data: `/api/public/properties`, `/api/public/properties/:id`, agency pages, directory, reviews, config, currency rates, sitemap.
- [ ] Every authenticated list endpoint returns 200 for an admin (no 500 anywhere).
- [ ] Server refuses to boot in production with missing/weak secrets, demo Telebirr keys, wildcard CORS, or default credentials (test each one separately, expect non-zero exit).
- [ ] Docker images build; containers start; health check passes; client served with security headers.
- **Exit:** 0 failed requests, 0 "does not exist" SQL errors, 0 unhandled 500s in the log.

## Stage 2: Automated security regression (API)

**Goal:** the closed vulnerabilities stay closed. Run on every pull request (CI blocks merge on failure).

**2.1 Authentication & sessions**
- [ ] Wrong password, unknown email, locked/suspended user → same generic message; no user enumeration (response time and text).
- [ ] 5 bad logins → 429; lockout expires; success after expiry.
- [ ] JWT: expired, wrong signature, `alg:none`, wrong `typ` (portal token on a staff route), tampered tenant ID → all 401/403.
- [ ] After password change, deactivation, role change, or `logout-all`: old tokens and old cookies die immediately.
- [ ] Cookie flags in production mode: `HttpOnly`, `Secure`, `SameSite`; CSRF cookie readable by JS but the auth cookie is not.
- [ ] **No token in `localStorage` or `sessionStorage` after login** (browser test; closes NEW-02).
- [ ] Login/refresh/me responses contain no JWT in the JSON body (after NEW-02 fix).
- [ ] SSE ticket: works once, expires after 60 s, cannot be reused, cannot be used on other routes.
- [ ] Password policy on create, change, reset, invite-accept (min length, common passwords, complexity).

**2.2 CSRF & CORS**
- [ ] Every state-changing route with cookie auth and no/incorrect `X-CSRF-Token` → 403 (enumerate all `POST/PUT/PATCH/DELETE`).
- [ ] Disallowed `Origin` → 403 (not 500, no stack trace); wildcard never returned with credentials.

**2.3 Injection & input**
- [ ] SQL injection payloads (`' OR 1=1--`, stacked queries, JSON operators) on every query/body/path parameter; use `sqlmap` against staging.
- [ ] Stored/reflected XSS payloads in every text field (property title, lead notes, review text, agency landing page content, translations): rendered escaped in UI **and** in emails and PDFs.
- [ ] Oversized bodies, deeply nested JSON, wrong types, negative/huge numbers, `limit=999999`, `offset=-1` → 400 with clean messages.
- [ ] Uploads: wrong extension vs MIME, double extensions, SVG with script, polyglot files, zip bombs, 0-byte, oversized, path traversal in filenames, EXIF stripping, large image dimensions (decompression bomb).
- [ ] SSRF: any feature that fetches a URL server-side is checked against internal addresses (`127.0.0.1`, `169.254.169.254`, `10.x`).

**2.4 Anonymous access sweep**
- [ ] Script crawls the route table; every non-public route returns 401 anonymously. Maintain an explicit allow-list of public routes; any new public route must be added consciously.
- [ ] Rate limits on login, password reset, public inquiries, applications, auto-translate, magic-link request, SSE ticket.

**2.5 Secrets & config**
- [ ] `gitleaks` over full history: no secrets.
- [ ] `npm audit --audit-level=high` passes on server and client; Dependabot/Renovate enabled.
- [ ] Responses never include `password_hash`, tokens, internal IDs of other tenants, stack traces.
- **Exit:** 100% pass; no skipped tests; CI enforces.

## Stage 3: Role-based access matrix

**Goal:** every role can do exactly what it should, and nothing else.

Build a data-driven test: `roles × routes × methods → expected status`. Use the 8 built-in roles + 2 custom roles (one narrow, one broad) + a user with direct permissions.

| Check | Cases |
|---|---|
| Allowed | each role can perform its permitted actions (create/read/update/delete per module) |
| Denied | every other combination returns **403** (not 404, not 200 with empty data) |
| Data scope | agent sees only own leads/clients/deals; manager sees team; admin sees tenant |
| Field scope | commission rates hidden from non-admin/manager/accountant on **every** endpoint that returns deals, users, reports, exports |
| Dashboard | agent sees no revenue (verified `null`); accountant sees revenue; receptionist/marketing see only their widgets |
| Escalation | non-admin cannot assign a higher role, edit own role, grant permissions, create admins, or use another tenant's `custom_role_id` |
| Last-admin | cannot delete/deactivate/downgrade the only admin |
| Seat limits | cannot exceed plan seats via create, invite, reactivate, or parallel requests |
| Deactivated user | session invalid immediately; records reassigned, not orphaned |
| Plan gating | features outside the plan are blocked **server-side** (hide-in-UI is not enough) |

- [ ] Fail the build if a registered route has no entry in the matrix.
- [ ] UI check per role (Playwright): navigation shows only allowed items; direct URL to a forbidden page shows the Forbidden page (no blank screen, no raw API error); buttons for forbidden actions are hidden or disabled.
- [ ] Decide and test `GET /api/users` field minimisation for agents (NEW-07).
- **Exit:** matrix 100% green; zero 200-where-403-expected cells.

## Stage 4: Multi-tenant isolation

**Goal:** Agency A can never see, change, or infer Agency B's data.

- [ ] Create two agencies with overlapping data (same names, phones, emails, reference codes).
- [ ] For **every** route with an `:id` or an ID in the body (generate from the route table): user of A requests B's ID with GET/PUT/DELETE → 403/404, never 200, and B's data unchanged. Include foreign keys in bodies (`client_id`, `property_id`, `agent_id`, `owner_id`, `role_id`, `file_id`).
- [ ] List endpoints never include B's rows (search, filters, sorting, pagination, exports, reports, dashboard aggregates, activity log, notifications, global search).
- [ ] Files: A cannot download B's private files by ID, by guessed URL, or by signed-URL replay; public vs private storage paths enforced.
- [ ] Notifications/SSE: A's stream never receives B's events.
- [ ] Emails and PDFs contain only the sender tenant's data and branding.
- [ ] Super-admin simulation: only super admin; every simulated write logged with real actor + target tenant (`meta.simulation = true`); cannot be forged via header by a normal user.
- [ ] Rows with `NULL tenant_id`: scan the DB for any; none in tenant tables.
- [ ] Optional but recommended: PostgreSQL Row-Level Security on the highest-risk tables, with a test that a query *without* tenant context returns nothing.
- **Exit:** automated sweep covers 100% of ID-bearing routes with 0 leaks; a manual review of every route added since the last run.

## Stage 5: Payments & subscription lifecycle (Telebirr sandbox)

**Goal:** money is correct, once, and cannot be forged. Use the **Telebirr sandbox**, never live money, until all items pass.

**5.1 Happy path**
- [ ] Initiate monthly and annual payment → order created `pending`, order ID ≥ 128-bit random, amount from server-side plan price (client cannot set it).
- [ ] Valid signed webhook → transaction `success`, subscription extended **exactly once**, invoice generated, receipt email sent, agency status `active`.

**5.2 Attack & failure cases (each must be rejected and logged)**
- [ ] Invalid/missing signature; signature from a different key; modified amount; modified order ID.
- [ ] **Webhook without `totalAmount`/`appId`/currency** (NEW-04): must be rejected.
- [ ] Wrong amount (e.g. 1.00 vs 149.00) → rejected + fraud alert (already works).
- [ ] Replay of an old valid webhook; duplicate webhook delivered twice in parallel → one extension only.
- [ ] Webhook for an order of another tenant; for an expired/cancelled order; for an unknown order.
- [ ] Payment fails / user abandons → no extension; order times out to `failed`; can retry.
- [ ] Gateway down at initiate → clear error, no orphan "pending" forever; reconciliation job later resolves real payments.
- [ ] Server down during webhook → Telebirr retries; reconciliation job fixes missed payments.
- [ ] Production mode with missing/demo keys → refuses to start (tested).
- [ ] Billing cycle is read from the stored transaction, not guessed from the amount.

**5.3 Subscription lifecycle (with a fake clock)**
- [ ] trial → active → (no payment) `past_due` → `grace_period` → `suspended` → `expired`; each transition on the exact day configured; reminder emails sent once per milestone (idempotent, survives restarts and multiple instances).
- [ ] `past_due`/`grace_period`: read-only mode (writes return 402, reads work); `suspended`: login shows a clear "pay to reactivate" page, no data access; payment instantly restores.
- [ ] Upgrade/downgrade: proration rules, over-limit data (users/properties/storage) handled without data loss; plan-upgrade-request flow approved/rejected correctly.
- [ ] Invoices: sequential numbers, no gaps or duplicates under concurrency, correct totals/tax, PDF opens, emailed.
- [ ] Money precision: amounts stored as `NUMERIC`; compare to the cent over 1,000 randomised payments.
- **Exit:** payment suite 100% green; one real sandbox payment verified end to end by a human; reconciliation report for the last 30 days shows 0 mismatches.

## Stage 6: Functional end-to-end (browser golden paths)

**Goal:** real users can complete real jobs. Use Playwright (Chromium, WebKit, Firefox), run on staging against a fresh seeded DB.

**Golden paths (all must pass; also the pilot UAT script):**
1. **Visitor → lead → deal → commission:** visitor browses the public site, filters, opens a listing, submits an inquiry (with bot protection) → lead appears for the right agent, notification + email → agent follows up, books appointment, converts to client → deal created, moves through stages, closes won → commission created exactly once, transaction recorded, dashboard and reports reflect it.
2. **Agency onboarding:** agency applies → super admin approves → welcome email → set-password link → admin logs in → invites staff by role → staff accept invite → agency uploads first properties and branding → public agency page live.
3. **Subscription:** trial agency pays via Telebirr sandbox → access continues; non-payer is restricted then suspended; pays → restored.
4. **Daily operations per role:** agent (leads, tasks, appointments, own properties), manager (team, reports), accountant (transactions, invoices, exports), receptionist (inquiries, appointments), property manager (maintenance, owners), marketing (listings, featured), each with permitted *and* forbidden actions.
5. **Client portal:** magic-link login, view documents/payments/appointments, link expiry, logout.
6. **Projects (off-plan):** create project → buildings/phases/units → payment plan → reserve unit → convert to deal; two users cannot reserve the same unit.

**Per-module CRUD checklist** (each module: create, read, update, delete, validation errors, empty state, 1,000+ rows, pagination, search, filter, sort, export, audit-log entry, notification): properties, projects/units, leads, clients, owners, deals, tasks, appointments, maintenance, finance/transactions, invoices, reports, files/documents, reviews, translations, notification preferences, settings, roles/team.

- [ ] Email content in all 5 languages, in Gmail/Outlook/mobile (tools: Litmus or manual).
- [ ] Session expiry mid-form: re-login modal appears, **draft preserved**, request retried.
- [ ] Browser back/forward, refresh on every route, deep links, 404 page.
- **Exit:** all golden paths pass in 3 browsers; flake rate < 2% (retry failures investigated, not ignored).

## Stage 7: Concurrency, data integrity & failure injection

**Goal:** the system stays correct under races, crashes, and bad networks.

- [ ] Two tabs click **"Close won"** simultaneously → one commission.
- [ ] Parallel seat activation/invite at the seat limit → never exceeds the plan.
- [ ] Parallel reservation of the same unit → exactly one winner.
- [ ] Parallel webhooks for the same order (Stage 5) → one extension.
- [ ] Two admins edit the same record → defined behaviour (last-write-wins with warning, or optimistic locking via version/`updated_at`).
- [ ] Kill the API mid-transaction (e.g. between deal update and commission insert) → nothing half-written; DB constraints hold.
- [ ] Kill the DB connection during a request → clean 503, pool recovers, no leaked connections.
- [ ] Cron on 2+ instances → each job runs once (advisory lock) and is idempotent when it runs twice.
- [ ] Email provider down → emails queued/retried, request still succeeds; SMTP fallback works.
- [ ] S3 down → upload error shown, no orphan DB rows; delete removes object and row consistently.
- [ ] Clock/timezone: store UTC, display `Africa/Addis_Ababa` and user timezone; reminders fire at the right local time; daylight-saving-free but test a UTC server.
- [ ] Data integrity scan (SQL): no orphan rows, no negative amounts, every deal has a client + agent in the same tenant, every file row has an object.
- **Exit:** all races produce a single correct outcome across 100 repeated runs.

## Stage 8: UI, responsive, cross-browser, accessibility, i18n

**8.1 Device & browser matrix** (record pass/fail per page, with screenshots)

| Category | Targets |
|---|---|
| Phones | 320, 360, 375, 390, 412 px (iPhone SE/13, Pixel, Samsung A-series) |
| Tablets | 768 / 1024 px, portrait and landscape |
| Desktop | 1366×768, 1920×1080, 2560 wide |
| Browsers | Chrome, Safari (iOS + macOS), Firefox, Edge, Samsung Internet |

- [ ] No horizontal page scroll at 320 px; tables become cards or scroll inside a container.
- [ ] Touch targets ≥ 44×44 px; mobile drawer overrides the stored "collapsed" state (claimed done: verify); sticky action bars and safe-area insets on notched phones.
- [ ] Modals/drawers fit small screens, trap focus, close with Esc/back button.
- [ ] Print: invoice, property sheet, generated documents print on A4 with correct page breaks (claimed done: print-preview each).
- [ ] Slow network: Chrome "Slow 3G" and a real low-end Android: public page usable < 5 s, skeletons visible, no layout jump.

**8.2 Accessibility (WCAG 2.1 AA)**
- [ ] axe-core in Playwright on every page: **0 critical/serious**.
- [ ] Keyboard-only run of each golden path; visible focus; skip link works; no traps.
- [ ] Screen reader smoke test (NVDA + VoiceOver) on login, listing, inquiry form, dashboard.
- [ ] Contrast ≥ 4.5:1; no information by colour alone; 200% zoom; `prefers-reduced-motion`.
- [ ] Every `<img>` has `alt` (or `alt=""`); icon-only buttons have `aria-label`; form errors announced.

**8.3 i18n / RTL** (en, am, om, fr, ar)
- [ ] All locale files have identical key sets (CI check); no hard-coded English in JSX, validation messages, emails, PDFs, or server error messages.
- [ ] Arabic: `dir="rtl"` set dynamically (claimed done: verify on every page), layouts mirrored, icons/chevrons flipped, numbers/dates/currency formatted correctly, no clipped text.
- [ ] Amharic/Oromo: font renders everywhere including PDFs and emails (Ethiopic glyphs), long strings do not break layouts.
- [ ] `<html lang>` updates on language switch.

**8.4 Visual regression**
- [ ] Playwright screenshots of the 15 most important screens at 3 widths; diffs reviewed on every UI change.
- **Exit:** matrix signed off, axe clean, RTL clean, visual baseline committed.

## Stage 9: Backup, restore, disaster recovery & operations

**Goal:** you can recover from the worst day, and you will know about problems before clients do.

- [ ] **Restore drill (NEW-06):** take a backup of staging → restore into a **separate** empty database → verify row counts per table, run the Stage 1 smoke test and the data-integrity SQL against it, verify files in S3 are reachable. Record the **time taken** (this is your real RTO) and the **data-loss window** (RPO). Commit the log.
- [ ] Point-in-time recovery tested for "someone deleted a tenant's properties 20 minutes ago".
- [ ] S3 versioning on; restore a deleted object.
- [ ] Rollback drill: deploy a bad build to staging → roll back in < 10 minutes; DB migration rollback or forward-fix procedure documented and rehearsed.
- [ ] Secrets rotation drill: rotate `JWT_SECRET` (everyone logged out cleanly), S3 keys, email key, Telebirr keys.
- [ ] Alerts fire (trigger each on purpose, confirm a human is paged): API down, error-rate spike, p95 latency, DB connections near limit, disk > 80%, cron job missed (dead-man's-switch), webhook signature failures, payment-amount mismatch, backup failed, certificate expiry < 14 days.
- [ ] Logs: structured, request/tenant/user IDs, secrets/PII redacted (grep logs for tokens, passwords, phone numbers), retained per policy.
- [ ] Runbooks tested by someone who did not write them ("payment succeeded but not active", "tenant locked out", "restore", "data-deletion request").
- **Exit:** restore drill documented with RTO/RPO; every alert verified; runbooks executed once.

## Stage 10: Performance & load

**Goal:** the product stays fast with real data volume and real traffic.

- [ ] Dataset: 50 agencies, 100k properties, 500k leads, 1M activities (generated).
- [ ] **Load test (k6 or Artillery)** on staging: 200 concurrent users mixed 80/20 read/write for 30 minutes; public portal spike of 1,000 users in 1 minute; webhook burst of 100/second.
  - Targets: p95 < 500 ms for API reads, < 1 s for writes, error rate < 0.5%, no memory growth over the run, DB pool never exhausted.
- [ ] `EXPLAIN ANALYZE` on the 20 slowest queries (dashboard, reports, lists, search); add composite indexes starting with `tenant_id`; no sequential scan on big tables for hot queries; `pg_stat_statements` enabled.
- [ ] Frontend: Lighthouse CI on public pages: LCP < 2.5 s, CLS < 0.1, TBT < 200 ms on mid-range mobile; initial JS < 200 kB gzip.
- [ ] Image/video pipeline: processing does not block requests; large uploads do not starve other users.
- [ ] Rate limiter keyed correctly behind the real proxy (`TRUST_PROXY`); an office behind one IP is not blocked; limits shared across instances (Redis).
- **Exit:** targets met with 30% headroom; slow-query list empty.

## Stage 11: Penetration test / external security review

**Goal:** someone who did not build it tries to break it.

- [ ] Automated: OWASP ZAP (authenticated scan with each role), `sqlmap`, `nuclei`, `testssl.sh`, `npm audit`, Snyk/Trivy on Docker images, `semgrep` with security rules, `gitleaks`.
- [ ] Manual (internal or external tester), using OWASP ASVS L2 / Top 10 as the checklist: broken access control (focus on IDOR and tenant isolation), authentication/session, injection, SSRF, file upload, business-logic abuse (price tampering, coupon/plan abuse, seat bypass, commission manipulation), payment forgery, mass assignment on `PUT` routes, race conditions, information disclosure, clickjacking, CSP bypass, subdomain takeover, email spoofing (SPF/DKIM/DMARC).
- [ ] Re-test after fixes; keep the report with severity, status, and retest date.
- **Exit:** 0 critical/high open; mediums have an owner and a date.

## Stage 12: User acceptance & pilot

**Goal:** real people, real workflows, before the doors open.

- [ ] **UAT with the business owner** using `PILOT_UAT_SCRIPT.md` on staging, one tester per role; every step recorded pass/fail with a screenshot.
- [ ] **Pilot:** 1 to 2 friendly agencies on production for ≥ 7 days with real (limited) data; daily check-in; a shared issue list.
  - Exit criteria: no P0/P1 incidents, ≥ 90% of tasks completed without help, support requests categorised, payment of at least one real subscription verified in the accounting records.
- [ ] Collect: time-to-first-listing, time-to-first-lead, where users got stuck, which screens they ignored.
- **Exit:** owner signs the acceptance form.

## Stage 13: Go-live, rollback & post-launch monitoring

**Go-live checklist (all must be ✅)**
- [ ] Stages 1 to 12 passed with evidence.
- [ ] Zero open P0; zero open P1 without a written, owner-approved exception.
- [ ] Production config validated by the boot check; real Telebirr credentials; real email domain (SPF/DKIM/DMARC pass); Turnstile keys; Sentry DSNs and release tags; `DB_SSL` verified with a CA; HSTS/CSP on the client host.
- [ ] Super-admin password unique, MFA on, default accounts deleted, `credentialGuard` extended (NEW-05).
- [ ] Legal pages approved; support channel and status page live; on-call named.
- [ ] Backups running and last restore drill < 30 days old.
- [ ] Rollback plan rehearsed; maintenance banner ready.

**Launch day**
- [ ] Deploy in a quiet window; run Stage 1 smoke test and the 6 golden paths on production with a test agency; keep a person watching dashboards for 4 hours.
- [ ] Soft launch to a small group first; widen gradually (10% → 50% → 100% of invited agencies).

**First 30 days**
- [ ] Daily: error rate, payment success rate, webhook failures, cron heartbeats, queue depth, support tickets.
- [ ] Weekly: slow queries, dependency advisories, backup verification, security log review.
- [ ] Re-run Stages 2 to 4 automatically nightly against staging.
- [ ] Post-mortem for every P0/P1 incident; add a regression test for each.

---

# PART C: Test automation structure to adopt

| Layer | Tool | Runs | Blocks |
|---|---|---|---|
| Lint / format / type-check (JSDoc `@ts-check` → TypeScript) | ESLint (+security, react-hooks, jsx-a11y), Prettier | every commit | merge |
| Unit (permissions, money, tenant guard, date logic) | Vitest | every commit | merge |
| API integration (stages 2 to 5, 7) | Vitest + Supertest + ephemeral Postgres (Testcontainers) | every PR | merge |
| Fresh-DB smoke (stage 1) | GitHub Actions job | every PR + nightly | merge |
| Component | Vitest + React Testing Library | every PR | merge |
| E2E + a11y + visual (stages 6, 8) | Playwright + axe | every PR (smoke), nightly (full) | merge / release |
| Security scans (stages 2.5, 11) | `npm audit`, gitleaks, semgrep, Trivy, ZAP baseline | every PR + weekly | merge |
| Load (stage 10) | k6 | before each release | release |
| Restore drill (stage 9) | scripted | monthly | release |

**Coverage gates:** ≥ 80% lines on `auth`, `permissions`, `tenantGuard`, `payments/telebirr`, `subscription lifecycle`; 100% of routes present in the role matrix and the tenant-isolation sweep.

**Fix the existing harness first (quick wins):**
1. Correct `ci.yml` (schema path, start the API, wait for health, add the fresh-DB job): NEW-03.
2. Split `test-security-regressions.js` into suites; make each test create and clean its own data.
3. Stop tests from calling `setup.js`/`seed.js` against a shared DB.
4. Delete or archive the ~25 legacy `test-*.js` scripts after porting what is useful.

---

# PART D: Evidence log (fill in per stage)

| Stage | Owner | Date | Result (Pass/Fail) | Evidence link | Defects raised | Re-test date |
|---|---|---|---|---|---|---|
| 0 Environments | | | | | | |
| 1 Fresh DB & deployment smoke | | | | | | |
| 2 Security regression | | | | | | |
| 3 Role matrix | | | | | | |
| 4 Tenant isolation | | | | | | |
| 5 Payments & lifecycle | | | | | | |
| 6 Functional E2E | | | | | | |
| 7 Concurrency & failure | | | | | | |
| 8 UI / a11y / i18n | | | | | | |
| 9 Backup / DR / ops | | | | | | |
| 10 Performance & load | | | | | | |
| 11 Pen test | | | | | | |
| 12 UAT & pilot | | | | | | |
| 13 Go-live | | | | | | |

**Defect severity for this programme:** 🔴 P0 blocks launch (security, data loss/leak, wrong money, core flow broken) · 🟠 P1 fix before launch or approved exception · 🟡 P2 scheduled after launch.

---

## Recommended order of the next actions for Antigravity

1. **NEW-01** (marketplace migration) and add the **Stage 1 fresh-DB smoke job**: this is the fastest high-value fix.
2. **NEW-02** (remove `localStorage` tokens, drop token from login body).
3. **NEW-03** (repair CI) so every later fix is protected.
4. **NEW-04, NEW-05, NEW-07** (webhook strictness, credential guard, users endpoint).
5. Build Stages 3 and 4 as data-driven suites (role matrix + tenant sweep) covering **every** route.
6. Stage 5 in the Telebirr sandbox; Stage 9 restore drill; then Stages 6, 8, 10, 11, 12, 13 in order.

*Verification performed on a fresh local PostgreSQL 16 database with the repository's own setup, migration and seed scripts. Findings reflect behaviour at commit `2178ec6` and should be re-run after each fix.*
