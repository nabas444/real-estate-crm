# real-estate-crm — Strengths, Weaknesses & Phased Improvement Roadmap

Based on a direct read of `nabas444/real-estate-crm` (MERN-ish stack: Express + PostgreSQL API in
`/server`, React + Vite client in `/client`). This is a multi-tenant real‑estate SaaS: a
**Super Admin** (platform owner) manages many **Agencies/Organizations (tenants)**, each with its own
**Agents/Staff**, **Properties**, **Leads/Clients**, **Deals**, and public marketing pages where
website visitors submit inquiries.

---

## 1. Strengths

| Area | What's good |
|---|---|
| **Multi-tenancy model** | Real `organizations` / `tenant_id` isolation pattern across almost every table and route (`req.tenantId` resolved centrally in `middleware/auth.js`), plus a dedicated `test-multi-tenant-isolation.js` script and a live `/api/test-saas` endpoint to catch cross-tenant data leaks. This is a solid architectural foundation most portfolio CRMs skip. |
| **Role & permission system** | Granular `ROLE_DEFAULT_PERMISSIONS` map (admin/manager/agent/accountant/property_manager/marketing/receptionist) plus **custom roles** (`roles` table + `custom_role_id`) and per-user permission overrides. `requireRole`, `requirePermission`, `requireSuperAdmin`, `requireAgencyAccount` middlewares are clean and reusable. |
| **SaaS billing data model already exists** | `organizations.status` already supports `prospect → trial → active → past_due → grace_period → suspended → cancelled`, and `tenant_subscriptions` already has `trial_ends_at`, `current_period_start/end`. The *schema* anticipates exactly the lifecycle you're asking for — it's just not wired up to logic yet (see Weaknesses). |
| **Self-service agency application flow exists** | `POST /api/public/agencies/apply` lets a prospect sign up (agency or solo agent), auto-creates an inactive user + a `trial` subscription + an org in `prospect` status, ready for Super Admin approval (`POST /api/platform/organizations/:id/approve`). |
| **Platform dashboard is genuinely useful** | `/api/platform/dashboard` computes MRR/ARR, plan breakdown, billing-model breakdown, recent agencies, recent activity, recent invoices — real SaaS metrics, not just a placeholder. |
| **Audit trail** | A consistent `logActivity(...)` call is threaded through almost every mutating route, feeding a real `activities`/audit-log table and a Super Admin **Global Audit Log** page. |
| **Domain breadth** | Properties, Projects (off-plan units), Leads, Clients, Deals, Tasks, Appointments, Maintenance, Owners, Partners, Reviews, Finance (transactions/payments), Reports, multi-currency (`exchangeRateService`), and i18n/translations are all modeled — this is a wide, well-thought-out real-estate domain, not a toy CRM. |
| **Public marketing site is data-driven** | The landing page (`/api/public/config`, hero/stats/social/partners/testimonials/services) is tenant-configurable JSON rather than hardcoded, which is good for a white-label SaaS product. |
| **Reasonable baseline hygiene** | Passwords hashed with `bcryptjs`, JWT auth, parameterized SQL everywhere (no obvious SQL injection), file-upload extension allow-list with size limits, CORS origin allow-list. |

---

## 2. Weaknesses (mapped to what you asked about)

### 2.1 Agency onboarding & Super Admin communication flow
- **No notification to anyone when an agency applies.** `agencies/apply` only writes an `activities` row. The Super Admin has to *remember to check* the platform dashboard/audit log — there's no in-app "🔔 New agency application" ping, and definitely no email/SMS.
- **No notification to the applicant either**, at submission *or* at approval/rejection. The applicant gets a synchronous JSON message in the browser and then silence — they don't know their account exists, isn't active yet, or was approved, unless they happen to try logging in.
- **No rejection path at all.** There's `approve`, but no `reject`/`request-more-info` endpoint or status, and no reason/notes field surfaced back to the applicant.
- **No email verification.** Anyone can type any email into the application form; nothing confirms the applicant actually owns that inbox before an admin account is provisioned for it.

