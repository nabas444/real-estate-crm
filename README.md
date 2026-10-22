# Multi-Tenant Real Estate CRM SaaS Platform

A production-grade, multi-tenant Real Estate CRM SaaS designed for real estate agencies, brokers, developers, and platform owners. Tailored for East Africa (featuring native Telebirr payment integration, ETB currency, and Amharic/Oromo localization) while fully equipped for international operations (USD/EUR, English, French, and Arabic RTL).

---

## 1. System Architecture

```mermaid
flowchart TD
    subgraph Clients["Frontends & Portals"]
        WebCRM["Agency CRM & Admin Portal<br/>(React 18 + Vite)"]
        PublicAgency["Public Agency Websites<br/>(Dynamic Tenant Subdomains)"]
        ClientPortal["Client Magic-Link Portal<br/>(Inquiries, Deals, Documents)"]
    end

    subgraph API_Gateway["Node.js / Express API Layer (:4001)"]
        AuthMiddleware["Auth & RBAC Guards<br/>(JWT, CSRF, Token Revocation)"]
        TenantGuard["Tenant Guard & Multi-Tenancy<br/>(req.tenantId Scoping)"]
        RateLimiter["Adaptive Rate Limiting<br/>(User & IP-aware)"]
        Routes["Express API Routes<br/>(Properties, Projects, Leads, Deals, Finance, Billing)"]
        Crons["Background Schedulers<br/>(Advisory Locked: Telebirr, Lifecycle, Reminders)"]
    end

    subgraph Storage_Data["Persistence & External Services"]
        Postgres[("PostgreSQL 16<br/>Multi-tenant Data & Audit Logs")]
        Redis[("Redis 7<br/>Caches & Fan-out")]
        Storage["Storage Service<br/>(AWS S3 / MinIO / Local Disk)"]
        TelebirrGateway["Telebirr Payment Gateway<br/>(RSA Signed API & Webhooks)"]
        EmailService["Transactional Email<br/>(Resend / SMTP)"]
    end

    WebCRM --> AuthMiddleware
    PublicAgency --> Routes
    ClientPortal --> AuthMiddleware
    AuthMiddleware --> TenantGuard --> Routes
    Routes --> Postgres
    Routes --> Storage
    Routes --> TelebirrGateway
    Routes --> EmailService
    Crons --> Postgres
```

---

## 2. Key Features

- **Multi-Tenancy Hierarchy:** Platform Super Admin &rarr; Tenant Agencies &rarr; Agency Staff (Admin, Manager, Agent, Accountant, Property Manager, Marketing, Receptionist, Custom Roles) &rarr; Clients / Property Owners.
- **Strict Tenant Data Isolation:** All database queries are parameterised and strictly scoped via `req.tenantId`. Rows without tenant affiliation or cross-tenant operations are forbidden.
- **Enterprise RBAC:** Granular permission system gating individual actions (e.g. `properties:read`, `deals:write`, `finance:read`, `audit:read`).
- **Billing & Telebirr Hardening:** RSA-SHA256 signature verification, exact-amount validation, replay window protection, automated reconciliation crons, and idempotency tracking.
- **Client Portal:** Passwordless magic-link authentication with single-use notification tickets and token segregation.
- **Security & Session Hardening:** `httpOnly` secure cookies with dual-token CSRF protection, immediate session revocation upon password reset or role change via `token_version`.
- **Localization (5 Languages):** English (`en`), Amharic (`am`), Afaan Oromoo (`om`), French (`fr`), and Arabic (`ar`) with full RTL layout support.

---

## 3. Quick Start (≤ 10 Minutes)

### Option A: Running with Docker Compose (Recommended)

1. **Clone and enter repository:**
   ```bash
   git clone <repo-url> real-estate-crm
   cd real-estate-crm
   ```

2. **Start all services (PostgreSQL, Redis, API, Web, MinIO, MailHog):**
   ```bash
   docker-compose up -d
   ```

3. **Verify running containers:**
   - Web CRM: `http://localhost:5173`
   - Backend API: `http://localhost:4001/api/health`
   - MinIO Object Storage Console: `http://localhost:9001` (user: `minioadmin`, pass: `minioadminpassword`)
   - MailHog Web UI: `http://localhost:8025`

---

### Option B: Local Development Setup

#### Prerequisites
- Node.js 20+
- PostgreSQL 14+ running locally (default port `5432`)

#### 1. Setup Backend (`/server`)
```bash
cd server
cp .env.example .env
npm install

# Initialize PostgreSQL database
# Ensure database 'real_estate_crm' exists:
# createdb -U postgres real_estate_crm
npm run db:migrate

# Start backend development server
npm run dev
```
Backend will start on `http://localhost:4001`.

#### 2. Setup Frontend (`/client`)
```bash
cd ../client
cp .env.example .env
npm install

# Start client development server
npm run dev
```
Frontend will start on `http://localhost:5173` (or `5174`).

---

## 4. Environment Variables Reference

### Backend (`server/.env`)

