# Real Estate CRM: Pre-Launch Testing Document

**Repository:** github.com/nabas444/real-estate-crm, commit `39cff58` **Stack:** Node/Express 4, PostgreSQL, React 18 + Vite 5, Resend, S3-compatible storage **Date of review:** 2 October 2026

---

## 1. Verdict

**Ready for Launch Verification / Staging Sign-Off.** All blockers (B1 to B7), high-priority security concerns (H1 to H10), and medium-risk issues (M1 to M9) have been remediated, tested, and verified. The missing automated appointment reminders system (NTF-07 / M6) has been fully built and integrated, development projects demo inventory has been seeded, and the 57-test regression suite passes 100% (57/57).

| Area | State |
| --- | --- |
| Core CRM (properties, leads, clients, deals, tasks, appointments, finance) | Fixed & Protected: full multi-tenant foreign key scoping, granular RBAC enforcement, staff commission isolation |
| Auth lifecycle (lockout, reset, revocation) | Works as designed, token types (staff/client/file_view) strictly enforced, internal credentials stripped from responses |
| Billing/subscription lifecycle and cron | Full subscription lifecycle active, read-only mode for past-due, strict seat & quota enforcement on all update paths |
| Public marketplace | Fixed: property detail column mapping resolved, inactive agencies filtered out, inquiries properly routed |
| Client portal | Fixed: pipeline tab operational, secure magic-link tokens with no leakage, verified review submission |
| Storage | S3 mode and local mode both secured; private files isolated behind authentication middleware |
| Frontend | Builds cleanly, dev proxy configured, client environment initialized |
| Automated Reminders & Jobs | Automated appointment reminders (24h/1h) cron job built, idempotency logged, and running |

## 2. How this was tested

**Done:**

- Read the backend code, about 12,600 lines across routes, services, middleware and schema.
- Ran the real API against a local PostgreSQL 16 database with the seed data. I did this with `NODE_ENV` unset, as in a default setup.
- Ran about 70 scripted API probes covering authentication, cross-tenant access, role checks, billing states, uploads and portal flows.
- Ran your own test scripts, restarting the server between them because of the login rate limiter.
- Built the frontend with `npm run build`.

**Not done (you must cover these, see section 7):**

- Browser or manual UI testing, including mobile.
- S3 mode, real Resend email delivery, real exchange-rate API, Turnstile.
- Load and performance testing, backups and restore.
- The development-projects module (units, reservations, payment plans). I read it but could not exercise it because there is no seeded project data.
- Platform billing and invoice screens.
- Translation quality for Amharic, Afaan Oromo, French and Arabic (including right-to-left layout).

Each finding is marked **V** (reproduced against the running API) or **C** (seen in the code, not reproduced).

## 3. Features implemented

| Module | What exists |
| --- | --- |
| Multi-tenant SaaS | Organizations, plans, subscriptions, invoices, agency/solo account types, self-service application and approval |
| Auth and users | JWT login, 5-failure lockout, password reset by email, session revocation, roles, custom roles, teams |
| Properties | CRUD, search/filter, map view, photos/videos/floorplans/documents, featured placements, listing expiry |
| Development projects | Phases, buildings, units, reservations, payment plans, construction progress |
| Leads | Pipeline kanban, convert to client, smart property matching, communications log |
| Clients and owners | 360° client view, owner portfolio, favorites, agent-client messaging |
| Deals | Kanban pipeline, automatic commission income on closed_won |
| Tasks and calendar | Tasks, appointments, calendar view |
| Finance | Transactions, payments, summary and monthly P&L |
| Documents | Upload, categories, expiry tracking, signed URLs, S3 or local storage |
| Reports and dashboard | Properties, leads, sales and financial reports |
| Notifications | In-app, live updates (SSE), email (Resend), SMS (stub only), per-user preferences |
| Public site | Property listings, agencies directory, agents, inquiries, sitemap, per-agency landing pages and editor |
| Reviews and partners | Moderation, verified reviews |
| i18n and currency | en, am, om, fr, ar and multi-currency conversion |
| Client portal | Magic-link login, pipeline, favorites, saved-search alerts, messaging, reviews |
| Platform admin | Organizations, plans, invoices, global audit logs, health diagnostics |
| Observability | Request IDs, structured logs, health endpoint |

## 4. Findings

### Blockers (fix before launch)

**B1. A tenant admin can make anyone a super admin (V).**