### 2.2 Notifications
- **In-app only, DB-polled every 60s** (`client/src/components/Layout.jsx`), nothing pushed. If the browser tab is closed, the user never finds out.
- **No email channel at all** — confirmed: no `nodemailer`/`SendGrid`/`Resend`/`Postmark`/`SES` dependency anywhere in `server/package.json`.
- **No SMS/push/webhook channel.**
- **Notifications aren't staged/severity-aware.** Every notification is a flat `{title, body, link}` row — there's no concept of "reminder", "warning", "critical", no de-duplication, no digest/batching, no per-user notification preferences (channel opt-in/out).
- Only one producer of notifications currently exists in the whole codebase (`public.js` inquiry → agent notification). Nothing notifies on deal stage changes, task due dates, appointment reminders, lead re-assignment, review submissions, etc., even though the UI has a bell icon ready for it.

### 2.3 Real payment system
- **No payment gateway integration exists** (`grep` across the repo confirms zero references to Stripe, PayPal, Chapa, Telebirr, M-Pesa, Flutterwave, or any processor SDK).
- `finance.js` `/payments` and `platform.js` `/invoices` are **manual bookkeeping only**: a staff member types in "status: paid" by hand. There's no checkout link, no hosted payment page, no card/mobile-money capture, and critically **no webhook endpoint**, so nothing can react automatically to a real payment event even if one happened elsewhere.
- No idempotency keys, no payment intents, no partial/refund handling, no receipts/PDF generation, no tax handling.

### 2.4 OTP / verification
- **Zero OTP infrastructure.** No OTP table, no code-generation/expiry logic, no SMS or email OTP sender, and login (`auth.js`) is plain email+password with no 2FA, no device/session tracking, no "new device" alert.
- **No password-reset flow** (server or client) — confirmed no `/forgot-password` route on the backend and no matching page in `client/src/pages`. If a user forgets their password, an admin has to manually reset it in the DB.
- Password policy is minimal (`new_password.length < 6` — 6 characters is weak for an admin-heavy B2B SaaS).

### 2.5 Subscription lifecycle & access enforcement (the "payment deadline" flow you described)
This is the biggest structural gap relative to what you asked for:
- The schema already has `past_due`, `grace_period`, `suspended` and `current_period_end`/`trial_ends_at`, but **nothing in the codebase ever reads the clock**. There is no scheduled job, cron, or even a lazy "check on login" comparison of `now()` vs `current_period_end`.
- The **only** enforcement point is `organization_status === 'suspended'`, and that status is only ever set **manually** by a Super Admin editing the org/subscription (`PUT /api/platform/subscriptions/:id`). Nothing transitions a tenant into `past_due` → `grace_period` → `suspended` automatically when they miss a payment.
- Consequently: **no pre-deadline warning emails** ("your subscription renews/expires in 7/3/1 days"), **no overdue warning**, **no automatic downgrade of access** (e.g., read-only mode during grace period vs. full lockout when suspended), and **no automatic reactivation** when a late payment is finally recorded.
- No dunning sequence, no invoice PDF/email, no "payment failed, retry" logic.

### 2.6 Client-side ("do clients like agents / can they self-serve") gaps
- **Clients have no login/portal.** The `clients` table is purely an internal CRM record owned by an agent — there is no client-facing account, dashboard, saved-search, or "subscribe to new listings" feature.
- Reviews (`reviews.js`, public submission) are the closest thing to "clients rating agents", but submissions require no verification that the reviewer is a real past client, and there's no way for a client to see the agent's response or follow up.
- No client-agent messaging/chat exists anywhere in the codebase (only "keyword coincidences" like the word *message* in unrelated files — verified there is no socket.io/websocket or chat table).

### 2.7 General security/production-readiness gaps (worth fixing alongside the above)
- `config.js` falls back to a hardcoded `jwtSecret: 'dev_secret_change_me'` if `JWT_SECRET` isn't set — a real risk if someone deploys without configuring env vars.
- No rate limiting (`express-rate-limit` not installed) → login endpoint is brute-forceable.
- No `helmet` / standard security headers.
- SVG is in the allowed upload list, which can carry embedded scripts (stored-XSS risk if ever rendered directly rather than as an `<img>`).
- No automated tests beyond the bespoke multi-tenant isolation/account-type scripts (no unit/integration test framework like Jest/Vitest wired into CI).

---

## 3. Phased Improvement Plan

Each phase is scoped to ship independently and builds on the previous one. Suggested new npm packages are called out per phase.