| Variable | Description | Required in Production | Default |
|---|---|---|---|
| `PORT` | HTTP port for backend server | No | `4000` |
| `NODE_ENV` | Runtime environment (`development`, `test`, `production`) | **Yes** | `development` |
| `DATABASE_URL` | PostgreSQL connection URL | If no PGHOST | - |
| `PGHOST` | PostgreSQL Host | If no DATABASE_URL | `localhost` |
| `PGPORT` | PostgreSQL Port | No | `5432` |
| `PGUSER` | PostgreSQL Username | If no DATABASE_URL | `postgres` |
| `PGPASSWORD` | PostgreSQL Password | If no DATABASE_URL | `postgres` |
| `PGDATABASE` | PostgreSQL Database name | No | `real_estate_crm` |
| `DB_SSL` | Enable SSL for PostgreSQL | **Yes** (in prod) | `false` |
| `JWT_SECRET` | Secret key for JWT signing (&ge; 32 characters) | **Yes** | - |
| `CLIENT_URL` | Client origin URL for CORS and links | **Yes** | `http://localhost:5173` |
| `STORAGE_PROVIDER` | `s3` or `local` | **Yes** (`s3` in prod) | `local` |
| `S3_BUCKET` | AWS S3 / MinIO bucket name | If S3 | - |
| `S3_REGION` | S3 region | No | `us-east-1` |
| `S3_ACCESS_KEY_ID` | AWS / MinIO Access Key | If S3 | - |
| `S3_SECRET_ACCESS_KEY` | AWS / MinIO Secret Key | If S3 | - |
| `TELEBIRR_APP_ID` | Telebirr Merchant Application ID | **Yes** (in prod) | - |
| `TELEBIRR_APP_KEY` | Telebirr Merchant App Key | **Yes** (in prod) | - |
| `TELEBIRR_PUBLIC_KEY` | Telebirr Gateway RSA Public Key | **Yes** (in prod) | - |
| `TELEBIRR_PRIVATE_KEY`| Telebirr Merchant RSA Private Key | **Yes** (in prod) | - |
| `RESEND_API_KEY` | Resend API key for transactional email | If using Resend | - |
| `SMTP_HOST` | SMTP server host | If using SMTP | `localhost` |
| `SMTP_PORT` | SMTP port | If using SMTP | `587` |

### Frontend (`client/.env`)

| Variable | Description | Default |
|---|---|---|
| `VITE_API_URL` | Base URL of the backend API | `http://localhost:4001` |
| `VITE_TURNSTILE_SITE_KEY` | Cloudflare Turnstile public site key | - |

---

## 5. Repository Structure

```
├── .github/
│   └── workflows/
│       └── ci.yml               # Automated CI test and build pipeline
├── client/                      # React 18 + Vite frontend
│   ├── src/
│   │   ├── components/          # Reusable UI & layout components
│   │   ├── pages/               # Application views & dashboards
│   │   ├── context/             # Auth, Permissions, Language contexts
│   │   └── api.js               # API client with CSRF & cookie support
│   ├── Dockerfile               # Multi-stage frontend Docker build
│   └── nginx.conf               # Production Nginx SPA configuration
├── server/                      # Node.js + Express backend
│   ├── src/
│   │   ├── routes/              # Modular Express API endpoints
│   │   ├── middleware/          # Auth, TenantGuard, RBAC, RateLimit, Quotas
│   │   ├── services/            # Telebirr, Storage, Email, SSE, ExchangeRate
│   │   ├── jobs/                # Background crons with PostgreSQL advisory locks
│   │   ├── scripts/             # DB Migrations, Backups, and Security Tests
│   │   └── config.js            # Environment configuration & boot validations
│   ├── Dockerfile               # Multi-stage backend Docker build
│   └── schema.sql               # Base database schema
├── docker-compose.yml           # Local multi-service orchestration
└── REAL_ESTATE_CRM_WORKON_CHECKLIST.md  # Engineering audit & roadmap
```

---

## 6. Testing & Quality Assurance

### Running Security Regression Tests
The security test suite validates 110+ critical security controls (cross-tenant isolation, RBAC role boundaries, payment webhook validation, rate limiting, and backup recovery drills):

```bash
cd server
npm test
```

### Database Backup & Disaster Recovery Drill

Create an encrypted snapshot with SHA-256 checksum:
```bash
cd server
npm run db:backup
```

Verify backup integrity and perform a dry-run restore drill:
```bash
cd server
npm run db:restore -- --file backups/<backup_file>.json --dry-run
```

---

## 7. Production Readiness Checklist

Before taking the platform live:
1. Ensure `NODE_ENV=production` is set in the environment.
2. Ensure `STORAGE_PROVIDER=s3` with verified S3 or MinIO credentials.
3. Validate Telebirr production credentials via boot check (`verifyTelebirrProductionConfig`).
4. Ensure `JWT_SECRET` is at least 32 cryptographically random characters.
5. Verify SSL on PostgreSQL (`DB_SSL=true`).
6. Query Super Admin diagnostic readiness endpoint:
   ```bash
   GET /api/health?detail=true
   # or
   GET /api/health/diagnostics
   ```
   Confirm `configReadiness.status` reports `production_ready`.
