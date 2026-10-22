# real-estate-crm — Communication & Data-Flow Audit

Repo: `github.com/nabas444/real-estate-crm` (Node/Express + PostgreSQL API, React/Vite client)
Scope of this audit: **notifications, real-time updates, DB write reliability, cross-user/client communication, public-facing forms, and error handling** — the "plumbing" that connects users, clients and the system owner.

---

## 1. Strengths

| Area | What's good | Where |
|---|---|---|
| **Multi-tenant RBAC** | Clean role→permission map (`super_admin/admin/manager/agent/accountant/...`), tenant scoping enforced per-query via `req.tenantId`, super-admin tenant simulation via header | `middleware/auth.js` |
| **Parameterized SQL everywhere** | All queries use `$1,$2...` placeholders — no string-concatenated SQL found, so classic SQL injection risk is low | `db.js`, all routes |
| **Transaction helper exists** | `withTransaction()` is correctly implemented (BEGIN/COMMIT/ROLLBACK, client release in `finally`) | `db.js` |
| **`notify()` / `logActivity()` never throw** | Both helpers swallow their own errors so a notification failure can't crash the primary request | `util/helpers.js` |
| **Lead intake → CRM pipeline works end-to-end** | Public portal inquiry creates a `leads` row, auto-assigns an agent (falls back to any active agent/manager), and logs an activity | `routes/public.js` |
| **Currency service has a graceful fallback** | If the external exchange-rate API is unreachable, hardcoded `FALLBACK_RATES` keep currency conversion working | `services/exchangeRateService.js` |
| **File upload has type + size limits** | `multer` whitelist of extensions and a configurable `MAX_UPLOAD_MB` | `middleware/upload.js` |
| **Review moderation queue** | Public review submissions land as `status: 'pending'` rather than going live immediately | `routes/public.js` |
| **Sensible input validation on some public forms** | Reviews and inquiries do check required fields, rating bounds, comment length | `routes/public.js` |

---

## 2. Weaknesses

### 2.1 Notifications are in-app only, and barely wired up
- There is **no email, SMS, push, or WebSocket dependency in `server/package.json` or `client/package.json` at all** — no `nodemailer`, `sendgrid`, `twilio`, `socket.io`, `ws`, `web-push`, `firebase`. Every "notification" is a row in the `notifications` table read by the logged-in browser.
- The client polls `GET /api/notifications` every **60 seconds** via `setInterval` (`client/src/components/Layout.jsx`) — not real-time, and silent if the tab isn't open.
- `notify()` (the function that inserts a notification) is called from only **3 places in the entire codebase**: `leads.js` (agent assignment) and two spots in `public.js` (portal inquiry, project inquiry). Nothing notifies anyone when:
  - a task is assigned or due
  - an appointment is booked, moved or cancelled
  - a deal changes stage (other than creating a commission transaction)
  - a maintenance request is filed
  - a payment/transaction is recorded
  - a review is submitted and needs moderation
  - a client/owner sends any kind of message
- **No channel reaches anyone outside the app.** A client who submits a "Contact the agent" inquiry has no way to know their message was received beyond whatever the frontend shows once — there's no confirmation email/SMS to the client, and the agent only finds out if they happen to check the CRM.
- There is no way to message a **specific client back** from within the CRM at all — no client-facing email/SMS thread, no "reply to this lead" feature.

### 2.2 Database writes are not transactional — real data-integrity risk
- `withTransaction()` exists in `db.js` but **is called nowhere in the codebase** (`grep -rl withTransaction routes/ scripts/` returns nothing). Every "create X, then update Y, then insert Z" flow runs as separate, non-atomic statements.
- Concrete bug found: `PATCH /api/deals/:id/stage` (`routes/deals.js`) does **check-then-insert without a transaction** to avoid double-creating a commission transaction when a deal is marked `closed_won`:
  ```js
  const existing = await one(`SELECT 1 FROM transactions WHERE deal_id = $1 AND category = 'Commission'`, ...);
  if (!existing) { await query(`INSERT INTO transactions ...`); }
  ```
  Two concurrent requests (double-click, retry after timeout, two tabs) can both pass the `existing` check before either insert lands → **duplicate commission recorded**, i.e. real financial data corruption. Same TOCTOU pattern likely applies elsewhere any "insert if not exists" logic appears (e.g. `routes/finance.js`, `routes/projects.js`).
- If any statement in a multi-step flow (property update + lead notify + activity log) fails partway, earlier statements are **not rolled back** — the database can be left in an inconsistent state (e.g., inquiry counter incremented but no lead created, if the lead insert fails after the property update).