### Phase 0 — Hardening foundation (prerequisite, ~2-3 days)
Goal: make the base safe enough to layer real money and real user data flows on top of.
- Require `JWT_SECRET` at boot (fail fast if missing in production), remove the insecure fallback.
- Add `helmet`, `express-rate-limit` (especially on `/api/auth/login`, `/api/public/*`), and basic request logging/monitoring (`morgan` already present → add `pino`/`winston` for structured logs, plus **Sentry** for error tracking).
- Add `express-validator` or `zod` for centralized input validation (currently ad hoc per-route checks).
- Add automated tests (Vitest/Jest + supertest) around auth, tenant isolation, and payments once built.
- Environment-based config validation (`envalid` or `zod`), `.env.example` file.

### Phase 1 — Identity: email verification, OTP & password reset
Goal: make sure every account is a real, reachable human before granting access.
- **Email provider integration** (pick one — see §4): transactional email service for verification, password reset, and later notifications/invoices.
- New tables: `email_verifications` (token, expires_at, used_at), `password_resets` (token, expires_at), `otp_codes` (user_id/phone/email, code_hash, purpose, expires_at, attempts).
- Endpoints:
  - `POST /api/auth/register` (or extend `agencies/apply`) → send verification email/OTP before activating admin login.
  - `POST /api/auth/verify-email`, `POST /api/auth/resend-verification`
  - `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`
  - `POST /api/auth/otp/request`, `POST /api/auth/otp/verify` (reusable for login 2FA, phone verification, or sensitive actions like changing payout details)
- Client: Forgot Password page, Verify Email page, OTP input component.
- Raise password policy to 8+ chars with a strength meter; add optional TOTP-based 2FA for admins/super-admin as a stretch goal.

### Phase 2 — Agency application & Super Admin communication flow
Goal: close the loop on onboarding so nothing depends on someone remembering to check a dashboard.
- On `POST /api/public/agencies/apply`:
  - Send the applicant a "we received your application" email immediately (with verification link/OTP from Phase 1).
  - Create an in-app notification **and** an email to every `super_admin` user ("New agency application: {name}").
- Add `POST /api/platform/organizations/:id/reject` (with a `reason` field), and a `changes_requested` status/note.
- On approve/reject: email the applicant automatically with next steps (approve → "your account is live, here's how to log in"; reject → reason + reapply instructions).
- Add a lightweight **internal messaging thread per organization** (`org_messages` table: tenant_id, sender_id/role, body, created_at) so Super Admin ↔ Agency Admin communication (e.g., "please provide your business license") has a home instead of relying on phone/email outside the system.
- Surface an "Applications" queue view for Super Admin with SLA aging (e.g., flag applications pending > 48h).

### Phase 3 — Unified notification engine (in-app + email, then push)
Goal: one place that decides *what* happened and *how* to tell the right people.
- Introduce a `NotificationService` with:
  - `notify(userId, {type, severity, title, body, link, channels})` — writes the existing `notifications` row **and** fans out to email (and later SMS/push) based on user preference + severity.
  - `type` taxonomy: `lead.assigned`, `deal.stage_changed`, `task.due_soon`, `appointment.reminder`, `review.submitted`, `agency.applied`, `agency.approved`, `subscription.trial_ending`, `subscription.payment_due`, `subscription.overdue`, `subscription.suspended`, etc.
- New table: `notification_preferences` (user_id, type, channel, enabled) so users can opt in/out per channel per event type; sensible defaults (billing/security = email always on, activity = in-app only).
- Wire the engine into existing routes that currently only touch `activities` (deals, tasks, appointments, leads reassignment, reviews) so the bell icon actually reflects the whole system, not just portal inquiries.
- Move from 60-second polling to **Server-Sent Events or a lightweight WebSocket** (`socket.io`) for real-time badge updates; keep polling as a fallback.
- Later: add push via **OneSignal** or **Firebase Cloud Messaging** for mobile/web push.

