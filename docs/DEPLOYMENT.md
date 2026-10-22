# Production Deployment, Operations & Rollback Runbook

This document details deployment protocols, staging synchronization, rollback runbooks, and secret rotation procedures for the Real Estate CRM SaaS.

---

## 1. Staging & Production Environments

| Component | Staging | Production |
|---|---|---|
| Domain / URL | `staging.crm.domain.com` | `app.crm.domain.com` |
| Database | Isolated RDS/Supabase Postgres (`DB_SSL=true`) | Primary RDS Multi-AZ Postgres (`DB_SSL=true`) |
| Storage | S3 Bucket: `crm-staging-uploads` | S3 Bucket: `crm-production-uploads` (Versioning ON) |
| Telebirr Gateway | Telebirr UAT Sandbox | Telebirr Live Production Gateway |
| Email Service | Resend (test domain / sandbox) | Resend / SMTP (verified production DKIM/SPF) |

---

## 2. Zero-Downtime Deployment Protocol

### Step 1: Pre-Deployment Backup
Before executing any deployment or running schema migrations, perform an automated backup snapshot:
```bash
cd server
npm run db:backup
```
Verify the SHA-256 checksum and ensure the backup archive is stored in durable off-instance storage.

### Step 2: Run Additive Schema Migrations
Migrations are strictly additive (no dropping of active columns or destructive changes while old code is running):
```bash
cd server
npm run db:migrate
```

### Step 3: API Service Rollout
Deploy new backend container image. The healthcheck probe monitors `GET /api/health`. Old containers are drained only after new containers pass health checks.

### Step 4: Frontend Static Asset Rollout
Deploy Vite client build to CDN or Nginx instances. Static asset caching is configured with immutable content hashes (`assets/[name]-[hash].js`), ensuring users on active sessions experience seamless transitions.

### Step 5: Post-Deployment Smoke Test & Readiness Probe
Run an automated query against the diagnostics probe:
```bash
curl -H "Authorization: Bearer <SUPER_ADMIN_TOKEN>" https://api.crm.domain.com/api/health?detail=true
```
Confirm `database.status == "connected"` and `configReadiness.status == "production_ready"`.

---

## 3. Rollback Runbook (Under 5 Minutes)

If a critical issue or regression occurs post-deployment:

### 1. Rollback Frontend & API Images
Revert traffic to previous container images via Docker / container orchestrator:
```bash
# Docker compose rollback example
docker compose pull api:<previous_tag> web:<previous_tag>
docker compose up -d --no-deps api web
```

### 2. Database Recovery (If Schema Corruption or Data Incident)
In the rare event of data corruption:
1. Stop traffic by setting maintenance mode or routing to maintenance page.
2. Locate the pre-deployment snapshot created in Step 1.
3. Perform dry-run validation first:
   ```bash
   npm run db:restore -- --file backups/pre_deploy_backup.json --dry-run
   ```
4. Perform restore:
   ```bash
   npm run db:restore -- --file backups/pre_deploy_backup.json --force
   ```
5. Run the regression test suite to verify data consistency:
   ```bash
   npm test
   ```

---

## 4. Secret Rotation Protocol

### Rotating `JWT_SECRET`
1. When `JWT_SECRET` is updated in the production environment, all active staff sessions and client portal magic links will immediately require re-authentication.
2. Schedule rotation during off-peak hours (e.g. 03:00 AM UTC+3).
3. Update `JWT_SECRET` in secret manager / environment.
4. Perform rolling restart of the API containers.
5. Invalidate client caches if applicable.

### Rotating Telebirr Gateway RSA Keys
1. Generate new 2048-bit RSA keypair.
2. Register the new public key in the Telebirr merchant portal.
3. Update `TELEBIRR_APP_KEY`, `TELEBIRR_PRIVATE_KEY`, and `TELEBIRR_PUBLIC_KEY` in environment variables.
4. Restart API instances.
5. Test a 1 ETB trial payment in Telebirr sandbox/live before opening general subscriptions.