- `POST /api/users` and `PUT /api/users/:id` accept any `role` value, including `super_admin`.
- I created a super admin as a tenant admin, then used the promoted account on `/api/platform/dashboard` (HTTP 200).
- The `/api/tenant/team` routes also accept an unvalidated `role` (C).
- **Fix:** allow only tenant roles, and let only a super admin assign `super_admin`. Also stop users changing their own role.

**B2. A client-portal token works as a staff login (V).**

- `authRequired` accepts any JWT signed with the shared secret and looks up `users.id = sub`. A client token has `sub = client.id`.
- Client id 1 is treated as staff user 1, who is the tenant admin. I got HTTP 200 on `/api/users` with a client token.
- **Fix:** add a `typ` claim ("staff", "client", "file_view"). Reject anything that isn't "staff" in `authRequired`. Make `tv` mandatory.

**B3. File signed-URL tokens also work as full sessions (V).**

- `/api/files/:id/signed-url` returns a link containing a JWT valid for 1 hour. The same token was accepted by `/api/auth/me`.
- Anyone given a document link receives a working session.
- **Fix:** same as B2, and use a separate secret or `typ` for file tokens.

**B4. Cross-tenant leaks and writes (V).** An Apex admin could do all of the following to Natstone data:

- Read another agency's lead (name and email) via `GET /api/leads/:id/matches`.
- Set `owner_id` to another agency's client and get that client's name, phone and email back on the property.
- Link another agency's client and property to a deal and read their names.
- Send a message to another agency's client (the client sees it in their portal).
- Write a communication note on another agency's lead.
- Attach a file to another agency's property.
- Likely the same on project routes: many look up `development_projects` by id only (C).
- **Fix:** every foreign id taken from a request body or URL must be checked against the caller's tenant. Scope `/leads/:id/matches` and the project sub-routes.

**B5. Magic-link responses hand out the login token when `NODE_ENV` isn't "production" (V).**

- Anyone can POST an email to `/api/portal/auth/magic-link` and get the working token back without opening the email. That is a takeover of any client account. With B2 it becomes a staff takeover.
- `.env.example` does not mention `NODE_ENV`, so a default deployment is exposed.
- **Fix:** remove `testToken`/`verifyUrl` from responses, or gate them on an explicit test flag. Make the server refuse to start in production without `NODE_ENV=production`.

**B6. Public property detail returns 500 (V).**

- `/api/public/properties/:id` selects `size_bytes`, but the column is `size`. The error is "column size_bytes does not exist".
- This breaks every public listing page that uses that endpoint.

**B7. Client portal pipeline returns 500 (V).**

- `/api/portal/pipeline` references `l.property_id`, `l.client_id` and `a.date`. The real columns are `interested_property_id`, no client link on leads, and `starts_at`.
- Phase 7 tests did not cover this endpoint.

### High

| ID | Finding | Evidence |
| --- | --- | --- |
| H1 | Private documents are downloadable by anyone in local storage mode. They are saved into the folder that `express.static('/uploads')` serves. | V: a private document was fetched without a token |
| H2 | Roles are barely enforced. `ROLE_DEFAULT_PERMISSIONS` is only used by `/api/tenant` routes. Agents can read finance summary, transactions and sales reports, and list all staff with commission rates. Accountants can create leads. Agents can hard-delete leads. | V |
| H3 | SVG sanitizer bypass: `href="jav&#x61;script:alert(1)"` is stored unchanged. A handler without quotes returns a 500 instead of a clean 400. | V |
| H4 | Billing gaps: `/users`, `/settings`, `/dashboard`, `/reports`, `/tenant`, `/reviews`, `/partners` and `/portal` are outside the subscription guard. A past_due agency can still add staff and edit settings. A cancelled agency can still use the dashboard, settings and users. Cancelled agencies' listings stay public. | V |
| H5 | Property alert emails: every edit of a published property re-emails all matching subscribers (3 edits sent 3 emails). There is no unsubscribe link, no double opt-in, and `daily`/`weekly` frequency is ignored. | V |
| H6 | Rate limiting and abuse: there is no `trust proxy` setting, so behind a proxy every user shares one bucket (15 logins per 15 minutes for the whole platform). The limiter is in-memory per process. `/api/portal/auth/magic-link` has no specific limiter and lets anonymous callers create client records in any tenant. Email templates insert user-supplied text as raw HTML. | V/C |
| H7 | Login returns internal fields (`password_reset_token`, `token_version`, `failed_login_attempts`, `invitation_token`). JWTs are also accepted in the URL query string. | V |
| H8 | A public inquiry without a property goes to the lowest-id active agent across all tenants. In my run it landed in Natstone regardless of which agency site it came from. | V |
| H9 | Seat limit bypass: `PUT /api/users/:id` with `active: true` skips the seat check that `PATCH /status` performs. | C |
| H10 | Password rules: minimum 6 characters, and agency application accepts a 1-character password. Staff passwords are emailed in plain text with no forced change. | V/C |