### Phase 4 — Real payment system integration
Goal: replace manual "mark as paid" bookkeeping with actual money movement + automatic reconciliation.
- Pick processor(s) based on target market (see §4). Recommend supporting **at least two rails** given the ETB currency already in the codebase (`transactions.currency default 'ETB'`): a global card processor (Stripe) **and** a regional mobile-money/local processor (e.g., Chapa or Telebirr for Ethiopia, or the appropriate one for your actual market).
- New tables: `payment_intents`/`payment_transactions` (gateway, external_id, amount, currency, status, raw_payload), extend `invoices` with `gateway`, `gateway_invoice_id`, `hosted_invoice_url`.
- Endpoints:
  - `POST /api/platform/invoices/:id/pay` → creates a hosted checkout session / payment link, returns URL to redirect the agency admin to.
  - `POST /api/webhooks/:gateway` (public, signature-verified) → on `payment_succeeded`, mark invoice `paid`, extend `tenant_subscriptions.current_period_end`, flip org status back to `active` if it was `past_due`/`grace_period`, and fire a `subscription.payment_received` notification (Phase 3 engine).
  - `POST /api/webhooks/:gateway` on `payment_failed` → fire `subscription.payment_failed` notification and start the dunning sequence (Phase 5).
- Generate a proper invoice PDF (reuse the existing PDF skill/tooling pattern) and email it on payment.
- Tenant-level payments (`finance.js /payments`, the money agencies collect from *their own* clients) can reuse the same gateway abstraction later as an optional add-on ("Collect rent/deposits online") — worth flagging as a Phase 6+ upsell feature rather than doing it simultaneously with SaaS billing.

### Phase 5 — Subscription lifecycle automation (the deadline/warning/suspension flow you described)
Goal: the system enforces the billing lifecycle without a human watching a calendar.
- Introduce a **scheduler** (`node-cron` for single-instance, or `BullMQ` + Redis if you want retries/observability) running a daily `subscription-lifecycle` job:
  1. **T-7 days / T-3 days / T-1 day before `current_period_end`** (or `trial_ends_at`): send a warning notification (email + in-app) to the agency admin(s) — "renews in 7 days", "renews in 3 days", "renews tomorrow".
  2. **On `current_period_end` passing with invoice unpaid**: set `organizations.status = 'past_due'`, `tenant_subscriptions.status = 'past_due'`, send an overdue email, start a **grace period countdown** (configurable, e.g. 5-7 days).
  3. **During grace period**: optionally restrict to read-only mode (block create/update routes via a new `requireActiveSubscription` middleware while still allowing `GET`s) so the agency doesn't lose data access entirely but can't keep operating fully — send another reminder at T-1 of grace period end.
  4. **Grace period expires unpaid**: set `organizations.status = 'suspended'` (this already blocks login/API access today via existing `middleware/auth.js` and `auth.js` checks) — send a final "account suspended" email with a reactivation payment link.
  5. **On payment received (from Phase 4 webhook) at any point**: immediately flip back to `active`, extend `current_period_end`, send a "you're back!" confirmation.
- Add a `subscription_events` audit table (separate from generic `activities`) so Super Admin can see the full timeline per tenant: warned → past_due → grace_period → suspended → reactivated.
- Build the `requireActiveSubscription` middleware and apply it to all tenant-scoped write routes (properties, leads, deals, etc.) — currently *nothing* stops a tenant from using the product forever even if `status` were manually set to `past_due`, only `suspended` is checked today.
- Super Admin UI: per-organization "Billing Health" panel showing current status, days until action, and a manual override ("extend grace period", "force suspend", "force reactivate") for support cases.

### Phase 6 — Tracking & management of different actor types
Goal: give Super Admin/Agency Admin visibility into *who* is doing *what*, and control over access per actor type.
- Extend the platform dashboard with **per-actor-type breakdowns**: agencies by lifecycle stage (prospect/trial/active/past_due/grace/suspended/cancelled), staff seats used vs. plan limit, solo-agent vs. agency accounts, churn/reactivation trend over time (feed off `subscription_events` from Phase 5).
- Add **user-level activation controls** consistent with the org-level ones: Agency Admin can suspend/reactivate an individual agent (`users.active` already exists — just needs a dedicated endpoint + confirmation UI + notification to that agent) for cases like an agent leaving the agency, independent of the whole org's billing status.
- Add a `last_login_at`/session table so Super Admin can see dormant accounts, and a "seats usage vs. plan `max_users`" hard check when inviting new staff (currently `max_users`/`max_properties` exist on `organizations`/`plans` but nothing enforces them — verify and add enforcement on the "create user"/"create property" routes).
- Optional: exportable CSV/PDF reports per tenant and platform-wide (billing history, activity, usage) for compliance/accounting.

