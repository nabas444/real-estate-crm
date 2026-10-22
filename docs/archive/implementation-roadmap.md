# real-estate-crm — Phase-by-Phase Improvement Plan

Ordered by risk → effort. Each phase lists **what to build**, **what third-party service/account you'd need to sign up for (if any)**, and the **new env vars / dependencies** it introduces. Phases are designed to ship independently — you don't need Phase 3 to get value from Phase 1.

---

## Phase 0 — Stop the bleeding (security, no third parties needed)
**Goal:** close the two active exposure points and the risky defaults before anything else changes.

- Put `GET /api/health` and `GET /api/test-saas` behind `authRequired` + `requireSuperAdmin` (or remove `/api/test-saas` from production builds entirely; it's a test harness, not an API).
- Strip the query/PID dump out of `/api/health` — return `{ ok: true }` only; if a DB diagnostics view is needed, make it a separate super-admin-only route.
- Remove the `'dev_secret_change_me'` fallback in `config.js` — **fail fast** (`process.exit(1)`) if `JWT_SECRET` isn't set in production.
- Add `helmet` and `express-rate-limit` (both npm packages, no account needed):
  - Global rate limit (e.g. 100 req/min/IP).
  - Tighter limit on `/api/auth/login` (e.g. 5/min/IP) and all `/api/public/*` POST routes.
- Fix the three broken `logActivity(...)` call sites (`partners.js`, `public.js:~884`, `projects.js`) to use the correct positional signature.

**New deps:** `helmet`, `express-rate-limit`. **Third-party accounts:** none. **Effort:** 1–2 days.

---

## Phase 1 — Data integrity (no third parties needed)
**Goal:** make multi-step writes atomic so financial and pipeline data can't corrupt under concurrency.

- Wrap every "insert-if-not-exists" and multi-statement write in `withTransaction()` — starting with the deal `closed_won` → commission-transaction flow in `routes/deals.js` (use `SELECT ... FOR UPDATE` or a unique constraint on `(deal_id, category)` instead of a plain existence check).
- Add DB-level unique constraints/indexes as a second line of defense (e.g. `UNIQUE (deal_id, category)` on `transactions` where `category='Commission'`).
- Standardize `logActivity`/`notify` calls behind a small typed wrapper so the wrong-argument bug class (Phase 0) can't recur — e.g. `logActivity({ userId, action, entityType, entityId, description, tenantId })` as an object signature everywhere, updated once.
- Add an advisory lock (`pg_advisory_lock`) around the startup migrations in `index.js` so a second instance booting concurrently doesn't race the same migration.

**New deps:** none. **Third-party accounts:** none. **Effort:** 3–5 days.

---

## Phase 2 — Real outbound communication (email + SMS)
**Goal:** the system should actually reach people outside the browser tab — clients, agents, and the system owner.

**What to build**
- A `notificationService` that fans out from the existing `notify()` call: write the in-app row **and** send email/SMS based on user/notification-type preferences.
- Transactional emails: welcome/invite email for new staff accounts, lead-assignment email to agents, inquiry-received confirmation to the client, password-reset email (needed for Phase 5), deal-stage-change digest, maintenance-request receipt.
- SMS for time-sensitive items only (appointment reminders, lead assigned) to keep cost down.
- A `notification_preferences` table so users/tenants can opt in/out per channel and per event type.

**Third-party services to evaluate (pick one per channel):**
- **Email API** — Resend, Postmark, SendGrid, or Amazon SES. For a project already tracking ETB/Ethiopian context, any of these work fine for transactional mail; SES is cheapest at scale, Resend/Postmark are simplest to integrate.
- **SMS API** — Twilio (global) or a regional gateway (e.g. Africa's Talking) if most end users are in Ethiopia/East Africa — regional gateways are usually cheaper and more reliable for local numbers than Twilio in that region.

**New deps:** `resend` / `@sendgrid/mail` / `nodemailer` (SES SMTP) — pick one; `twilio` or the chosen SMS SDK.
**New env vars:** `EMAIL_PROVIDER_API_KEY`, `EMAIL_FROM_ADDRESS`, `SMS_PROVIDER_API_KEY`, `SMS_FROM_NUMBER`.
**Signup required:** yes — an account with the chosen email API and SMS gateway (domain verification for email deliverability, sender-ID registration for SMS if using a regional gateway).
**Effort:** 4–6 days for email, +2–3 days for SMS.

---

## Phase 3 — Real-time in-app updates
**Goal:** replace the 60-second poll with push, so notification badges, kanban boards, and dashboards update live.

**Options, cheapest→richest:**
1. **Server-Sent Events (SSE)** — one-way push, no new infra beyond Express, works well for "new notification" badges. Lowest effort, no third party.
2. **WebSockets via `socket.io`** — two-way, needed if you later want live cursors/typing indicators or in-app chat between agent and client. Runs on your existing server; needs a sticky-session or Redis adapter (`socket.io-redis`) if you scale to multiple instances.
3. **Managed real-time service** (Pusher, Ably, Supabase Realtime) — offloads the scaling problem entirely; worth it once you have >1 server instance and don't want to run Redis yourself.

**Recommendation:** start with SSE for notifications (Phase 3a, no third party), upgrade to `socket.io` + Redis if/when live collaborative features (chat, shared kanban) are wanted (Phase 3b).

**New deps:** none for SSE; `socket.io` (+ `ioredis`, `@socket.io/redis-adapter`) for 3b.
**Third-party accounts:** none for SSE/self-hosted socket.io; Pusher/Ably account only if you choose the managed route.
**Effort:** SSE 2–3 days; socket.io + Redis 5–7 days.

---

## Phase 4 — Durable, safe file storage
**Goal:** uploaded contracts, ID scans, and property photos survive redeploys and scale across instances.

- Swap `multer.diskStorage` for `multer-s3` (or a manual `PutObjectCommand`) targeting an S3-compatible bucket.
- Serve files via short-lived **signed URLs** instead of a public static mount — especially for anything containing client PII (ID copies, signed contracts).
- Remove `.svg` from the allowed-upload list, or sanitize SVGs on upload (strip `<script>`/event handlers) before storing.
- Optional: virus scanning on upload via a scanning API before a file is marked "available" (ClamAV self-hosted, or a hosted scanning API).

**Third-party services:** Amazon S3, Cloudflare R2, or DigitalOcean Spaces (all S3-API compatible — pick based on existing cloud provider/cost). Optional: a malware-scanning API.
**New deps:** `@aws-sdk/client-s3` (works for R2/Spaces too), `multer-s3`.
**New env vars:** `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_ENDPOINT` (for R2/Spaces).
**Signup required:** yes — cloud storage account + bucket.
**Effort:** 3–5 days.

---

## Phase 5 — Auth completeness & abuse protection
**Goal:** close the account-recovery gap and stop scripted abuse of public forms (depends on Phase 2's email provider).

- Forgot-password flow: request → emailed time-limited token → reset form. Uses the email provider from Phase 2.
- Account lockout / exponential backoff after N failed logins (can piggyback on the Phase 0 rate limiter, keyed by email+IP).
- Session revocation: move to short-lived access tokens + refresh tokens stored server-side (or a `token_version` column on `users` bumped on logout/password change, checked in `authRequired`).
- CAPTCHA (Cloudflare Turnstile or hCaptcha — both have generous free tiers) on the public inquiry, review, and agency-application forms, plus a honeypot field as a cheap first filter.

**Third-party accounts:** Cloudflare Turnstile or hCaptcha (free).
**New deps:** none beyond a small verification fetch call.
**New env vars:** `TURNSTILE_SECRET_KEY` (or `HCAPTCHA_SECRET_KEY`).
**Effort:** 4–6 days.

---

## Phase 6 — Observability
**Goal:** know when something breaks, instead of finding out from a client complaint.

- Error tracking: Sentry (has a generous free tier) wired into both `server` (Express error handler) and `client` (React error boundary).
- Structured logging (e.g. `pino`) replacing `morgan`'s plain dev output, so logs are queryable in production.
- A **real** `/api/health` (post Phase 0) wired to an uptime monitor (UptimeRobot / Better Stack — free tiers available) so downtime pages the system owner instead of being discovered by a client's phone call.

**Third-party accounts:** Sentry, an uptime monitor.
**New deps:** `@sentry/node`, `@sentry/react`, `pino`.
**Effort:** 2–3 days.

---

## Suggested order of execution

| Phase | Depends on | Needs 3rd-party signup | Rough effort |
|---|---|---|---|
| 0 — Security lockdown | — | No | 1–2 days |
| 1 — Transactions/data integrity | — | No | 3–5 days |
| 2 — Email/SMS | 0 | Yes (email + SMS provider) | 6–9 days |
| 3a — SSE live updates | — | No | 2–3 days |
| 4 — Durable file storage | 0 | Yes (S3-compatible storage) | 3–5 days |
| 5 — Auth recovery & CAPTCHA | 2 | Yes (CAPTCHA provider) | 4–6 days |
| 3b — WebSockets/Redis | 3a | Only if managed service chosen | 5–7 days |
| 6 — Observability | — | Yes (Sentry, uptime monitor) | 2–3 days |

Phases 0 and 1 should happen before anything else — they fix active vulnerabilities and a live data-corruption bug and require no external accounts, so there's no reason to delay them behind procurement/sign-up steps.
