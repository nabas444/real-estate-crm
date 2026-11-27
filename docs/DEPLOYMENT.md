# 🚀 Production Deployment Manual — Single-Agency Real Estate CRM

This guide provides end-to-end instructions for deploying your **Single-Agency Real Estate CRM & Public Website** to production.

---

## 🏗️ 1. Architecture Overview

The system consists of three main components:
1. **Frontend Web App (`/client`)**: React 18 + Vite SPA providing the public agency portal (`/`) and internal staff dashboard (`/dashboard`, `/leads`, `/properties`, etc.).
2. **Backend API (`/server`)**: Node.js 20+ Express REST API handling authentication, CRM logic, notifications, cron jobs, and file storage. Single-agency scoped (`tenant_id = 1`, `AGENCY_ID=1`).
3. **Database**: PostgreSQL (v14 to v18). Schema migrations run automatically on startup via `RUN_MIGRATIONS_ON_BOOT=true`.
4. **File Storage**: Object storage (AWS S3, Cloudflare R2, or MinIO) for property images, floorplans, and private contracts.

---

## 🛡️ 2. Production Security Requirements (Pre-Flight Checks)

When `NODE_ENV=production`, the server enforces strict safety checks and **will refuse to start** if any of these are violated:

1. **`JWT_SECRET` Length**: Must be at least 32 characters long.
   - Generate with: `openssl rand -base64 48`
2. **No Default Passwords (`verifyProductionCredentials`)**:
   - The server inspects all admin accounts. If an admin has a known default password (e.g. `admin123`, `password123`, `changeme`), the server halts.
   - Always set a strong, unique password for production.
3. **Storage Provider**:
   - `STORAGE_PROVIDER=s3` is required in production (AWS S3, Cloudflare R2, Supabase Storage, or MinIO). Local disk storage without object storage is rejected.
4. **Exact Client Origin**:
   - `CLIENT_URL` must match your production frontend domain (e.g., `https://crm.youragency.com`). Wildcards (`*`) are rejected.
5. **Verified Sender Email**:
   - `EMAIL_FROM_ADDRESS` must use your real verified agency domain (e.g., `noreply@youragency.com`). Test domains like `resend.dev` are rejected.

---

## 📋 3. Production Environment Variables Reference

### Backend (`server/.env`)
```bash
# ── Core Runtime ──────────────────────────────────────────────
NODE_ENV=production
PORT=4000
AGENCY_ID=1
TRUST_PROXY=1
CLIENT_URL=https://crm.youragency.com

# ── Database Connection ───────────────────────────────────────
DATABASE_URL=postgresql://crm_user:YOUR_STRONG_DB_PASSWORD@localhost:5432/real_estate_crm
DB_SSL=false  # Set to true if using cloud DBs like Supabase, Neon, AWS RDS

# ── Authentication ───────────────────────────────────────────
JWT_SECRET=GENERATE_WITH_OPENSSL_RAND_BASE64_48_MIN_32_CHARS
JWT_EXPIRES_IN=7d

# ── File Storage (S3 / Cloudflare R2) ─────────────────────────
STORAGE_PROVIDER=s3
S3_BUCKET=your-agency-crm-uploads
S3_REGION=us-east-1
S3_ENDPOINT=https://<account_id>.r2.cloudflarestorage.com  # Optional (for Cloudflare R2 / MinIO)
S3_ACCESS_KEY_ID=YOUR_S3_KEY
S3_SECRET_ACCESS_KEY=YOUR_S3_SECRET
S3_FORCE_PATH_STYLE=false

# ── Email Service (Resend or SMTP) ───────────────────────────
EMAIL_FROM_NAME="propertee"
EMAIL_FROM_ADDRESS=noreply@youragency.com
RESEND_API_KEY=re_your_live_resend_api_key

# Or standard SMTP:
# SMTP_HOST=smtp.mailgun.org
# SMTP_PORT=587
# SMTP_USER=postmaster@youragency.com
# SMTP_PASS=YOUR_SMTP_PASSWORD
# SMTP_SECURE=false

# ── Automation & Migrations ──────────────────────────────────
RUN_MIGRATIONS_ON_BOOT=true
```

### Frontend (`client/.env`)
```bash
VITE_API_URL=https://api.youragency.com
```

---

## 🚀 4. Deployment Option A: Single Ubuntu VPS (Docker Compose) [Recommended]

This is the cleanest and easiest self-hosted option. It bundles PostgreSQL, Redis, Backend API, Frontend Nginx, and SSL in one isolated environment.

### Step 1: Server Preparation
Connect to your Ubuntu 22.04 or 24.04 VPS:
```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git ufw

# Install Docker & Docker Compose
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
```

### Step 2: Configure Firewall
```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

### Step 3: Clone Code & Configure Environment
```bash
git clone https://github.com/your-username/real-estate-crm.git /opt/crm
cd /opt/crm