### 2.3 Audit/activity log is inconsistently wired — the log you'd use to reconstruct "who did what" is broken in places
`logActivity(userId, action, entityType, entityId, description, meta, tenantId)` is a **positional** function, but it's called inconsistently:
- `routes/partners.js` and one call in `routes/public.js` (line ~884) call it as `logActivity({ action: ..., entityType: ... })` — passing an **object as `userId`**. This means `action`, `entityType`, `entityId`, `description` all end up `undefined` in the actual insert; only `meta`/`tenantId` positions are wrong too. The row gets written, but with garbage/empty fields.
- `routes/projects.js` calls it as `logActivity(req, 'create', 'development_project', ...)` — passing the **Express `req` object** where a numeric `userId` is expected.
- Everywhere else (`deals.js`, `auth.js`, `leads.js`) it's called correctly with `req.user.id`.

Net effect: the activity/audit trail — which is the closest thing this system has to a communication record between users — **silently loses information for reviews, partner actions, and project/development updates**, three of the more collaborative parts of the app.

### 2.4 Public/unauthenticated endpoints expose operational and security-sensitive data
- `GET /api/health` (no auth) **kills** any Postgres session that's been "idle in transaction" for >5s (`pg_terminate_backend`) and **returns the full list of currently running queries, PIDs and wait states** to anyone who requests it. This is a live information-disclosure endpoint and a self-inflicted DoS lever (repeated hits keep terminating in-flight transactions).
- `GET /api/test-saas` (no auth) runs the **full multi-tenant isolation test suite on demand** — publicly triggerable, DB-intensive, and its output could leak tenant-isolation internals to an outside caller.
- `JWT_SECRET` falls back to the hardcoded string `'dev_secret_change_me'` if the env var isn't set (`config.js`) — if this ships to production without the env var configured, anyone can forge tokens.
- No rate limiting or CAPTCHA anywhere (`express-rate-limit`/`helmet` are not dependencies) — `/api/auth/login`, `/api/public/inquiries`, `/api/public/reviews`, and `/api/public/agencies/apply` are all open to brute-force / spam / scripted abuse with no throttling.

### 2.5 Auth flow is incomplete for a system that has to "communicate" with locked-out users
- **No "forgot password" / password-reset flow exists at all.** If a client-facing employee forgets their password, there is no self-service path — someone has to manually reset it in the DB, which is itself a communication gap between the system owner and their staff.
- No account lockout after repeated failed logins.
- No session/token revocation — JWTs are valid for 7 days with no server-side blacklist, so "logging out" a compromised account isn't actually possible without rotating `JWT_SECRET` for everyone.
- Password minimum is 6 characters, no complexity requirement.

### 2.6 File handling is not production-durable
- Uploads are written to local disk (`server/uploads/`) and served via `express.static`. On any stateless/ephemeral hosting (Heroku dynos, containers, most PaaS) **uploaded files vanish on redeploy or restart**, and won't be shared across multiple server instances if the app is ever scaled horizontally.
- `.svg` is in the allowed upload extension list; SVGs served directly from the same origin can carry embedded `<script>` and are a known stored-XSS vector.
- No virus/malware scanning on uploaded documents (deal contracts, ID copies, etc.).
- No backups/versioning of uploaded files.

### 2.7 Client ↔ server resilience is minimal
- `client/src/api.js` is a bare `fetch` wrapper: **no retry, no timeout, no offline queueing, no request de-duplication**. A slow or dropped connection just hangs or throws, and package.json shows **no react-query/SWR/axios** — every screen manages its own loading/error state by hand, so this is inconsistent across the app.
- Auth token lives in `localStorage` (not an httpOnly cookie), which is readable by any injected script — combined with no CSP/helmet, this raises XSS-to-account-takeover risk.
- On a 401 the client force-redirects to `/login` immediately, discarding any unsaved form input the user had in progress.

### 2.8 Startup-time migrations with no locking
`index.js` runs three schema/data migrations (`migrateTenantBranding`, `runAccountTypesMigration`, `runI18nCurrencyMigration`) automatically every time the server boots, with no advisory lock. If ever deployed with more than one instance/replica starting at once, migrations can run concurrently against the same database.

---

## 3. Summary — biggest risks by impact

1. **Silent communication failures**: clients and staff have no reliable way to know something happened (new lead, task assigned, deal moved) unless they're staring at the CRM tab.
2. **Financial data can duplicate** under concurrent requests (deal commission race condition) — no transactions anywhere.
3. **Two unauthenticated ops endpoints** actively leak DB internals and can be used to disrupt the database.
4. **No account-recovery story** — a locked-out user has no path back in except a manual DB edit.
5. **Uploaded files are not durable** in any real cloud deployment.
