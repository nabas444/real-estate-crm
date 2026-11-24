# propertee — Single-Agency Real Estate CRM & Public Portal

A production-grade, single-agency Real Estate CRM and public marketing website designed specifically for propertee. Includes comprehensive property management, off-plan developments, CRM lead pipelines, client portals, finance tracking, and team role administration.

---

## 1. System Architecture

```mermaid
flowchart TD
    subgraph Clients["Frontends & Portals"]
        WebCRM["Agency CRM & Dashboard<br/>(React 18 + Vite)"]
        PublicAgency["Public Agency Marketing Portal<br/>(Properties, Projects, Inquiries)"]
        ClientPortal["Client Magic-Link Portal<br/>(Inquiries, Deals, Documents)"]
    end

    subgraph API_Gateway["Node.js / Express API Layer (:4001)"]
        AuthMiddleware["Auth & RBAC Guards<br/>(JWT, CSRF, Token Revocation)"]
        AgencyConfig["Single Agency Scoping<br/>(Configured Agency ID)"]
        RateLimiter["Adaptive Rate Limiting<br/>(User & IP-aware)"]
        Routes["Express API Routes<br/>(Properties, Projects, Leads, Deals, Finance, Users)"]
        Crons["Background Schedulers<br/>(Appointment Reminders, Data Retention)"]
    end

    subgraph Storage_Data["Persistence & External Services"]
        Postgres[("PostgreSQL 16<br/>CRM Database & Audit Logs")]
        Storage["Storage Service<br/>(AWS S3 / MinIO / Local Disk)"]
        EmailService["Transactional Email<br/>(Resend / SMTP)"]
    end

    WebCRM --> AuthMiddleware
    PublicAgency --> Routes
    ClientPortal --> AuthMiddleware
    AuthMiddleware --> AgencyConfig --> Routes
    Routes --> Postgres
    Routes --> Storage
    Routes --> EmailService
    Crons --> Postgres
```

---

## 2. Key Features

- **Single-Agency Operation:** Dedicated exclusively to propertee. No external agency registrations, public directories, subscriptions, or marketplace overhead.
- **Single Owner Administration:** The `admin` role is the primary owner with unrestricted operational control. Staff roles (`manager`, `agent`, `accountant`, `property_manager`, etc.) allow fine-grained team collaboration.
- **Public Marketing Website:** Beautiful showcase of agency properties, off-plan development projects, agent directory, interactive map analytics, testimonials, and contact inquiries.
- **CRM & Deal Pipeline:** End-to-end lead tracking, property viewing scheduling, pipeline stages, activity logging, and task reminders.
- **Client Magic-Link Portal:** Passwordless client access for reviewing deals, reservations, and shared documents.
- **Security & Session Hardening:** `httpOnly` secure cookies with dual-token CSRF protection, immediate session revocation upon password reset or role change via `token_version`.
- **Localization (5 Languages):** English (`en`), Amharic (`am`), Afaan Oromoo (`om`), French (`fr`), and Arabic (`ar`) with full RTL layout support.

---

## 3. Quick Start

### Prerequisites
- Node.js 20+
- PostgreSQL 14+ running locally (default port `5432`)

### 1. Setup Backend (`/server`)
```bash
cd server
cp .env.example .env
npm install

# Run database migrations
npm run db:migrate

# Optional: seed initial admin account (and demo data)
npm run db:seed
# or with demo properties and leads:
# npm run db:seed -- --with-demo

# Start backend development server
npm run dev
```
Backend will start on `http://localhost:4001` (or configured `PORT`).

### 2. Setup Frontend (`/client`)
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
| `PORT` | HTTP port for backend server | No | `4001` |
| `NODE_ENV` | Runtime environment (`development`, `test`, `production`) | **Yes** | `development` |
| `AGENCY_ID` | Primary agency identifier | No | `1` |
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
| `RESEND_API_KEY` | Resend API key for transactional email | If using Resend | - |
| `SMTP_HOST` | SMTP server host | If using SMTP | `localhost` |
| `SMTP_PORT` | SMTP port | If using SMTP | `587` |

### Frontend (`client/.env`)

| Variable | Description | Default |
|---|---|---|
| `VITE_API_URL` | Base URL of the backend API | `http://localhost:4001` |
| `VITE_TURNSTILE_SITE_KEY` | Cloudflare Turnstile public site key | - |

---

## 5. Testing & Quality Assurance

### Running Regression Tests
```bash
cd server
npm test
```

### Database Backup & Disaster Recovery Drill

Create a full snapshot with SHA-256 checksum:
```bash
cd server
npm run db:backup
```

Verify backup integrity and perform a dry-run restore drill:
```bash
cd server
npm run db:restore -- --file backups/<backup_file>.json --dry-run
```