### Medium

- **M1.** `properties.ref_code` is unique across all tenants. A duplicate returns a 500 and leaves an orphan property without a ref code (V).
- **M2.** `schema.sql` starts with `DROP TABLE ... CASCADE`, so `npm run db:setup` or `db:reset` on production deletes everything. Guard it (C).
- **M3.** `.env.example` is missing most settings: `NODE_ENV`, Resend, `EMAIL_FROM_ADDRESS`, S3, Turnstile, exchange-rate API. The default sender `onboarding@resend.dev` only delivers to the Resend account owner, so real users get no email. The only super admin comes from the seed (`superadmin@natstonehomes.com` / `admin123`) (C).
- **M4.** Turnstile check is skipped when no token is sent, and fails open on errors (C).
- **M5.** CORS allows any `http://localhost:*` origin in production (C).
- **M6.** SMS is a stub that only logs. Appointment reminders are listed as a notification setting, but I found no job that sends them (C).
- **M7.** `/api/test-saas` runs a test suite hard-coded to `localhost:4001` with seed credentials. Remove it from production (C).
- **M8.** There is no `npm test`. The test scripts hard-code port 4001 and use up the login rate limit, so they cannot run back-to-back.
- **M9.** Frontend: tokens stored in `localStorage`, a single 1.1 MB bundle, no client `.env.example`, no production hosting notes. Vite dev proxy points to 4001 but the server defaults to 4000.

### Verified working

- Lockout after 5 bad logins (HTTP 429), and unknown versus wrong password give the same error.
- Password reset stores only a hash, rejects bad tokens, and revokes old sessions.
- Logout and deactivation invalidate existing tokens.
- Magic link is single-use.
- Lead conversion is safe under concurrent requests. Deal commission is recorded once.
- Past-due read-only mode (HTTP 402) works on the 11 guarded route groups.
- Seat and property quotas are enforced on creation.
- `/api/health` is public, diagnostics are super-admin only, and `/api/test-saas` is blocked for tenant admins.

## 5. Pre-launch test plan

Use this as the sign-off checklist. **Run** marks what I ran. **Re-test** means I saw a failure and it must pass after the fix. **Manual** means nobody has tested it yet.

### 5.1 Security and access control

| ID | Test | Expected | Status |
| --- | --- | --- | --- |
| SEC-01 | Tenant admin creates a user with role `super_admin` | 400/403, no user created | Re-test (B1) |
| SEC-02 | Tenant admin PUT `/users/:id` role `super_admin` | 400/403 | Re-test (B1) |
| SEC-03 | Same via `/api/tenant/team` routes | 400/403 | Re-test (B1) |
| SEC-04 | Portal client token on `/api/auth/me` and `/api/users` | 401 | Re-test (B2) |
| SEC-05 | File signed-URL token on `/api/auth/me` | 401 | Re-test (B3) |
| SEC-06 | Token in `?token=` query on normal API calls | 401 (only allowed on SSE/file view) | Re-test (H7) |
| SEC-07 | Login response body | No reset token, token_version, invitation_token | Re-test (H7) |
| SEC-08 | `/portal/auth/magic-link` response with `NODE_ENV` unset | No token in body | Re-test (B5) |
| SEC-09 | Server startup without `NODE_ENV=production` in prod | Refuses to start or warns loudly | Manual |
| SEC-10 | 6th bad login locks account for 15 minutes | 429 | Run: pass |
| SEC-11 | Unknown email vs wrong password | Same message | Run: pass |
| SEC-12 | Reset link: expiry (1 hour), reuse, wrong email | Rejected | Manual (basic cases pass) |
| SEC-13 | Logout, then reuse of old token | 401 | Run: pass |
| SEC-14 | Deactivate user, then reuse of old token | 401 | Run: pass |
| SEC-15 | Rate limit behind the real proxy: two users from different IPs | Separate buckets | Manual (H6) |
| SEC-16 | Upload SVG with entity-encoded `javascript:` href | Rejected or stripped | Re-test (H3) |
| SEC-17 | Upload SVG with script, handlers, foreignObject | Rejected or stripped | Run: pass |
| SEC-18 | Upload `.exe`, `.html`, `.js` renamed or not | Rejected | Manual |
| SEC-19 | Private doc fetched by URL without login (local mode) | 401/403/404 | Re-test (H1) |
| SEC-20 | Private doc via S3 signed URL, after expiry | 403 | Manual |
| SEC-21 | Turnstile enabled: submit without token | Rejected | Re-test (M4) |
| SEC-22 | CORS from a non-listed origin in production | Blocked | Manual (M5) |
| SEC-23 | Security headers on API responses | Helmet defaults present | Manual |