# Create production env file
cp server/.env.example server/.env
nano server/.env
```
*(Ensure all production variables from Section 3 are filled in).*

### Step 4: Configure Frontend Nginx & SSL
Install Certbot for SSL on the host, or use Nginx Proxy Manager / Traefik:
```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot certonly --standalone -d crm.youragency.com -d api.youragency.com
```

### Step 5: Launch Services
```bash
docker compose up -d --build
```

### Step 6: Verify Deployment
```bash
curl -I https://api.youragency.com/api/health
# Expected: HTTP/1.1 200 OK {"ok":true,"status":"healthy",...}
```

---

## 🛠️ 5. Deployment Option B: Ubuntu VPS with PM2 + Nginx (Native)

For users who prefer running Node.js directly on the host without Docker:

### Step 1: Install Node.js 20 & PostgreSQL
```bash
# Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs nginx postgresql postgresql-contrib

# Install PM2 process manager
sudo npm install -g pm2
```

### Step 2: Set up Database
```bash
sudo -u postgres psql
```
```sql
CREATE DATABASE real_estate_crm;
CREATE USER crm_admin WITH ENCRYPTED PASSWORD 'YOUR_STRONG_PASSWORD';
GRANT ALL PRIVILEGES ON DATABASE real_estate_crm TO crm_admin;
ALTER DATABASE real_estate_crm OWNER TO crm_admin;
\q
```

### Step 3: Install & Build Application
```bash
cd /var/www/crm

# Backend setup
cd server
npm ci --omit=dev
npm run db:migrate

# Frontend build
cd ../client
echo "VITE_API_URL=https://api.youragency.com" > .env
npm ci
npm run build
```

### Step 4: Start Backend with PM2
```bash
cd /var/www/crm/server
pm2 start src/index.js --name "crm-api"
pm2 save
pm2 startup
```

### Step 5: Configure Nginx Reverse Proxy
Create `/etc/nginx/sites-available/crm.conf`:
```nginx
# 1. Frontend Web App (SPA)
server {
    listen 80;
    server_name crm.youragency.com;
    root /var/www/crm/client/dist;
    index index.html;

    # Gzip & Security
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml image/svg+xml;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location ~* \.(?:css|js|woff2?|svg|gif|png|jpe?g|webp|avif|ico)$ {
        expires 1y;
        add_header Cache-Control "public, max-age=31536000, immutable";
    }
}

# 2. Backend API
server {
    listen 80;
    server_name api.youragency.com;

    client_max_body_size 50M;

    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```
Enable the site and obtain free SSL certificates:
```bash
sudo ln -s /etc/nginx/sites-available/crm.conf /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx

# Issue Let's Encrypt SSL certificates
sudo certbot --nginx -d crm.youragency.com -d api.youragency.com
```

---

## ☁️ 6. Deployment Option C: Fully Managed Cloud PaaS (Zero Server Maintenance)

| Layer | Recommended Provider | Setup Notes |
| :--- | :--- | :--- |
| **Frontend** | **Vercel** or **Cloudflare Pages** | Connect git repo. Root directory: `client`. Build command: `npm run build`. Output directory: `dist`. Env: `VITE_API_URL=https://api.yourdomain.com`. |
| **Backend API** | **Render** or **Railway** | Connect git repo. Root directory: `server`. Start command: `node src/index.js`. Auto-runs boot migrations. |
| **Database** | **Supabase** or **Neon** | Managed PostgreSQL. Set `DATABASE_URL` and `DB_SSL=true`. |
| **File Storage** | **Cloudflare R2** or **AWS S3** | S3-compatible, zero egress fees (R2). |

---

## 💾 7. Backups, Restores & Operations

### Database Backup
Run an instant JSON snapshot:
```bash
cd server
npm run db:backup
```
Or native PostgreSQL binary dump:
```bash
pg_dump -U crm_admin -d real_estate_crm -F c -b -v -f /backups/crm_$(date +%Y%m%d_%H%M%S).dump
```

### Automated Nightly Backup Cron
Add to crontab (`crontab -e`):
```bash
0 2 * * * cd /var/www/crm/server && npm run db:backup > /var/log/crm_backup.log 2>&1
```

### Rolling Out Updates (Zero-Downtime Deploy)
```bash
cd /var/www/crm
git pull origin main

# Backend update
cd server
npm ci --omit=dev
npm run db:migrate
pm2 reload crm-api

# Frontend update
cd ../client
npm ci
npm run build
```

---

## ❓ 8. Troubleshooting Common Production Issues

| Issue | Cause | Resolution |
| :--- | :--- | :--- |
| `FATAL: Default credential detected in production!` | An admin has password `admin123` or demo email in DB. | Run `node src/scripts/seeds/seed.js` with custom `ADMIN_PASSWORD` or change user's password in DB before starting. |
| `JWT_SECRET is too short (< 32 chars)` | Weak secret in `.env`. | Run `openssl rand -base64 48` and set `JWT_SECRET`. |
| `In production, STORAGE_PROVIDER must be set to "s3"` | Attempting to use local disk without S3. | Provide S3/Cloudflare R2 credentials or configure MinIO. |
| CORS Error: `Not allowed by CORS` | `CLIENT_URL` doesn't match browser domain. | Set `CLIENT_URL=https://crm.youragency.com` in `server/.env`. |
| 404 on page refresh in browser | Missing SPA rewrite rule in Nginx. | Ensure `try_files $uri $uri/ /index.html;` is present in Nginx config. |
