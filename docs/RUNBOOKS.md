# Operational Runbooks & Production Incident Procedures

This document provides actionable, step-by-step procedures for the operations and engineering teams managing the multi-tenant Real Estate CRM SaaS.

---

## 1. Payment Succeeded but Subscription Not Active

### Symptoms
- Tenant reports paying via Telebirr mobile app / USSD, but agency workspace still displays `past_due`, `grace_period`, or `suspended`.
- The webhook endpoint was delayed, rejected due to network blip, or dropped before processing.

### Diagnostic Steps
1. Query the transactions and payment orders:
   ```sql
   SELECT id, out_trade_no, amount, status, telebirr_order_no, raw_payload, created_at, updated_at
   FROM transactions
   WHERE tenant_id = <TENANT_ID>
   ORDER BY created_at DESC LIMIT 5;
   ```
2. Check the automatic reconciliation cron log:
   - The cron runs every 10 minutes (`initTelebirrReconciliationCron`).
   - Search structured logs for `[Telebirr Reconciliation]`.

### Manual Resolution
1. Verify with the Telebirr Merchant Portal that the transaction `out_trade_no` was settled.
2. In the Super Admin portal (`/admin/organizations/:id` -> Subscriptions), or via SQL inside an advisory lock:
   ```sql
   BEGIN;
   -- 1. Mark transaction as completed
   UPDATE transactions
   SET status = 'completed', telebirr_order_no = '<TELEBIRR_TX_ID>', updated_at = NOW()
   WHERE out_trade_no = '<OUT_TRADE_NO>';

   -- 2. Restore active subscription
   UPDATE tenant_subscriptions
   SET status = 'active',
       current_period_end = NOW() + INTERVAL '1 month',
       updated_at = NOW()
   WHERE tenant_id = <TENANT_ID>;

   -- 3. Restore organization status
   UPDATE organizations
   SET status = 'active', updated_at = NOW()
   WHERE id = <TENANT_ID>;

   -- 4. Audit entry
   INSERT INTO activities (user_id, action, entity_type, entity_id, description, meta, tenant_id)
   VALUES (NULL, 'billing.manual_subscription_restore', 'tenant_subscriptions', <TENANT_ID>,
           'Subscription manually restored after verified payment receipt',
           '{"out_trade_no": "<OUT_TRADE_NO>", "verified_by": "Ops"}', <TENANT_ID>);
   COMMIT;
   ```
3. Notify agency admin via email that workspace access has been fully restored.

---

## 2. Tenant Locked Out

### Symptoms
- "Account locked due to 5 consecutive failed login attempts. Please try again in 15 minutes or reset your password."
- Agency admin deactivated or downgraded unintentionally.

### Diagnostic Steps
```sql
SELECT id, email, name, role, active, failed_login_attempts, locked_until, token_version
FROM users
WHERE LOWER(email) = LOWER('<USER_EMAIL>') AND tenant_id = <TENANT_ID>;
```

### Resolution
1. **Unlock failed login attempts immediately**:
   ```sql
   UPDATE users
   SET failed_login_attempts = 0, locked_until = NULL, updated_at = NOW()
   WHERE id = <USER_ID>;
   ```
2. **Reactivate an erroneously deactivated administrator**:
   ```sql
   UPDATE users
   SET active = true, token_version = token_version + 1, updated_at = NOW()
   WHERE id = <USER_ID>;
   ```
3. Direct user to `/login` or trigger a password reset link from `/forgot-password`.

---

## 3. Restore Database from Snapshot Backup

### Overview
Automated daily snapshots are produced using `server/src/scripts/backup.js` and stored with SHA-256 integrity checksums.

### Drill Procedure
1. Locate the backup archive:
   ```bash
   cd server
   ls -la backups/
   ```
2. Perform a dry-run integrity verification:
   ```bash
   node src/scripts/restore.js backups/backup_real_estate_crm_YYYY-MM-DD.json --dry-run
   ```
3. Execute restore against the target database:
   ```bash
   node src/scripts/restore.js backups/backup_real_estate_crm_YYYY-MM-DD.json
   ```
4. Verify table row counts and schema integrity across:
   - `organizations`
   - `users`
   - `properties`
   - `leads`
   - `deals`
   - `tenant_subscriptions`

---

## 4. Rotate Secrets & Production Keys

### Frequency
- Scheduled rotation: Every 90 days.
- Emergency rotation: Immediate upon suspected credential leakage or team departure.