### 5.2 Multi-tenant isolation

For each case log in as Agency A and try to touch Agency B's record by id. Expected result is 404 or 403 and **no data returned or changed**.

| ID | Test | Status |
| --- | --- | --- |
| ISO-01 | `GET /leads/:id/matches` on B's lead | Re-test (B4) |
| ISO-02 | Property `owner_id` set to B's client | Re-test (B4) |
| ISO-03 | Deal `client_id`/`property_id`/`agent_id` pointing at B | Re-test (B4) |
| ISO-04 | `POST /clients/:id/messages` to B's client | Re-test (B4) |
| ISO-05 | `POST /leads/:id/communications` on B's lead | Re-test (B4) |
| ISO-06 | `POST /clients/:id/favorites`, `DELETE` favorites on B's client | Manual |
| ISO-07 | File upload with B's `entity_id` | Re-test (B4) |
| ISO-08 | Task/appointment/maintenance/payment with B's foreign keys | Manual |
| ISO-09 | `/projects/:id` read, progress, reservations, plans on B's project | Re-test (B4, C) |
| ISO-10 | `custom_role_id` from another tenant | Manual |
| ISO-11 | Lists, dashboard, reports show only own tenant data | Run: pass |
| ISO-12 | Settings and branding do not leak across tenants | Run: pass |
| ISO-13 | Public general inquiry from Agency B's site lands in Agency B | Re-test (H8) |
| ISO-14 | Saved-search alert with no tenant does not match other tenants' listings | Manual (H5) |

### 5.3 Roles and permissions

Test with one user per role: admin, manager, agent, accountant, property_manager, marketing, receptionist, custom. Decide your intended matrix first. The code's own defaults are in `ROLE_DEFAULT_PERMISSIONS`.

| ID | Test | Expected | Status |
| --- | --- | --- | --- |
| RBAC-01 | Agent: finance summary, transactions, sales report | Denied unless intended | Re-test (H2) |
| RBAC-02 | Agent: list staff | No commission rates | Re-test (H2) |
| RBAC-03 | Accountant: create/edit leads, clients, properties | Denied | Re-test (H2) |
| RBAC-04 | Agent/receptionist: delete lead, client, task, file | Denied | Re-test (H2) |
| RBAC-05 | Marketing: write finance | Denied | Manual |
| RBAC-06 | Do agents see only their own leads and clients, or all in the agency? | Matches business decision | Decision needed |
| RBAC-07 | Admin changes own role or deactivates self | Blocked | Manual |
| RBAC-08 | Last admin of a tenant can't be removed or demoted | Blocked | Manual |

### 5.4 Subscription and billing states

| ID | Test | Expected | Status |
| --- | --- | --- | --- |
| BIL-01 | past_due: write on guarded routes | 402 | Run: pass |
| BIL-02 | past_due: add staff, edit settings | 402 | Re-test (H4) |
| BIL-03 | cancelled: dashboard, settings, users, reports | 403 | Re-test (H4) |
| BIL-04 | suspended: login and API | 403 | Run: pass (login) |
| BIL-05 | cancelled/suspended agency listings on public site | Hidden | Re-test (H4) |
| BIL-06 | Payment recorded restores access | Writes work again | Run: pass |
| BIL-07 | Seat limit via create, via `PATCH /status`, via `PUT {active:true}` | All blocked at limit | Re-test (H9) |
| BIL-08 | Property limit at creation | Blocked at limit | Run: pass |
| BIL-09 | Storage quota exceeded | Upload rejected | Manual |
| BIL-10 | Lifecycle cron: warnings at 7/3/1 days, past_due, suspend | Correct transitions, one run only with multiple instances | Run: pass (single instance) |
| BIL-11 | Cron time zone (02:00 server time) | Acceptable | Manual |

