# Production Deployment Manual — Step-by-Step Checklist

Follow this checklist to complete the production rollout for the **Realtor Single-Agency CRM & Public Portal**.

---

## 📋 Manual Steps Checklist

### 1. Database Provisioning (Neon / Supabase)
- [ ] Create a new PostgreSQL database on [Neon](https://neon.tech) or [Supabase](https://supabase.com).
- [ ] Copy the connection string (`DATABASE_URL`).
- [ ] Note: Ensure connection pooler is enabled for high concurrency, and SSL is enabled.

### 2. Cloudflare R2 Storage (Property Images & Documents)
- [ ] In the Cloudflare Dashboard, go to **R2** and create a bucket (e.g. `realtor-production-uploads`).
- [ ] In the bucket settings, connect a Custom Domain (e.g. `cdn.example.com` or `media.example.com`) to allow public asset delivery.
- [ ] Go to **R2 > Manage R2 API Tokens** and create an API Token with **Object Read & Write** permissions.
- [ ] Copy the Access Key ID, Secret Access Key, and S3 Endpoint (`https://<ACCOUNT_ID>.r2.cloudflarestorage.com`).

### 3. Email Delivery (Resend)
- [ ] Go to [Resend](https://resend.com) and add your agency domain (e.g. `example.com`).
- [ ] Add the DNS records (DKIM, SPF, MX) at your DNS registrar.
- [ ] Once domain status is **Verified**, generate a Resend API Key.

### 4. Cloudflare Turnstile (Bot Protection)
- [ ] Go to [Cloudflare Turnstile](https://dash.cloudflare.com/?to=/:account/turnstile).
- [ ] Create a new Turnstile widget for your frontend domain.
- [ ] Obtain the **Site Key** (public) and **Secret Key** (private).

### 5. Backend Deployment (Render)
- [ ] Go to [Render Dashboard](https://dashboard.render.com).
- [ ] Click **New > Blueprint** and connect your repository (Render reads `render.yaml`).
- [ ] The web service `realtor-api` will be created from the blueprint.
- [ ] Under the service **Environment** tab, fill in the values for the `sync: false` variables:
  - `DATABASE_URL`
  - `JWT_SECRET` (generate with `openssl rand -base64 48`)
  - `CLIENT_URL` (e.g. `https://app.example.com`)
  - `API_BASE_URL` (e.g. `https://api.example.com`)
  - `COOKIE_DOMAIN` (e.g. `.example.com` with leading dot for cross-subdomain auth)
  - `S3_BUCKET`
  - `S3_ENDPOINT`
  - `S3_ACCESS_KEY_ID`
  - `S3_SECRET_ACCESS_KEY`
  - `S3_PUBLIC_URL_BASE` (e.g. `https://cdn.example.com`)
  - `EMAIL_FROM_ADDRESS` (e.g. `propertee <noreply@example.com>`)
  - `RESEND_API_KEY`
  - `TURNSTILE_SECRET_KEY`
  - `EXCHANGE_RATE_API_KEY` (optional)
  - `SENTRY_DSN_SERVER` (optional)
  - `GOOGLE_TRANSLATE_API_KEY` (optional)

### 6. Frontend Deployment (Vercel)
- [ ] In [Vercel Dashboard](https://vercel.com), click **Add New > Project** and import the repository.
- [ ] Set **Root Directory** to `client`.
- [ ] Framework preset: **Vite**.
- [ ] Build command: `npm run build`.
- [ ] Output directory: `dist`.
- [ ] Add Environment Variables:
  - `VITE_API_URL` (e.g. `https://api.example.com`)
  - `VITE_TURNSTILE_SITE_KEY`
  - `VITE_STRIPE_PUBLIC_KEY` (if billing flows are active)
- [ ] Deploy. SPA routing and security headers will automatically load via `client/vercel.json`.

### 7. DNS Configuration
Add DNS records at your domain registrar/DNS provider:
- [ ] `CNAME` `app.example.com` -> `cname.vercel-dns.com` (Frontend)
- [ ] `CNAME` `api.example.com` -> `realtor-api.onrender.com` (Backend API)
- [ ] `CNAME` `cdn.example.com` -> Cloudflare R2 custom domain

### 8. Database Initialization & Admin Setup
Once your remote database is reachable, run the schema migration and create your primary admin account:

```bash
# In /server:
# 1. Apply clean database schema (safe: will not overwrite if organizations already exists)
DATABASE_URL="postgresql://user:pass@ep-host.region.neon.tech/dbname?sslmode=require" \
npm run db:schema

# 2. Run additive single-agency migrations
DATABASE_URL="postgresql://user:pass@ep-host.region.neon.tech/dbname?sslmode=require" \
npm run db:migrate

# 3. Create your production admin user (must be >= 12 chars and non-default password)
DATABASE_URL="postgresql://user:pass@ep-host.region.neon.tech/dbname?sslmode=require" \
ADMIN_EMAIL="admin@youragency.com" \
ADMIN_NAME="Agency Owner" \
ADMIN_PASSWORD="YourVeryStrongSecretPassword123!" \
npm run admin:create
```

---

## 🔒 Exact Environment Variable Names (No Values)

### Backend (`server`)
```text
NODE_VERSION
NODE_ENV
PORT
AGENCY_ID
TRUST_PROXY
DB_SSL
RUN_MIGRATIONS_ON_BOOT
DATABASE_URL
JWT_SECRET
JWT_EXPIRES_IN
CLIENT_URL
API_BASE_URL
COOKIE_DOMAIN
STORAGE_PROVIDER
S3_BUCKET
S3_REGION
S3_ENDPOINT
S3_ACCESS_KEY_ID
S3_SECRET_ACCESS_KEY
S3_FORCE_PATH_STYLE
S3_PUBLIC_URL_BASE
CRON_TIMEZONE
EMAIL_FROM_ADDRESS
RESEND_API_KEY
TURNSTILE_SECRET_KEY
EXCHANGE_RATE_API_KEY
SENTRY_DSN_SERVER
GOOGLE_TRANSLATE_API_KEY
ADMIN_EMAIL
ADMIN_PASSWORD
ADMIN_NAME
```

### Frontend (`client`)
```text
VITE_API_URL
VITE_TURNSTILE_SITE_KEY
VITE_STRIPE_PUBLIC_KEY
```