### Rotation Matrix
| Secret Name | Impact of Rotation | Procedure |
|---|---|---|
| `JWT_SECRET` | Invalidates active user login sessions (all users re-login) | 1. Update `JWT_SECRET` in production `.env` / container secret store.<br>2. Restart API instances in rolling fashion.<br>3. Users with cached cookies re-authenticate via `/login` or `ReLoginModal`. |
| `DB_PASSWORD` / `DATABASE_URL` | Zero downtime if rotated with dual-user pattern in Postgres | 1. `CREATE USER app_new WITH PASSWORD '...'; GRANT app_role TO app_new;`<br>2. Update API configuration to new credentials.<br>3. Rolling restart of API nodes.<br>4. Drop or revoke previous database user. |
| `S3_SECRET_ACCESS_KEY` | None (if done dual-key in AWS IAM) | 1. Generate Access Key 2 in AWS IAM console.<br>2. Update `S3_ACCESS_KEY_ID` & `S3_SECRET_ACCESS_KEY` in environment.<br>3. Restart API.<br>4. Deactivate Access Key 1 after verifying media uploads. |
| `TELEBIRR_APP_KEY` | Pending checkout orders during rotation may need signature match | 1. Update Telebirr Developer Console.<br>2. Replace `TELEBIRR_APP_KEY` in API environment.<br>3. Verify sandbox ping before production switch. |
| `TURNSTILE_SECRET_KEY` | Forms reject submissions until updated | 1. Generate new secret key in Cloudflare Dashboard.<br>2. Update client Site Key (`VITE_TURNSTILE_SITE_KEY`) and server `TURNSTILE_SECRET_KEY`.<br>3. Redeploy client & API simultaneously. |

---

## 5. Tenant Data Export & Deletion (GDPR / Regulatory Compliance)

### Exporting Agency Data
Export all structured records belonging to an agency as a comprehensive JSON archive:
```bash
cd server
node src/scripts/export-tenant.js --tenant-id=<TENANT_ID> --output=agency_<TENANT_ID>_export.json
```
The export packages:
- Properties, photos metadata, and pricing history
- Leads, clients, and communication notes
- Deals, commissions, and transaction ledger
- Team accounts (excluding hashed passwords)

### Purging Tenant Data (Right to Be Forgotten)
```sql
BEGIN;
-- Anonymize personally identifiable client and lead contacts
UPDATE clients
SET name = 'Redacted Client', email = 'redacted@privacy.internal', phone = 'REDACTED', notes = NULL
WHERE tenant_id = <TENANT_ID>;

UPDATE leads
SET name = 'Redacted Lead', email = 'redacted@privacy.internal', phone = 'REDACTED', notes = NULL
WHERE tenant_id = <TENANT_ID>;

-- Deactivate all tenant staff logins
UPDATE users
SET active = false, email = id || '_redacted@privacy.internal', phone = NULL, token_version = token_version + 1
WHERE tenant_id = <TENANT_ID>;

-- Mark organization as cancelled & deleted
UPDATE organizations
SET status = 'cancelled', name = '[DELETED AGENCY ' || id || ']', updated_at = NOW()
WHERE id = <TENANT_ID>;

-- Record compliance audit entry
INSERT INTO activities (user_id, action, entity_type, entity_id, description, meta, tenant_id)
VALUES (NULL, 'compliance.tenant_gdpr_purge', 'organizations', <TENANT_ID>,
        'Tenant data anonymized and cancelled pursuant to verified data-subject request',
        '{"processed_by": "Privacy Officer"}', <TENANT_ID>);
COMMIT;
```

---

## 6. Incident Communication & Escalation Template

### Severity Levels
- **P0 - Critical**: Full system outage, billing double-charges, security compromise, or cross-tenant data leak.
- **P1 - Major**: A core module inaccessible (e.g., properties not loading, webhooks failing), mobile unresponsive.
- **P2 - Minor**: Cosmetic UI bugs, non-critical report generation slow.

### Customer Incident Update Template
```markdown
**Status Update: [Service Name] Interruption**

**Status:** Investigating / Identified / Monitoring / Resolved
**Date & Time:** [YYYY-MM-DD HH:MM UTC]
**Incident Reference:** INC-[0001]

**Summary of Impact:**
Between [START TIME] and [END TIME], users may have experienced [brief description, e.g., delays in Telebirr payment confirmations / temporary inability to publish listings].

**Current Status:**
Our engineering team has [identified the root cause / deployed a mitigation]. All systems are operating normally.

**Actions Taken:**
- [Action 1: e.g., Restarted background synchronization workers]
- [Action 2: e.g., Validated ledger integrity across all active agencies]

If you experience any continued issues, please contact our support team at support@natstonehomes.com.
```