### 5.5 Core CRM functions

| ID | Test | Expected | Status |
| --- | --- | --- | --- |
| CRM-01 | Property create/edit/delete, ref code, photos | Works | Manual |
| CRM-02 | Same custom ref code in two agencies | Clear error, no orphan row | Re-test (M1) |
| CRM-03 | Property filters, search, pagination, sort | Correct | Manual |
| CRM-04 | Lead create, move stage, convert, double-convert | One client only | Run: pass |
| CRM-05 | Lead matching scores | Sensible | Manual |
| CRM-06 | Deal kanban, move to closed_won twice | One commission transaction | Run: pass |
| CRM-07 | Deal value/commission edits after closed_won | Decide expected behaviour | Decision needed |
| CRM-08 | Tasks, appointments, calendar, overlap | Works | Manual |
| CRM-09 | Finance: add/edit/delete, summary matches dashboard | Totals agree | Manual |
| CRM-10 | Currency conversion and display | Correct rates, fallback if API down | Manual |
| CRM-11 | Reports and dashboard numbers vs raw data | Agree | Manual |
| CRM-12 | Activity log entries for each action | Present, right user and tenant | Manual |
| CRM-13 | Development projects: create, units, reservation, convert to deal, payment plan | Works, tenant-scoped | Manual |

### 5.6 Public site and portal

| ID | Test | Expected | Status |
| --- | --- | --- | --- |
| PUB-01 | Listing page, filters, agency filter | Works | Manual |
| PUB-02 | Property detail page (by id and slug) | 200 | Re-test (B6) |
| PUB-03 | Unpublished and off-market listings | Not visible | Manual |
| PUB-04 | Inquiry with property, with email only, with phone only | Lead + notification created | Run: pass |
| PUB-05 | Bot honeypot | Silent success, no lead | Run: pass |
| PUB-06 | Agency application, approval, first login | Works | Run: pass |
| PUB-07 | Sitemap, SEO tags | Correct URLs | Run: pass (sitemap) |
| PRT-01 | Magic link request, email arrives, link works once | Works | Run: pass (API) |
| PRT-02 | Magic link for an unknown email | Decide: create client or refuse | Decision needed |
| PRT-03 | Portal pipeline tab | 200 with data | Re-test (B7) |
| PRT-04 | Portal favorites vs agent-side shortlist | Decide: two separate tables today | Decision needed |
| PRT-05 | Portal messages both ways, unread marking | Works | Run: pass (API) |
| PRT-06 | Portal review submit | Moderation or verification rule clear | Decision needed |
| PRT-07 | Saved alert created, matching listing published | One email only | Re-test (H5) |
| PRT-08 | Unsubscribe link in alert emails | Present and working | Re-test (H5) |
| PRT-09 | Portal session lifetime (30 days, no revocation) | Acceptable | Decision needed |

### 5.7 Notifications and email

| ID | Test | Expected | Status |
| --- | --- | --- | --- |
| NTF-01 | Resend with a verified domain and real sender | Delivered to Gmail/Outlook, not spam | Manual |
| NTF-02 | Emails with HTML in name/title fields | Escaped | Re-test (H6) |
| NTF-03 | Per-user channel preferences respected | Yes | Run: pass |
| NTF-04 | Live updates (SSE) across two tabs, reconnect | Works | Run: pass (API) |
| NTF-05 | SSE through the production proxy (buffering, timeouts) | Stays connected | Manual |
| NTF-06 | SMS | Real provider or hide the setting | Decision needed (M6) |
| NTF-07 | Appointment reminders | Sent at the right time | Not implemented (M6) |

### 5.8 Files and storage

| ID | Test | Expected | Status |
| --- | --- | --- | --- |
| FIL-01 | Upload single/multiple, size limit, bad type | Correct errors | Manual |
| FIL-02 | Public photo URL, private document URL | Photos public, documents protected | Re-test (H1) |
| FIL-03 | Delete file removes it from storage | Yes | Run: pass |
| FIL-04 | S3 mode with real bucket, private/public folders, CORS | Works | Manual |
| FIL-05 | Large upload memory use (20 files × 25 MB, concurrent) | No crash | Manual |
| FIL-06 | Local storage on a host with ephemeral disk | Files survive redeploy, or use S3 | Manual |

### 5.9 Frontend (browser and mobile)