### Phase 7 — Client engagement layer (optional, higher effort)
Goal: turn "clients" from passive CRM records into an engaged, self-serve audience — this is the part of your question about clients "liking"/subscribing.
- Lightweight **client portal** (magic-link login, no password needed) where a client can: view their saved/shortlisted properties, see the status of an inquiry/deal, message their assigned agent, and leave a verified review tied to a real deal/property (fixes the unverifiable-review gap in §2.6).
- "Subscribe to alerts" on the public site: client provides email + search criteria → notification engine (Phase 3) emails them when a matching property is published (`favorites`/new `saved_searches` table + a matcher job).
- Agent-client messaging: simplest version is email-based threads logged into a `client_messages` table; real-time chat via the same `socket.io` channel introduced in Phase 3 is a natural v2.

---

## 4. Third-party integrations you'll want to line up

| Need | Good options | Notes |
|---|---|---|
| **Transactional email** (verification, OTP, invoices, lifecycle warnings) | **Resend**, SendGrid, Postmark, Amazon SES | Resend has the simplest DX and a generous free tier; SES is cheapest at volume but needs more setup (domain verification, sandbox exit). |
| **SMS / OTP** | Twilio, Vonage, **Africa's Talking** (if targeting Ethiopia/East Africa) | Africa's Talking is usually far cheaper/more reliable for East African numbers than Twilio. |
| **Push notifications** | OneSignal, Firebase Cloud Messaging | Only needed once you have a PWA/mobile presence. |
| **Payments — global cards** | Stripe (Billing + Invoicing product fits your SaaS subscription use case almost exactly) | Stripe Billing can actually own most of Phase 5's lifecycle (trial, past_due, dunning) if you're willing to delegate state management to Stripe instead of hand-rolling it — worth evaluating before building your own cron-based dunning engine. |
| **Payments — local/mobile money** | Chapa, Telebirr, ArifPay (Ethiopia), or Flutterwave/Paystack (broader Africa), M-Pesa (Kenya) | Match to your actual target market/currency (`ETB` already default in schema, so Ethiopia-focused rails are likely relevant). |
| **Job scheduling** | `node-cron` (simple), **BullMQ + Redis** (if you want retries, visibility, and to scale workers separately from the API) | BullMQ is the safer long-term choice once dunning/reminder logic matters for revenue. |
| **Real-time** | `socket.io` (simplest to bolt onto existing Express app), or a managed service (Pusher, Ably) if you'd rather not run your own WS infra | |
| **Error monitoring / observability** | Sentry (errors), Better Stack/Grafana+Prometheus (metrics/logs) | |
| **PDF generation** (invoices, reports) | `pdf-lib`/`puppeteer`, or Stripe's built-in hosted invoices if you adopt Stripe Billing | |

---

## 5. Suggested priority order if resourcing is limited

1. **Phase 0** (security hardening) — do this regardless, it's cheap insurance.
2. **Phase 1** (email/OTP/password reset) — unblocks everything else that needs to reach a real inbox.
3. **Phase 3** (notification engine) — build it once, reuse it in every later phase instead of bolting on ad hoc emails per feature.
4. **Phase 5** (subscription lifecycle automation) — this is the core of what you described (payment deadlines → staged warnings → access control) and is now unblocked by 1 & 3. You can actually ship a meaningful version of Phase 5 *before* Phase 4 (real payments) by having Super Admin manually record payments while the automated warning/suspension logic already runs off `current_period_end` — this decouples "get the lifecycle logic right" from "integrate a payment gateway", which is often the slower, more account-setup-heavy part.
5. **Phase 4** (real payment gateway) — once the lifecycle logic and notification engine already work off manually-recorded payments, wiring a webhook to auto-record them is a much smaller, lower-risk change.
6. **Phase 2** (agency onboarding polish) and **Phase 6** (actor tracking/management) can be done in parallel with 4/5 since they're mostly additive UI + notification-engine consumers.
7. **Phase 7** (client portal) last — it's the most product-scope-expanding piece and benefits from every prior phase (auth, notifications, payments) already being solid.
