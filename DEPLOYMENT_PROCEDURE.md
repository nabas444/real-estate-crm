# 🚀 Complete Production Deployment Procedure
## Render + Vercel + Supabase + Cloudflare R2

This guide provides an end-to-end, step-by-step procedure to deploy the **Real Estate CRM & Public Portal** into production using modern cloud infrastructure:

- **Frontend:** [Vercel](https://vercel.com) (React 18 + Vite SPA)
- **Backend API:** [Render](https://render.com) (Node.js 20 Express Service)
- **Database:** [Supabase](https://supabase.com) (Managed PostgreSQL with Connection Pooling)
- **File Storage:** [Cloudflare R2](https://www.cloudflare.com/developer-platform/r2/) (S3-compatible zero-egress object storage)

---

## 🏗️ 1. Architecture Overview

```mermaid
flowchart TD
    subgraph Users["🌐 Users & Visitors"]
        Public["Public Portal Visitors\n(Browse Homes & Cars)"]
        Staff["Agency Staff / Agents\n(CRM Dashboard)"]
        Clients["Clients & Buyers\n(Client Portal)"]
    end

    subgraph Vercel["⚡ Vercel (Frontend SPA)"]
        ClientApp["React 18 + Vite Static Build\n(Root: client/)\nhttps://crm.youragency.com"]
    end

    subgraph Render["🟣 Render (Backend API)"]
        ServerApp["Node.js 20 Express API\n(Root: server/)\nhttps://api.youragency.com"]
        Cron["Automated Crons\n(Reminders, Data Retention)"]
    end

    subgraph Storage["☁️ Cloudflare R2 (Object Storage)"]
        R2["S3-Compatible Bucket\n(Photos, Floorplans, Media)\nhttps://media.youragency.com"]
    end

    subgraph Database["🟢 Supabase (PostgreSQL 16)"]
        DB[("PostgreSQL Database\nDirect / Connection Pooler\nSSL Encrypted")]
    end

    Public --> ClientApp
    Staff --> ClientApp
    Clients --> ClientApp

    ClientApp -->|REST API / HTTPS & CORS| ServerApp
    ServerApp -->|pg Connection Pool + SSL| DB
    ServerApp -->|AWS SDK S3 Put/Get| R2
    ClientApp -->|Stream Images & Media| R2
```

---

## 📋 Recommended Deployment Sequence

To avoid circular dependencies, complete the services in this exact order:

```mermaid
flowchart LR
    Step1["1. Supabase\n(Database)"] --> Step2["2. Cloudflare R2\n(Storage)"]
    Step2 --> Step3["3. Render\n(Backend API)"]
    Step3 --> Step4["4. Vercel\n(Frontend)"]
    Step4 --> Step5["5. Handshake\n(CORS & URLs)"]
```

---

## 🟢 PHASE 1: Supabase Setup (PostgreSQL Database)

### Step 1.1: Create a Supabase Project
1. Log in to [Supabase](https://supabase.com).
2. Click **New Project** and select your organization.
3. Configure project details:
   - **Name:** `realtor-crm-db` (or your agency name)
   - **Database Password:** Click **Generate a password** and copy it somewhere safe.
   - **Region:** Choose the region closest to your target audience (e.g., `Frankfurt (eu-central-1)`, `London`, or `US East`).
   - **Pricing Plan:** Free tier or Pro.
4. Click **Create new project** and wait ~2 minutes for provisioning to complete.

---

### Step 1.2: Obtain Database Connection String
1. In the Supabase Dashboard, go to **Project Settings** (gear icon) -> **Database**.
2. Scroll to the **Connection parameters** section.
3. Select the **URI** tab.
4. You will see two connection modes:
   - **Session / Direct (Port 5432):**
     ```text
     postgresql://postgres.[PROJECT-REF]:[YOUR-PASSWORD]@aws-0-[REGION].pooler.supabase.com:5432/postgres
     ```
   - **Transaction Pooler (Port 6543):**
     ```text
     postgresql://postgres.[PROJECT-REF]:[YOUR-PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres?pgbouncer=true
     ```

> [!TIP]
> **Recommended for Render:** Use the **Transaction Pooler URL (Port 6543 or 5432 via pooler.supabase.com)** because it handles both IPv4 and IPv6 natively, preventing IPv4 connection timeouts on cloud hosts.
> Remember to replace `[YOUR-PASSWORD]` with your actual generated database password!

---

### Step 1.3: Automatic Schema Provisioning
> [!NOTE]
> The backend application includes an **automatic boot migration system**. When the server starts for the first time, it automatically detects that the database is fresh, executes `server/src/schema.sql`, and applies all incremental migrations.
> **You do NOT need to manually copy-paste SQL scripts into Supabase.** The server provisions the database automatically during Phase 3.

---

## ☁️ PHASE 2: Cloudflare R2 Setup (Object Storage)

Cloudflare R2 provides S3-compatible object storage with **zero egress bandwidth fees**, making it ideal for high-resolution property photos, floor plans, and vehicle galleries.

### Step 2.1: Create an R2 Bucket
1. Log in to the [Cloudflare Dashboard](https://dash.cloudflare.com).
2. In the left navigation, click **R2 Object Storage**.
3. Click **Create bucket**.
4. Configure bucket:
   - **Bucket name:** `realtor-agency-uploads` (lowercase letters, numbers, and dashes only).
   - **Location:** Choose **Automatic** or your preferred region.
5. Click **Create Bucket**.

---

### Step 2.2: Generate S3 API Credentials
1. Under **R2 Object Storage** in the sidebar, click **Manage R2 API Tokens** (on the right side).
2. Click **Create API token**.
3. Fill in:
   - **Token name:** `realtor-render-api`
   - **Permissions:** Select **Object Read & Write** (or **Admin Read & Write**).
   - **Specify bucket(s):** Select your newly created bucket (e.g., `realtor-agency-uploads`).
   - **TTL:** Leave as indefinite (forever) unless your compliance policy requires rotation.
4. Click **Create API Token**.
5. **Immediately save the values shown:**
   - **Access Key ID:** (e.g., `a1b2c3d4e5f6...`)
   - **Secret Access Key:** (e.g., `9f8e7d6c5b4a...`)
   - **Endpoint:** Copy the S3 API endpoint URL:
     ```text
     https://<ACCOUNT_ID>.r2.cloudflarestorage.com
     ```

---

### Step 2.3: Enable Public Media Access (Optional / Recommended)
To allow clients and public portal visitors to load uploaded images directly from Cloudflare's global CDN:
1. Click on your bucket name (`realtor-agency-uploads`).
2. Go to the **Settings** tab.
3. Under **Public access**, choose one of the following:
   - **Option A (Custom Domain - Recommended):** Click **Connect Domain** and enter a subdomain (e.g., `media.youragency.com`). Cloudflare manages SSL automatically.
   - **Option B (R2.dev Subdomain):** Click **Allow Access** under **R2.dev Subdomain**. You will get a URL like `https://pub-xxxxxxxxxxxxxxxx.r2.dev`.
4. Copy this public URL. You will use it as `S3_PUBLIC_URL_BASE`.

---

### Step 2.4: Configure R2 Bucket CORS Policy
To allow file uploads and media downloads from your web application:
1. Under your bucket's **Settings** tab, scroll down to **CORS Policy**.
2. Click **Add CORS rule** and paste the following configuration:

```json
[
  {
    "AllowedOrigins": [
      "https://*.vercel.app",
      "https://*.onrender.com",
      "https://crm.youragency.com",
      "https://youragency.com",
      "http://localhost:5173"
    ],
    "AllowedMethods": [
      "GET",
      "PUT",
      "POST",
      "DELETE",
      "HEAD"
    ],
    "AllowedHeaders": [
      "*"
    ],
    "ExposeHeaders": [
      "ETag",
      "Content-Type",
      "Content-Length"
    ],
    "MaxAgeSeconds": 3600
  }
]
```
3. Click **Save**.

---

## 🟣 PHASE 3: Render Setup (Backend API Service)

The backend is an Express Node.js application located in the `server/` directory.

### Step 3.1: Create Web Service on Render
1. Log in to [Render](https://render.com).
2. Click **New +** -> **Web Service**.
3. Connect your GitHub/GitLab repository containing this project.
4. Configure the service:
   - **Name:** `realtor-crm-api`
   - **Region:** Frankfurt, Oregon, or Ohio (pick the region closest to your Supabase DB).
   - **Branch:** `main` (or your primary release branch).
   - **Root Directory:** `server` *(Important: Do not leave blank)*.
   - **Runtime:** `Node`.
   - **Build Command:** `npm ci`
   - **Start Command:** `npm start`
   - **Instance Type:** Starter (recommended for production) or Free.

---

### Step 3.2: Configure Health Check Path
1. Scroll down to **Advanced**.
2. Under **Health Check Path**, enter:
   ```text
   /api/health
   ```
   *(Render will ping this endpoint to verify zero-downtime deploys).*

---

### Step 3.3: Set Environment Variables on Render
Under the **Environment Variables** tab in your Render Web Service, add the following variables:

| Variable | Recommended Value | Notes |
| :--- | :--- | :--- |
| `NODE_VERSION` | `20` | Guarantees Node.js 20 LTS runtime |
| `NODE_ENV` | `production` | Enables production security checks & optimizations |
| `PORT` | `4000` | Port listened by the Express server |
| `DATABASE_URL` | `postgresql://postgres.[REF]:[PASS]@aws-0-[REGION].pooler.supabase.com:6543/postgres?pgbouncer=true` | Copied from Supabase in Phase 1 |
| `DB_SSL` | `true` | Required for Supabase cloud SSL encryption |
| `STORAGE_PROVIDER` | `s3` | Activates S3/R2 storage driver |
| `S3_ENDPOINT` | `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` | Copied from Cloudflare R2 |
| `S3_BUCKET` | `realtor-agency-uploads` | Your Cloudflare R2 bucket name |
| `S3_REGION` | `auto` | Cloudflare R2 region |
| `S3_ACCESS_KEY_ID` | `YOUR_R2_ACCESS_KEY` | Copied from Cloudflare R2 token |
| `S3_SECRET_ACCESS_KEY`| `YOUR_R2_SECRET_KEY` | Copied from Cloudflare R2 token |
| `S3_PUBLIC_URL_BASE` | `https://media.youragency.com` or `https://pub-xxx.r2.dev` | Public URL for uploaded files |
| `S3_FORCE_PATH_STYLE` | `false` | Cloudflare R2 uses subdomain or path-style cleanly |
| `JWT_SECRET` | `openssl rand -base64 48` | **Must be at least 32 characters** (Generate using terminal command) |
| `JWT_EXPIRES_IN` | `7d` | Staff session token duration |
| `CLIENT_URL` | `https://your-app.vercel.app` | Vercel URL (Update in Phase 5 after Vercel deploy) |
| `COOKIE_SAME_SITE` | `none` | Allows cross-origin session cookies between Vercel and Render |
| `TRUST_PROXY` | `1` | Ensures accurate client IP detection behind Render proxy |
| `RUN_MIGRATIONS_ON_BOOT` | `true` | Runs migrations & database setup on boot |
| `EMAIL_FROM_ADDRESS` | `noreply@youragency.com` | Verified sending email domain |
| `ADMIN_EMAIL` | `admin@youragency.com` | Super admin email for initial CRM login |
| `ADMIN_PASSWORD` | `YourSuperSecretPass123!` | Strong password for initial admin account |
| `ADMIN_NAME` | `Managing Broker` | Display name of the initial admin |
| `RESEND_API_KEY` | `re_live_xxxxxxxx` | Optional: Resend API key for transactional emails |

> [!IMPORTANT]
> **Generate a Strong JWT_SECRET:**
> Run this command in your local terminal:
> ```bash
> openssl rand -base64 48
> ```
> Paste the generated string into `JWT_SECRET`. Production mode will refuse to boot if `JWT_SECRET` is shorter than 32 characters.

---

### Step 3.4: Deploy Backend and Verify
1. Click **Create Web Service** (or **Manual Deploy** -> **Deploy latest commit**).
2. Monitor the Render deployment log. You should see:
   ```text
   ==> Starting service with 'npm start'
   [CONFIG] Environment validation passed.
   [Migrations] Fresh database detected. Applying base schema from schema.sql...
   [Migrations] Base schema successfully applied.
   [Migrations] Running full idempotent schema migration pipeline...
   [Migrations] All schema migrations completed successfully.
   [Startup] Initial admin account created for admin@youragency.com
   Real Estate CRM API running on http://localhost:4000
   ```
3. Once the service is **Live**, copy your Render service URL from the top of the dashboard:
   ```text
   https://realtor-crm-api.onrender.com
   ```
4. Test the health endpoint in your browser:
   `https://realtor-crm-api.onrender.com/api/health`
   Should return: `{"status":"ok", ...}`.

---

## ⚡ PHASE 4: Vercel Setup (Frontend Web Application)

The frontend is a React 18 + Vite SPA located in the `client/` directory.

### Step 4.1: Import Project into Vercel
1. Log in to [Vercel](https://vercel.com).
2. Click **Add New...** -> **Project**.
3. Select your Git repository from GitHub/GitLab.
4. In the **Configure Project** screen:
   - **Project Name:** `realtor-crm-portal`
   - **Framework Preset:** `Vite`
   - **Root Directory:** Click **Edit** and choose `client` *(Essential: points Vercel to client/)*.
   - **Build Command:** `npm run build` (Default)
   - **Output Directory:** `dist` (Default)

---

### Step 4.2: Configure Environment Variables
Expand the **Environment Variables** section and add:

| Name | Value | Purpose |
| :--- | :--- | :--- |
| `VITE_API_URL` | `https://realtor-crm-api.onrender.com` | Points all client requests to your Render backend |

*(If you set up a custom domain on Render like `https://api.youragency.com`, use that URL).*

---

### Step 4.3: Deploy and Verify SPA Routing
1. Click **Deploy**.
2. Vercel will install dependencies and compile the bundle in ~1 minute.
3. The repository already includes a pre-configured `client/vercel.json` file which handles:
   - SPA route rewrites (e.g. `/properties`, `/cars`, `/portal`, `/dashboard` all resolve to `/index.html` on browser refresh).
   - Production security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Strict-Transport-Security`).
4. Once deployment succeeds, copy your Vercel URL:
   ```text
   https://realtor-crm-portal.vercel.app
   ```

---

## 🔄 PHASE 5: Cross-Origin Handshake & Final Verification

Now that both frontend and backend are deployed, connect the CORS handshake.

### Step 5.1: Update Render `CLIENT_URL`
1. Go back to your [Render Dashboard](https://dashboard.render.com).
2. Open your `realtor-crm-api` service -> **Environment**.
3. Locate `CLIENT_URL` and update it with your actual Vercel URL:
   ```text
   CLIENT_URL=https://realtor-crm-portal.vercel.app
   ```
   *(If you have custom domains, you can supply multiple comma-separated origins, e.g.: `https://realtor-crm-portal.vercel.app,https://crm.youragency.com`)*
4. Click **Save Changes**. Render will automatically trigger a zero-downtime redeploy.

---

### Step 5.2: Verification Checklist
Verify each core capability to ensure complete production health:

- [ ] **Public Landing Page:** Visit `https://realtor-crm-portal.vercel.app`. Verify properties, cars, currency selector, and header navigation render cleanly.
- [ ] **Admin Login:** Visit `https://realtor-crm-portal.vercel.app/login`.
  - Email: `admin@youragency.com` (from your `ADMIN_EMAIL`)
  - Password: Your `ADMIN_PASSWORD`
  - Verify CRM Dashboard loads with statistics.
- [ ] **Cloudflare R2 File Upload:**
  - Go to **Properties** -> **Add Listing** (or **Vehicles** -> **Add Vehicle**).
  - Upload a property/vehicle photo.
  - Verify the photo appears and inspect the image URL to confirm it is served from your Cloudflare R2 bucket (`https://media.youragency.com` or `https://pub-xxx.r2.dev`).
- [ ] **Client Engagement Portal:**
  - Open an incognito browser tab.
  - Visit `https://realtor-crm-portal.vercel.app/portal`.
  - Request a magic link with an email address.
  - Verify token generation and login workflow.
- [ ] **Deep-Link Page Refresh:**
  - Navigate to `https://realtor-crm-portal.vercel.app/properties`.
  - Press `F5` / Refresh.
  - Verify the page reloads cleanly without 404 errors (handled by `client/vercel.json`).

---

## 🌐 PHASE 6: Custom Domains Setup (Production Branding)

For a fully branded enterprise setup, configure custom domains on your DNS provider (Cloudflare, Namecheap, GoDaddy):

| Purpose | Domain Example | Point To | Platform |
| :--- | :--- | :--- | :--- |
| **Frontend Portal & CRM** | `crm.youragency.com` | `cname.vercel-dns.com` | Vercel Project Settings -> Domains |
| **Backend API** | `api.youragency.com` | `realtor-crm-api.onrender.com` | Render Service Settings -> Custom Domains |
| **Media & Photos** | `media.youragency.com` | Cloudflare R2 Custom Domain | Cloudflare R2 Bucket Settings -> Public Access |

### Shared Root Domain Cookie Hardening:
When both frontend and backend share the same root domain (e.g., `*.youragency.com`):
In Render Environment Variables, set:
```text
COOKIE_DOMAIN=.youragency.com
COOKIE_SAME_SITE=lax
```
This enables first-party cookie sharing across your CRM subdomains with maximum browser security.

---

## 🛠️ PHASE 7: Maintenance & Disaster Recovery

### Automatic Database Backups
- Supabase automatically takes daily backups of your PostgreSQL database with Point-In-Time-Recovery (PITR).
- You can create manual snapshot backups at any time from the Supabase Dashboard: **Database** -> **Backups**.

### Application Updates (CI/CD)
When you commit and push new code to your Git repository:
1. **Frontend:** Vercel automatically detects changes in `client/`, builds the Vite SPA, and updates the CDN globally in seconds.
2. **Backend:** Render automatically detects changes in `server/`, runs `npm ci`, applies any new database migrations via `migrate.js`, and restarts the server with zero downtime.

---

## 🚨 Troubleshooting Common Issues

### 1. `CORS Error: Not allowed by CORS`
- **Cause:** `CLIENT_URL` on Render does not match the exact origin sending the browser request.
- **Fix:** In Render Dashboard -> Environment, ensure `CLIENT_URL` contains the full URL including `https://` without a trailing slash (e.g., `https://realtor-crm-portal.vercel.app`).

### 2. `Database connection timeout (ETIMEDOUT)`
- **Cause:** Cloud hosts attempting to connect to Supabase's direct IPv6 address.
- **Fix:** In Supabase, use the **Transaction Pooler URL** on port `6543` (`*.pooler.supabase.com`), which supports IPv4 routing universally.

### 3. `FATAL: JWT_SECRET is too short`
- **Cause:** Production security check prevents weak JWT signing keys.
- **Fix:** In Render, set `JWT_SECRET` to a string of at least 32 characters generated via `openssl rand -base64 48`.

### 4. `In production, STORAGE_PROVIDER must be set to "s3"`
- **Cause:** The server prevents ephemeral local disk storage in production so images are not lost when containers restart.
- **Fix:** Ensure `STORAGE_PROVIDER=s3`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `S3_ENDPOINT` are populated on Render.

---

*Deployment Guide compiled and verified for production compatibility.*