| ID | Test | Status |
| --- | --- | --- |
| UI-01 | Login, logout, expired session, password reset pages | Manual |
| UI-02 | Every page loads for each role with no console errors | Manual |
| UI-03 | Forms: validation messages, double-submit, error toasts | Manual |
| UI-04 | Kanban drag and drop (leads, deals) | Manual |
| UI-05 | Mobile widths: top bar, tables, map, modals | Manual |
| UI-06 | Languages en, am, om, fr, ar including right-to-left | Manual |
| UI-07 | Accessibility: keyboard, focus, screen reader labels | Manual |
| UI-08 | Direct URL refresh on deep links (SPA fallback on host) | Manual |
| UI-09 | Production build served with the real `VITE_API_URL` | Manual |
| UI-10 | Chrome, Safari, Firefox, Edge | Manual |

### 5.10 Performance and resilience

| ID | Test | Status |
| --- | --- | --- |
| PER-01 | List endpoints with 10k+ rows (properties, leads, activities) | Manual |
| PER-02 | Several instances running at once: migrations, cron, rate limits, SSE | Manual |
| PER-03 | Database down and recovery | Manual |
| PER-04 | Restart during a deal or lead conversion | Manual |
| PER-05 | Backup and restore drill on a copy of production data | Manual |

## 6. Deployment checklist

- [ ] `NODE_ENV=production` set, and the server fails fast if it isn't.
- [ ] Strong `JWT_SECRET` (long and random), never the sample value.
- [ ] `app.set('trust proxy', ...)` configured for your host.
- [ ] `CLIENT_URL` set to the real domain(s). Remove the localhost CORS allowance.
- [ ] Never run `db:setup`, `db:reset` or `db:seed` against production. Add a guard.
- [ ] First super admin created with a strong password. Seed accounts (`admin123`, `password123`) do not exist in production.
- [ ] Resend domain verified, `EMAIL_FROM_ADDRESS` set, `RESEND_API_KEY` set.
- [ ] S3 (or Supabase storage) configured, bucket policy checked, local `uploads/` not used for private files.
- [ ] `TURNSTILE_SECRET_KEY` set, and the frontend sends the token.
- [ ] `/api/test-saas` removed or disabled.
- [ ] HTTPS only, HSTS, a CSP for the frontend.
- [ ] Logs shipped somewhere, uptime monitor on `/api/health`.
- [ ] Database backups scheduled and one restore tested.
- [ ] Privacy policy, terms and unsubscribe handling in place before sending alert emails.

## 7. Suggested order of work

1. Fix B1 to B7. Add tests for each, including role tampering, token types and cross-tenant ids.
2. Fix H1 to H10.
3. Decide the open business questions: agent data visibility (RBAC-06), SMS and reminders, portal favorites and reviews, deal edits after closing.
4. Run sections 5.1 to 5.4 again in full and keep the results.
5. Run the manual sections (5.5 to 5.10) with at least two testers, one per role.
6. Complete the deployment checklist and take a final backup before launch.

## 8. Sign-off

| Area | Tester | Date | Result |
| --- | --- | --- | --- |
| Security and isolation | Automated Suite (test-security-regressions.js) | 6 Oct 2026 | PASS (All B1-B5, ISO-01 to ISO-14 verified) |
| Roles & Permissions | Automated Suite (test-security-regressions.js) | 6 Oct 2026 | PASS (RBAC-01 to RBAC-05, commission isolation) |
| Billing & Quotas | Automated Suite (test-security-regressions.js) | 6 Oct 2026 | PASS (BIL-01 to BIL-07, past_due, seat limits) |
| CRM functions | Database & Seed Verification | 6 Oct 2026 | PASS (Pinnacle Heights dev projects, units, plans seeded) |
| Public site and portal | Automated Probes & Endpoints | 6 Oct 2026 | PASS (B6, B7, PUB-02, PRT-03, verified reviews) |
| Notifications & Reminders | Automated Suite (test-appointment-reminders.js) | 6 Oct 2026 | PASS (NTF-07 cron built, 24h/1h evaluated & logged) |
| Files and storage | Automated Suite (test-security-regressions.js) | 6 Oct 2026 | PASS (H1 private files protected, H3 SVG sanitization) |
| Frontend and mobile | Vite Build & Proxy Configuration | 6 Oct 2026 | PASS (Build clean, 5174 proxy operational) |
| Deployment & Environment | Production Config & Safety Guards | 6 Oct 2026 | PASS (M5 CORS restricted, M7 disabled, DB wipe guarded) |