-- ============================================================================
--  REAL ESTATE CRM — PostgreSQL Unified Multi-Tenant Schema
--  Run automatically by `npm run db:setup`.
--  Self-consistent, single-pass bootstrap for fresh database installations.
-- ============================================================================
-- Safety Guard: Prevent accidental data destruction on production / active databases.
-- If organizations table exists with active tenants, abort unless app.allow_destructive_schema_reset is explicitly 'true'.
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'organizations'
  ) THEN
    IF EXISTS (SELECT 1 FROM organizations WHERE status = 'active') THEN
      IF current_setting('app.allow_destructive_schema_reset', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'SAFETY BLOCK: Cannot apply destructive schema.sql (DROP TABLE CASCADE) to a database containing active organizations. Set "SET app.allow_destructive_schema_reset = ''true'';" before executing if this wipe is intentional.';
      END IF;
    END IF;
  END IF;
END $$;

DROP TABLE IF EXISTS client_messages        CASCADE;
DROP TABLE IF EXISTS saved_searches         CASCADE;
DROP TABLE IF EXISTS client_favorites       CASCADE;
DROP TABLE IF EXISTS client_portal_tokens   CASCADE;
DROP TABLE IF EXISTS subscription_events    CASCADE;
DROP TABLE IF EXISTS featured_placements    CASCADE;
DROP TABLE IF EXISTS content_translations   CASCADE;
DROP TABLE IF EXISTS exchange_rates         CASCADE;
DROP TABLE IF EXISTS currency_settings      CASCADE;
DROP TABLE IF EXISTS unit_reservations      CASCADE;
DROP TABLE IF EXISTS payment_plans          CASCADE;
DROP TABLE IF EXISTS construction_updates   CASCADE;
DROP TABLE IF EXISTS project_agents         CASCADE;
DROP TABLE IF EXISTS development_buildings  CASCADE;
DROP TABLE IF EXISTS development_phases     CASCADE;
DROP TABLE IF EXISTS development_projects   CASCADE;
DROP TABLE IF EXISTS reviews                CASCADE;
DROP TABLE IF EXISTS partners               CASCADE;
DROP TABLE IF EXISTS notification_preferences CASCADE;
DROP TABLE IF EXISTS notifications          CASCADE;
DROP TABLE IF EXISTS communications         CASCADE;
DROP TABLE IF EXISTS maintenance            CASCADE;
DROP TABLE IF EXISTS favorites              CASCADE;
DROP TABLE IF EXISTS payments               CASCADE;
DROP TABLE IF EXISTS transactions           CASCADE;
DROP TABLE IF EXISTS appointments           CASCADE;
DROP TABLE IF EXISTS tasks                  CASCADE;
DROP TABLE IF EXISTS deals                  CASCADE;
DROP TABLE IF EXISTS files                  CASCADE;
DROP TABLE IF EXISTS leads                  CASCADE;
DROP TABLE IF EXISTS properties             CASCADE;
DROP TABLE IF EXISTS clients                CASCADE;
DROP TABLE IF EXISTS activities             CASCADE;
DROP TABLE IF EXISTS settings               CASCADE;
DROP TABLE IF EXISTS invoices               CASCADE;
DROP TABLE IF EXISTS tenant_subscriptions   CASCADE;
DROP TABLE IF EXISTS plans                  CASCADE;
DROP TABLE IF EXISTS users                  CASCADE;
DROP TABLE IF EXISTS teams                  CASCADE;
DROP TABLE IF EXISTS roles                  CASCADE;
DROP TABLE IF EXISTS organizations          CASCADE;

-- ----------------------------------------------------------------------------
--  Generic updated_at trigger
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
--  1. ORGANIZATIONS (Tenants / Real Estate Agencies / Individual Brokers)
-- ----------------------------------------------------------------------------
CREATE TABLE organizations (
  id                     SERIAL PRIMARY KEY,
  name                   TEXT NOT NULL,
  slug                   TEXT UNIQUE NOT NULL,
  logo_url               TEXT,
  email                  TEXT,
  phone                  TEXT,
  address                TEXT,
  city                   TEXT,
  website                TEXT,
  status                 TEXT NOT NULL DEFAULT 'active'
                         CHECK (status IN ('prospect', 'trial', 'active', 'past_due', 'grace_period', 'suspended', 'cancelled')),
  billing_model          TEXT NOT NULL DEFAULT 'subscription'
                         CHECK (billing_model IN ('subscription', 'commission', 'hybrid', 'custom')),
  account_type           TEXT NOT NULL DEFAULT 'agency'
                         CHECK (account_type IN ('individual', 'agency')),
  custom_price           NUMERIC(12,2),
  custom_commission_rate NUMERIC(5,2),
  trial_ends_at          TIMESTAMPTZ,
  grace_period_ends_at   TIMESTAMPTZ,
  max_users              INTEGER,
  max_properties         INTEGER,
  notes                  TEXT,
  featured_until         TIMESTAMPTZ,
  default_currency       VARCHAR(10) NOT NULL DEFAULT 'ETB',
  default_language       VARCHAR(10) NOT NULL DEFAULT 'en',
  supported_currencies   JSONB DEFAULT '["ETB","USD","EUR","GBP","AED","SAR"]'::jsonb,
  supported_languages    JSONB DEFAULT '["en","am","om","ar","fr"]'::jsonb,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_organizations_slug ON organizations(slug);
CREATE INDEX idx_organizations_status ON organizations(status);
CREATE TRIGGER trg_organizations_updated BEFORE UPDATE ON organizations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  2. PLANS (SaaS subscription packages)
-- ----------------------------------------------------------------------------
CREATE TABLE plans (
  id              SERIAL PRIMARY KEY,
  name            TEXT NOT NULL,
  code            TEXT UNIQUE NOT NULL,
  description     TEXT,
  base_price      NUMERIC(10,2) NOT NULL DEFAULT 0,
  price_monthly   NUMERIC(10,2) NOT NULL DEFAULT 0,
  price_annual    NUMERIC(10,2) NOT NULL DEFAULT 0,
  billing_cycle   TEXT NOT NULL DEFAULT 'monthly'
                  CHECK (billing_cycle IN ('monthly', 'quarterly', 'yearly', 'custom')),
  commission_rate NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  user_limit      INTEGER NOT NULL DEFAULT 5,
  max_users       INTEGER NOT NULL DEFAULT 5,
  property_limit  INTEGER NOT NULL DEFAULT 100,
  max_properties  INTEGER NOT NULL DEFAULT 100,
  lead_limit      INTEGER NOT NULL DEFAULT 1000,
  storage_gb      INTEGER NOT NULL DEFAULT 10,
  features        JSONB NOT NULL DEFAULT '[]',
  active          BOOLEAN NOT NULL DEFAULT true,
  is_active       BOOLEAN NOT NULL DEFAULT true,
  audience        TEXT NOT NULL DEFAULT 'agency'
                  CHECK (audience IN ('individual', 'agency', 'both')),
  display_order   INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_plans_updated BEFORE UPDATE ON plans
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  3. TENANT SUBSCRIPTIONS (Agency plan bindings & billing status)
-- ----------------------------------------------------------------------------
CREATE TABLE tenant_subscriptions (
  id                     SERIAL PRIMARY KEY,
  tenant_id              INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  plan_id                INTEGER NOT NULL REFERENCES plans(id),
  billing_model          TEXT NOT NULL DEFAULT 'subscription'
                         CHECK (billing_model IN ('subscription', 'commission', 'hybrid', 'custom')),
  billing_cycle          TEXT NOT NULL DEFAULT 'monthly'
                         CHECK (billing_cycle IN ('monthly', 'annual')),
  custom_price           NUMERIC(12,2),
  custom_commission_rate NUMERIC(5,2),
  status                 TEXT NOT NULL DEFAULT 'active'
                         CHECK (status IN ('trial', 'active', 'past_due', 'grace_period', 'suspended', 'cancelled')),
  start_date             DATE NOT NULL DEFAULT CURRENT_DATE,
  renewal_date           DATE,
  trial_ends_at          DATE,
  current_period_start   DATE NOT NULL DEFAULT CURRENT_DATE,
  current_period_end     DATE,
  cancelled_at           TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id)
);
CREATE TRIGGER trg_tenant_subscriptions_updated BEFORE UPDATE ON tenant_subscriptions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  4. INVOICES (Billing ledger for platform subscriptions & commission fees)
-- ----------------------------------------------------------------------------
CREATE TABLE invoices (
  id                SERIAL PRIMARY KEY,
  invoice_number    TEXT UNIQUE NOT NULL,
  tenant_id         INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  subscription_id   INTEGER REFERENCES tenant_subscriptions(id) ON DELETE SET NULL,
  type              TEXT NOT NULL DEFAULT 'subscription'
                    CHECK (type IN ('subscription', 'commission', 'hybrid', 'custom', 'one_time')),
  amount            NUMERIC(12,2) NOT NULL DEFAULT 0,
  base_amount       NUMERIC(12,2) NOT NULL DEFAULT 0,
  commission_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  qualifying_volume NUMERIC(14,2) DEFAULT 0,
  currency          TEXT NOT NULL DEFAULT 'USD',
  status            TEXT NOT NULL DEFAULT 'paid'
                    CHECK (status IN ('draft', 'pending', 'unpaid', 'paid', 'overdue', 'cancelled')),
  period_start      DATE,
  period_end        DATE,
  due_date          DATE,
  paid_at           TIMESTAMPTZ,
  payment_method    TEXT,
  notes             TEXT,
  description       TEXT,
  line_items        JSONB NOT NULL DEFAULT '[]',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_invoices_tenant ON invoices(tenant_id);
CREATE TRIGGER trg_invoices_updated BEFORE UPDATE ON invoices
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  5. ROLES & TEAMS (Tenant RBAC & Agency hierarchy)
-- ----------------------------------------------------------------------------
CREATE TABLE roles (
  id            SERIAL PRIMARY KEY,
  tenant_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  code          TEXT NOT NULL,
  description   TEXT,
  is_system     BOOLEAN NOT NULL DEFAULT false,
  permissions   TEXT[] NOT NULL DEFAULT '{}',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code)
);

CREATE TABLE teams (
  id            SERIAL PRIMARY KEY,
  tenant_id     INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  leader_id     INTEGER,
  description   TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_teams_tenant ON teams(tenant_id);

-- ----------------------------------------------------------------------------
--  6. USERS (Super Admin, Agency Admins, Managers, Agents, Accountants)
-- ----------------------------------------------------------------------------
CREATE TABLE users (
  id                     SERIAL PRIMARY KEY,
  name                   TEXT        NOT NULL,
  email                  TEXT        NOT NULL UNIQUE,
  password_hash          TEXT        NOT NULL,
  phone                  TEXT,
  role                   TEXT        NOT NULL DEFAULT 'agent'
                         CHECK (role IN ('super_admin','admin','manager','agent','accountant','property_manager','marketing','receptionist','custom')),
  title                  TEXT,
  avatar_url             TEXT,
  commission_rate        NUMERIC(5,2) DEFAULT 2.50,
  tenant_id              INTEGER     REFERENCES organizations(id) ON DELETE CASCADE,
  team_id                INTEGER     REFERENCES teams(id) ON DELETE SET NULL,
  custom_role_id         INTEGER     REFERENCES roles(id) ON DELETE SET NULL,
  permissions            TEXT[]      DEFAULT '{}',
  invitation_token       TEXT,
  invitation_accepted_at TIMESTAMPTZ,
  token_version          INT         NOT NULL DEFAULT 1,
  failed_login_attempts  INT         NOT NULL DEFAULT 0,
  locked_until           TIMESTAMPTZ,
  password_reset_token   TEXT,
  password_reset_expires_at TIMESTAMPTZ,
  last_login_at          TIMESTAMPTZ,
  preferred_currency     VARCHAR(10) DEFAULT 'ETB',
  preferred_language     VARCHAR(10) DEFAULT 'en',
  active                 BOOLEAN     NOT NULL DEFAULT true,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_users_tenant ON users(tenant_id);
CREATE INDEX idx_users_active_tenant ON users(tenant_id, active);
CREATE INDEX idx_users_reset_token ON users(password_reset_token);
CREATE INDEX idx_users_last_login ON users(last_login_at);
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  7. DEVELOPMENT PROJECTS & OFF-PLAN MANAGEMENT
-- ----------------------------------------------------------------------------
CREATE TABLE development_projects (
  id                       SERIAL PRIMARY KEY,
  tenant_id                INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name                     TEXT NOT NULL,
  slug                     TEXT NOT NULL,
  description              TEXT,
  project_type             TEXT NOT NULL DEFAULT 'residential',
  status                   TEXT NOT NULL DEFAULT 'under_development',
  developer                TEXT,
  location                 TEXT,
  address                  TEXT,
  latitude                 NUMERIC(10,6),
  longitude                NUMERIC(10,6),
  total_area               NUMERIC(14,2),
  total_buildings          INTEGER DEFAULT 0,
  total_units              INTEGER DEFAULT 0,
  construction_progress    INTEGER DEFAULT 0 CHECK (construction_progress BETWEEN 0 AND 100),
  start_date               DATE,
  expected_completion_date DATE,
  actual_completion_date   DATE,
  starting_price           NUMERIC(14,2) DEFAULT 0,
  currency                 TEXT DEFAULT 'USD',
  featured                 BOOLEAN DEFAULT false,
  published                BOOLEAN DEFAULT true,
  lead_agent_id            INTEGER REFERENCES users(id) ON DELETE SET NULL,
  amenities                TEXT[] DEFAULT '{}',
  cover_image              TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, slug)
);
CREATE INDEX idx_dev_proj_tenant ON development_projects(tenant_id);
CREATE INDEX idx_dev_proj_status ON development_projects(status);
CREATE INDEX idx_dev_proj_pub    ON development_projects(published);

CREATE TABLE development_phases (
  id                       SERIAL PRIMARY KEY,
  tenant_id                INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id               INTEGER NOT NULL REFERENCES development_projects(id) ON DELETE CASCADE,
  name                     TEXT NOT NULL,
  description              TEXT,
  status                   TEXT NOT NULL DEFAULT 'planning',
  progress                 INTEGER DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  start_date               DATE,
  expected_completion_date DATE,
  actual_completion_date   DATE,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_dev_phases_proj ON development_phases(project_id);

CREATE TABLE development_buildings (
  id                    SERIAL PRIMARY KEY,
  tenant_id             INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id            INTEGER NOT NULL REFERENCES development_projects(id) ON DELETE CASCADE,
  phase_id              INTEGER REFERENCES development_phases(id) ON DELETE SET NULL,
  name                  TEXT NOT NULL,
  building_code         TEXT,
  description           TEXT,
  floors                INTEGER DEFAULT 1,
  total_units           INTEGER DEFAULT 0,
  status                TEXT NOT NULL DEFAULT 'under_development',
  construction_progress INTEGER DEFAULT 0 CHECK (construction_progress BETWEEN 0 AND 100),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_dev_bld_proj ON development_buildings(project_id);

CREATE TABLE project_agents (
  id            SERIAL PRIMARY KEY,
  tenant_id     INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id    INTEGER NOT NULL REFERENCES development_projects(id) ON DELETE CASCADE,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role          TEXT NOT NULL DEFAULT 'sales_agent',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, user_id)
);
CREATE INDEX idx_proj_agents_proj ON project_agents(project_id);
CREATE INDEX idx_proj_agents_user ON project_agents(user_id);

CREATE TABLE construction_updates (
  id                  SERIAL PRIMARY KEY,
  tenant_id           INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id          INTEGER NOT NULL REFERENCES development_projects(id) ON DELETE CASCADE,
  title               TEXT NOT NULL,
  description         TEXT,
  progress_percentage INTEGER NOT NULL CHECK (progress_percentage BETWEEN 0 AND 100),
  previous_percentage INTEGER,
  update_date         DATE NOT NULL DEFAULT CURRENT_DATE,
  images              TEXT[] DEFAULT '{}',
  created_by          INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_const_upd_proj ON construction_updates(project_id);
CREATE INDEX idx_const_upd_date ON construction_updates(update_date);

CREATE TABLE payment_plans (
  id                       SERIAL PRIMARY KEY,
  tenant_id                INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id               INTEGER REFERENCES development_projects(id) ON DELETE CASCADE,
  name                     TEXT NOT NULL,
  description              TEXT,
  deposit_percentage       NUMERIC(5,2) DEFAULT 10.00,
  construction_percentage  NUMERIC(5,2) DEFAULT 40.00,
  handover_percentage      NUMERIC(5,2) DEFAULT 50.00,
  post_handover_percentage NUMERIC(5,2) DEFAULT 0.00,
  is_default               BOOLEAN DEFAULT false,
  milestones               JSONB DEFAULT '[]',
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_pay_plans_proj ON payment_plans(project_id);

-- ----------------------------------------------------------------------------
--  8. CLIENTS / CONTACTS
-- ----------------------------------------------------------------------------
CREATE TABLE clients (
  id                SERIAL PRIMARY KEY,
  tenant_id         INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  name              TEXT        NOT NULL,
  type              TEXT        NOT NULL DEFAULT 'buyer'
                                CHECK (type IN ('buyer','seller','tenant','landlord','owner','investor','agent','other')),
  phone             TEXT,
  email             TEXT,
  address           TEXT,
  company           TEXT,
  notes             TEXT,
  assigned_agent_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_clients_tenant ON clients(tenant_id);
CREATE INDEX idx_clients_type ON clients(type);
CREATE TRIGGER trg_clients_updated BEFORE UPDATE ON clients
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  9. PROPERTIES (Listings & Project Units)
-- ----------------------------------------------------------------------------
CREATE TABLE properties (
  id                 SERIAL PRIMARY KEY,
  tenant_id          INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  project_id         INTEGER REFERENCES development_projects(id) ON DELETE CASCADE,
  building_id        INTEGER REFERENCES development_buildings(id) ON DELETE SET NULL,
  phase_id           INTEGER REFERENCES development_phases(id) ON DELETE SET NULL,
  unit_number        TEXT,
  unit_type          TEXT,
  development_status TEXT DEFAULT 'under_construction',
  completion_date    DATE,
  is_project_unit    BOOLEAN DEFAULT false,
  ref_code           TEXT,
  title              TEXT        NOT NULL,
  slug               TEXT,
  type               TEXT        NOT NULL DEFAULT 'house',
  listing_type       TEXT        NOT NULL DEFAULT 'sale'
                                 CHECK (listing_type IN ('sale','rent')),
  price              NUMERIC(14,2) NOT NULL DEFAULT 0,
  currency           VARCHAR(10) NOT NULL DEFAULT 'ETB',
  location           TEXT,
  address            TEXT,
  neighborhood       TEXT,
  bedrooms           INTEGER     DEFAULT 0,
  bathrooms          NUMERIC(4,1) DEFAULT 0,
  floor              INTEGER,
  size_sqft          NUMERIC(12,2),
  year_built         INTEGER,
  parking            INTEGER     DEFAULT 0,
  furnished          BOOLEAN     DEFAULT false,
  description        TEXT,
  features           TEXT[]      DEFAULT '{}',
  status             TEXT        NOT NULL DEFAULT 'available'
                                 CHECK (status IN ('available','reserved','sold','rented','pending','off_market','under_construction','unavailable')),
  featured           BOOLEAN     NOT NULL DEFAULT false,
  featured_until     TIMESTAMPTZ,
  published          BOOLEAN     NOT NULL DEFAULT true,
  marketplace_status       VARCHAR(20) DEFAULT 'unlisted' CHECK (marketplace_status IN ('unlisted', 'pending', 'approved', 'rejected')),
  marketplace_section      VARCHAR(50) DEFAULT 'available',
  marketplace_fee          NUMERIC(12,2) DEFAULT 0,
  marketplace_fee_type     VARCHAR(20) DEFAULT 'fixed',
  marketplace_requested_at TIMESTAMPTZ,
  marketplace_reviewed_at  TIMESTAMPTZ,
  marketplace_reviewed_by  INTEGER     REFERENCES users(id) ON DELETE SET NULL,
  marketplace_notes        TEXT,
  listing_expiry     DATE,
  views              INTEGER     NOT NULL DEFAULT 0,
  inquiries          INTEGER     NOT NULL DEFAULT 0,
  lead_source        TEXT,
  latitude           NUMERIC(10,6),
  longitude          NUMERIC(10,6),
  agent_id           INTEGER     REFERENCES users(id) ON DELETE SET NULL,
  owner_id           INTEGER     REFERENCES clients(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_properties_tenant  ON properties(tenant_id);
CREATE INDEX idx_properties_project ON properties(project_id);
CREATE INDEX idx_properties_building ON properties(building_id);
CREATE INDEX idx_properties_slug    ON properties(slug);
CREATE INDEX idx_properties_status  ON properties(status);
CREATE INDEX idx_properties_type    ON properties(type);
CREATE INDEX idx_properties_agent   ON properties(agent_id);
CREATE INDEX idx_properties_owner   ON properties(owner_id);
CREATE INDEX idx_properties_marketplace ON properties(marketplace_status, marketplace_section);
CREATE UNIQUE INDEX properties_tenant_ref_code_idx ON properties(tenant_id, ref_code) WHERE ref_code IS NOT NULL;
CREATE TRIGGER trg_properties_updated BEFORE UPDATE ON properties
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  10. LEADS
-- ----------------------------------------------------------------------------
CREATE TABLE leads (
  id                     SERIAL PRIMARY KEY,
  tenant_id              INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  name                   TEXT NOT NULL,
  phone                  TEXT,
  email                  TEXT,
  source                 TEXT DEFAULT 'website',
  interested_property_id INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  interested_project_id  INTEGER REFERENCES development_projects(id) ON DELETE SET NULL,
  property_type          TEXT,
  budget_min             NUMERIC(14,2),
  budget_max             NUMERIC(14,2),
  preferred_location     TEXT,
  intent                 TEXT DEFAULT 'buy' CHECK (intent IN ('buy','rent')),
  status                 TEXT NOT NULL DEFAULT 'new'
                         CHECK (status IN ('new','contacted','interested','viewing','negotiation','converted','lost')),
  score                  INTEGER DEFAULT 0,
  assigned_agent_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  notes                  TEXT,
  last_contact           TIMESTAMPTZ,
  next_followup          TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_leads_tenant ON leads(tenant_id);
CREATE INDEX idx_leads_status ON leads(status);
CREATE INDEX idx_leads_agent  ON leads(assigned_agent_id);
CREATE TRIGGER trg_leads_updated BEFORE UPDATE ON leads
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  11. DEALS (Pipeline)
-- ----------------------------------------------------------------------------
CREATE TABLE deals (
  id                  SERIAL PRIMARY KEY,
  tenant_id           INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  title               TEXT NOT NULL,
  client_id           INTEGER REFERENCES clients(id)    ON DELETE SET NULL,
  property_id         INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  project_id          INTEGER REFERENCES development_projects(id) ON DELETE SET NULL,
  unit_reservation_id INTEGER,
  agent_id            INTEGER REFERENCES users(id)      ON DELETE SET NULL,
  stage               TEXT NOT NULL DEFAULT 'new'
                        CHECK (stage IN ('new','qualified','viewing','negotiation','agreement','closed_won','closed_lost')),
  value               NUMERIC(14,2) DEFAULT 0,
  commission          NUMERIC(14,2) DEFAULT 0,
  currency            VARCHAR(10) NOT NULL DEFAULT 'ETB',
  expected_close      DATE,
  payment_status      TEXT DEFAULT 'pending'
                        CHECK (payment_status IN ('paid','partial','pending','overdue')),
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_deals_tenant ON deals(tenant_id);
CREATE INDEX idx_deals_stage ON deals(stage);
CREATE INDEX idx_deals_agent ON deals(agent_id);
CREATE TRIGGER trg_deals_updated BEFORE UPDATE ON deals
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  12. UNIT RESERVATIONS (Off-Plan Booking Ledger)
-- ----------------------------------------------------------------------------
CREATE TABLE unit_reservations (
  id                SERIAL PRIMARY KEY,
  tenant_id         INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id        INTEGER NOT NULL REFERENCES development_projects(id) ON DELETE CASCADE,
  property_id       INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  client_id         INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  lead_id           INTEGER REFERENCES leads(id) ON DELETE SET NULL,
  agent_id          INTEGER REFERENCES users(id) ON DELETE SET NULL,
  payment_plan_id   INTEGER REFERENCES payment_plans(id) ON DELETE SET NULL,
  deal_id           INTEGER REFERENCES deals(id) ON DELETE SET NULL,
  reservation_fee   NUMERIC(14,2) DEFAULT 0,
  agreed_price      NUMERIC(14,2) NOT NULL,
  status            TEXT NOT NULL DEFAULT 'reserved'
                    CHECK (status IN ('reserved', 'under_contract', 'sold', 'cancelled', 'expired')),
  reservation_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  expires_at        DATE,
  notes             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_res_proj ON unit_reservations(project_id);
CREATE INDEX idx_res_prop ON unit_reservations(property_id);

-- ----------------------------------------------------------------------------
--  13. TASKS & FOLLOW-UPS
-- ----------------------------------------------------------------------------
CREATE TABLE tasks (
  id            SERIAL PRIMARY KEY,
  tenant_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  title         TEXT NOT NULL,
  description   TEXT,
  type          TEXT DEFAULT 'follow_up',
  related_type  TEXT,          -- 'lead' | 'client' | 'property' | 'deal'
  related_id    INTEGER,
  assigned_to   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  priority      TEXT DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
  status        TEXT DEFAULT 'pending' CHECK (status IN ('pending','completed')),
  due_date      TIMESTAMPTZ,
  reminder_at   TIMESTAMPTZ,
  completed_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_tasks_tenant ON tasks(tenant_id);
CREATE INDEX idx_tasks_status ON tasks(status);
CREATE INDEX idx_tasks_due    ON tasks(due_date);
CREATE TRIGGER trg_tasks_updated BEFORE UPDATE ON tasks
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  14. APPOINTMENTS / VIEWINGS
-- ----------------------------------------------------------------------------
CREATE TABLE appointments (
  id            SERIAL PRIMARY KEY,
  tenant_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  title         TEXT NOT NULL,
  client_id     INTEGER REFERENCES clients(id)    ON DELETE SET NULL,
  property_id   INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  agent_id      INTEGER REFERENCES users(id)      ON DELETE SET NULL,
  starts_at     TIMESTAMPTZ NOT NULL,
  ends_at       TIMESTAMPTZ,
  location      TEXT,
  type          TEXT DEFAULT 'viewing' CHECK (type IN ('viewing','meeting','call','other')),
  status        TEXT DEFAULT 'scheduled'
                  CHECK (status IN ('scheduled','confirmed','completed','cancelled','no_show')),
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_appts_tenant ON appointments(tenant_id);
CREATE INDEX idx_appts_start ON appointments(starts_at);
CREATE TRIGGER trg_appts_updated BEFORE UPDATE ON appointments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  15. FINANCE — TRANSACTIONS (Income & Expenses)
-- ----------------------------------------------------------------------------
CREATE TABLE transactions (
  id            SERIAL PRIMARY KEY,
  tenant_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  kind          TEXT NOT NULL CHECK (kind IN ('income','expense')),
  category      TEXT NOT NULL,
  amount        NUMERIC(14,2) NOT NULL DEFAULT 0,
  currency      VARCHAR(10) NOT NULL DEFAULT 'ETB',
  date          DATE NOT NULL DEFAULT CURRENT_DATE,
  description   TEXT,
  deal_id       INTEGER REFERENCES deals(id)      ON DELETE SET NULL,
  property_id   INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  project_id    INTEGER REFERENCES development_projects(id) ON DELETE SET NULL,
  agent_id      INTEGER REFERENCES users(id)      ON DELETE SET NULL,
  created_by    INTEGER REFERENCES users(id)      ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_transactions_tenant ON transactions(tenant_id);
CREATE INDEX idx_tx_kind ON transactions(kind);
CREATE INDEX idx_tx_date ON transactions(date);
CREATE UNIQUE INDEX idx_transactions_deal_commission ON transactions(deal_id) WHERE category = 'Commission' AND deal_id IS NOT NULL;
CREATE UNIQUE INDEX idx_transactions_deal_sales_commission ON transactions(deal_id) WHERE category = 'sales_commission' AND deal_id IS NOT NULL;

-- ----------------------------------------------------------------------------
--  16. FINANCE — PAYMENTS
-- ----------------------------------------------------------------------------
CREATE TABLE payments (
  id            SERIAL PRIMARY KEY,
  tenant_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  client_id     INTEGER REFERENCES clients(id)    ON DELETE SET NULL,
  property_id   INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  deal_id       INTEGER REFERENCES deals(id)      ON DELETE SET NULL,
  amount        NUMERIC(14,2) NOT NULL DEFAULT 0,
  currency      VARCHAR(10) NOT NULL DEFAULT 'ETB',
  method        TEXT DEFAULT 'bank_transfer',
  due_date      DATE,
  paid_at       DATE,
  status        TEXT DEFAULT 'pending'
                  CHECK (status IN ('paid','partial','pending','overdue')),
  reference     TEXT,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_payments_tenant ON payments(tenant_id);
CREATE INDEX idx_payments_status ON payments(status);
CREATE TRIGGER trg_payments_updated BEFORE UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  17. FILES (Photos, floorplans, documents, avatars, signed storage keys)
-- ----------------------------------------------------------------------------
CREATE TABLE files (
  id               SERIAL PRIMARY KEY,
  tenant_id        INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  original_name    TEXT NOT NULL,
  stored_name      TEXT NOT NULL,
  url              TEXT NOT NULL,
  mime_type        TEXT,
  size             BIGINT,
  entity_type      TEXT NOT NULL,
  entity_id        INTEGER NOT NULL,
  category         TEXT NOT NULL DEFAULT 'document',
  doc_type         TEXT,
  expiry_date      DATE,
  notes            TEXT,
  sort_order       INTEGER DEFAULT 0,
  storage_provider TEXT NOT NULL DEFAULT 'local',
  storage_key      TEXT,
  is_private       BOOLEAN NOT NULL DEFAULT false,
  uploaded_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_files_entity ON files(entity_type, entity_id);
CREATE INDEX idx_files_tenant ON files(tenant_id);
CREATE INDEX idx_files_storage ON files(storage_provider, storage_key);

-- ----------------------------------------------------------------------------
--  18. FAVORITES / SHORTLISTS
-- ----------------------------------------------------------------------------
CREATE TABLE favorites (
  id            SERIAL PRIMARY KEY,
  tenant_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  client_id     INTEGER REFERENCES clients(id)    ON DELETE CASCADE,
  property_id   INTEGER REFERENCES properties(id) ON DELETE CASCADE,
  note          TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (client_id, property_id)
);
CREATE INDEX idx_favorites_tenant ON favorites(tenant_id);

-- ----------------------------------------------------------------------------
--  19. MAINTENANCE
-- ----------------------------------------------------------------------------
CREATE TABLE maintenance (
  id               SERIAL PRIMARY KEY,
  tenant_id        INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  property_id      INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  tenant_client_id INTEGER REFERENCES clients(id)   ON DELETE SET NULL,
  title            TEXT NOT NULL,
  problem          TEXT,
  priority         TEXT DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
  assigned_to      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  cost             NUMERIC(14,2) DEFAULT 0,
  status           TEXT DEFAULT 'reported'
                     CHECK (status IN ('reported','assigned','in_progress','completed')),
  reported_at      DATE DEFAULT CURRENT_DATE,
  completed_at     DATE,
  notes            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_maintenance_tenant ON maintenance(tenant_id);
CREATE TRIGGER trg_maintenance_updated BEFORE UPDATE ON maintenance
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  20. COMMUNICATIONS (Interaction history)
-- ----------------------------------------------------------------------------
CREATE TABLE communications (
  id            SERIAL PRIMARY KEY,
  tenant_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  client_id     INTEGER REFERENCES clients(id) ON DELETE CASCADE,
  lead_id       INTEGER REFERENCES leads(id)   ON DELETE CASCADE,
  type          TEXT DEFAULT 'note'
                  CHECK (type IN ('call','email','message','meeting','viewing','note')),
  direction     TEXT DEFAULT 'outbound',
  subject       TEXT,
  body          TEXT,
  occurred_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_comms_tenant ON communications(tenant_id);
CREATE INDEX idx_comms_client ON communications(client_id);
CREATE INDEX idx_comms_lead   ON communications(lead_id);

-- ----------------------------------------------------------------------------
--  21. NOTIFICATIONS
-- ----------------------------------------------------------------------------
CREATE TABLE notifications (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER REFERENCES users(id) ON DELETE CASCADE,
  tenant_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  type          TEXT DEFAULT 'info',
  title         TEXT NOT NULL,
  body          TEXT,
  link          TEXT,
  read          BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user ON notifications(user_id, read);
CREATE INDEX idx_notifications_tenant ON notifications(tenant_id);

-- ----------------------------------------------------------------------------
--  22. NOTIFICATION PREFERENCES (Multi-Channel granular preferences)
-- ----------------------------------------------------------------------------
CREATE TABLE notification_preferences (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER REFERENCES users(id) ON DELETE CASCADE,
  tenant_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  channel       TEXT NOT NULL CHECK (channel IN ('in_app', 'email', 'sms')),
  event_type    TEXT NOT NULL,
  enabled       BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, channel, event_type)
);
CREATE INDEX idx_notif_pref_user_channel ON notification_preferences(user_id, channel);
CREATE INDEX idx_notif_pref_tenant ON notification_preferences(tenant_id);

-- ----------------------------------------------------------------------------
--  23. ACTIVITY / AUDIT LOG
-- ----------------------------------------------------------------------------
CREATE TABLE activities (
  id            SERIAL PRIMARY KEY,
  tenant_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  user_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action        TEXT NOT NULL,
  entity_type   TEXT,
  entity_id     INTEGER,
  description   TEXT,
  meta          JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_activities_tenant ON activities(tenant_id);
CREATE INDEX idx_activities_created ON activities(created_at DESC);

-- ----------------------------------------------------------------------------
--  24. SETTINGS (Global and tenant-scoped configuration)
-- ----------------------------------------------------------------------------
CREATE TABLE settings (
  id            SERIAL PRIMARY KEY,
  tenant_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
  key           TEXT NOT NULL,
  value         JSONB NOT NULL,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX settings_tenant_key_idx ON settings (tenant_id, key) WHERE tenant_id IS NOT NULL;
CREATE UNIQUE INDEX settings_global_key_idx ON settings (key) WHERE tenant_id IS NULL;

-- ----------------------------------------------------------------------------
--  25. PARTNERS
-- ----------------------------------------------------------------------------
CREATE TABLE partners (
  id            SERIAL PRIMARY KEY,
  tenant_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  name          TEXT NOT NULL,
  logo_url      TEXT,
  website_url   TEXT,
  category      TEXT DEFAULT 'agency',
  display_order INTEGER NOT NULL DEFAULT 0,
  visible       BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_partners_tenant ON partners(tenant_id);

-- ----------------------------------------------------------------------------
--  26. REVIEWS (Verified client testimonials)
-- ----------------------------------------------------------------------------
CREATE TABLE reviews (
  id             SERIAL PRIMARY KEY,
  tenant_id      INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  client_id      INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  deal_id        INTEGER REFERENCES deals(id)   ON DELETE SET NULL,
  reviewer_name  TEXT NOT NULL,
  reviewer_email TEXT,
  reviewer_phone TEXT,
  reviewer_type  TEXT NOT NULL DEFAULT 'buyer'
                 CHECK (reviewer_type IN ('buyer','seller','tenant','landlord','owner','investor','agent','partner','client','other')),
  rating         INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment        TEXT NOT NULL,
  target_type    TEXT NOT NULL DEFAULT 'agency'
                 CHECK (target_type IN ('property','agent','service','agency','project','unit')),
  target_id      INTEGER,
  target_title   TEXT,
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','approved','rejected','hidden')),
  featured       BOOLEAN NOT NULL DEFAULT false,
  avatar_url     TEXT,
  verified       BOOLEAN NOT NULL DEFAULT false,
  is_verified    BOOLEAN NOT NULL DEFAULT false,
  verified_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_reviews_tenant ON reviews(tenant_id);
CREATE INDEX idx_reviews_client ON reviews(client_id);
CREATE INDEX idx_reviews_deal   ON reviews(deal_id);
CREATE INDEX idx_reviews_status ON reviews(status);
CREATE INDEX idx_reviews_target ON reviews(target_type, target_id);
CREATE INDEX idx_reviews_featured ON reviews(featured);
CREATE INDEX idx_reviews_verified ON reviews(is_verified);

-- ----------------------------------------------------------------------------
--  27. FEATURED PLACEMENTS (Monetization & Sponsored listings)
-- ----------------------------------------------------------------------------
CREATE TABLE featured_placements (
  id          SERIAL PRIMARY KEY,
  tenant_id   INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  target_type TEXT NOT NULL,
  target_id   INTEGER NOT NULL,
  starts_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at     TIMESTAMPTZ NOT NULL,
  amount      NUMERIC(10,2) DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'active',
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_featured_placements_target ON featured_placements(target_type, target_id, ends_at);
CREATE INDEX idx_featured_placements_tenant ON featured_placements(tenant_id);

-- ----------------------------------------------------------------------------
--  28. CURRENCY SETTINGS & EXCHANGE RATES
-- ----------------------------------------------------------------------------
CREATE TABLE currency_settings (
  code            VARCHAR(10) PRIMARY KEY,
  name            VARCHAR(50) NOT NULL,
  symbol          VARCHAR(10) NOT NULL,
  symbol_native   VARCHAR(20) NOT NULL,
  decimal_digits  INT DEFAULT 2,
  rounding        NUMERIC(5,2) DEFAULT 0,
  name_plural     VARCHAR(50),
  is_enabled      BOOLEAN DEFAULT true,
  is_base         BOOLEAN DEFAULT false,
  format_template VARCHAR(50) DEFAULT '{symbol} {amount}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE exchange_rates (
  id              SERIAL PRIMARY KEY,
  base_currency   VARCHAR(10) NOT NULL DEFAULT 'USD',
  target_currency VARCHAR(10) NOT NULL,
  rate            NUMERIC(18,6) NOT NULL,
  source          VARCHAR(50) DEFAULT 'frankfurter',
  last_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(base_currency, target_currency)
);

-- ----------------------------------------------------------------------------
--  29. CONTENT TRANSLATIONS
-- ----------------------------------------------------------------------------
CREATE TABLE content_translations (
  id                 SERIAL PRIMARY KEY,
  tenant_id          INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
  entity_type        VARCHAR(50) NOT NULL,
  entity_id          VARCHAR(100) NOT NULL,
  field_name         VARCHAR(50) NOT NULL,
  language_code      VARCHAR(10) NOT NULL,
  translated_text    TEXT NOT NULL,
  is_auto_translated BOOLEAN DEFAULT false,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX idx_content_translations_unique 
  ON content_translations (COALESCE(tenant_id, 0), entity_type, entity_id, field_name, language_code);
CREATE INDEX idx_content_translations_lookup
  ON content_translations (entity_type, entity_id, language_code);

-- ----------------------------------------------------------------------------
--  30. SUBSCRIPTION EVENTS (Audit trail for warnings, past_due, grace, suspension, cron)
-- ----------------------------------------------------------------------------
CREATE TABLE subscription_events (
  id              SERIAL PRIMARY KEY,
  tenant_id       INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
  subscription_id INTEGER,
  event_type      TEXT NOT NULL,
  from_status     TEXT,
  to_status       TEXT,
  reason          TEXT,
  metadata        JSONB,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_sub_events_tenant ON subscription_events(tenant_id);
CREATE INDEX idx_sub_events_type ON subscription_events(event_type);
CREATE INDEX idx_sub_events_created ON subscription_events(created_at);

-- ----------------------------------------------------------------------------
--  31. CLIENT PORTAL TOKENS (Passwordless Magic-Link Auth)
-- ----------------------------------------------------------------------------
CREATE TABLE client_portal_tokens (
  id          SERIAL PRIMARY KEY,
  client_id   INTEGER REFERENCES clients(id) ON DELETE CASCADE,
  email       TEXT NOT NULL,
  token_hash  TEXT NOT NULL UNIQUE,
  tenant_id   INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_cpt_token_hash ON client_portal_tokens(token_hash);
CREATE INDEX idx_cpt_client_id  ON client_portal_tokens(client_id);
CREATE INDEX idx_cpt_email      ON client_portal_tokens(lower(email));
CREATE INDEX idx_cpt_tenant     ON client_portal_tokens(tenant_id);

-- ----------------------------------------------------------------------------
--  32. CLIENT FAVORITES (Shortlisted properties)
-- ----------------------------------------------------------------------------
CREATE TABLE client_favorites (
  id          SERIAL PRIMARY KEY,
  client_id   INTEGER REFERENCES clients(id) ON DELETE CASCADE,
  property_id INTEGER REFERENCES properties(id) ON DELETE CASCADE,
  tenant_id   INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(client_id, property_id)
);
CREATE INDEX idx_cf_client   ON client_favorites(client_id);
CREATE INDEX idx_cf_property ON client_favorites(property_id);
CREATE INDEX idx_cf_tenant   ON client_favorites(tenant_id);

-- ----------------------------------------------------------------------------
--  33. SAVED SEARCHES (Automated Property Alerts)
-- ----------------------------------------------------------------------------
CREATE TABLE saved_searches (
  id               SERIAL PRIMARY KEY,
  client_id        INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  tenant_id        INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  email            TEXT NOT NULL,
  name             TEXT NOT NULL DEFAULT 'Property Alert',
  criteria         JSONB NOT NULL DEFAULT '{}',
  notify_frequency TEXT NOT NULL DEFAULT 'instant',
  active           BOOLEAN NOT NULL DEFAULT true,
  last_notified_at TIMESTAMPTZ,
  notified_property_ids INTEGER[] DEFAULT '{}',
  unsubscribe_token TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_saved_searches_email  ON saved_searches(lower(email));
CREATE INDEX idx_saved_searches_tenant ON saved_searches(tenant_id);
CREATE INDEX idx_saved_searches_active ON saved_searches(active);
CREATE INDEX idx_saved_searches_unsub  ON saved_searches(unsubscribe_token);

-- ----------------------------------------------------------------------------
--  34. CLIENT MESSAGES (Direct Agent-Client Channel)
-- ----------------------------------------------------------------------------
CREATE TABLE client_messages (
  id          SERIAL PRIMARY KEY,
  client_id   INTEGER REFERENCES clients(id) ON DELETE CASCADE,
  agent_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  tenant_id   INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
  sender_type TEXT NOT NULL CHECK (sender_type IN ('client', 'agent')),
  sender_name TEXT NOT NULL,
  message     TEXT NOT NULL,
  read_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_cm_client  ON client_messages(client_id);
CREATE INDEX idx_cm_agent   ON client_messages(agent_id);
CREATE INDEX idx_cm_tenant  ON client_messages(tenant_id);
CREATE INDEX idx_cm_created ON client_messages(created_at);

-- ============================================================================
--  35. BOOTSTRAP INITIAL CORE DATA (Idempotent seed)
-- ============================================================================

-- Flagship tenant
INSERT INTO organizations (
  id, name, slug, email, phone, address, city, website, status, billing_model, account_type
) VALUES (
  1,
  'NATSTONE HOMES Flagship',
  'natstone-flagship',
  'office@natstonehomes.com',
  '+1 (202) 555-0100',
  '100 Downtown Plaza, Suite 400',
  'Beverly Hills, CA',
  'https://natstonehomes.com',
  'active',
  'subscription',
  'agency'
) ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  slug = EXCLUDED.slug,
  status = 'active';

SELECT setval('organizations_id_seq', (SELECT COALESCE(MAX(id), 1) FROM organizations));

-- Standard subscription plans
INSERT INTO plans (
  name, code, description, base_price, price_monthly, price_annual, billing_cycle,
  commission_rate, user_limit, max_users, property_limit, max_properties,
  lead_limit, storage_gb, features, active, is_active, audience, display_order
) VALUES
  ('Solo Agent Plan', 'solo', 'For independent agents and solo practitioners.', 29.00, 29.00, 290.00, 'monthly', 0.00, 1, 1, 30, 30, 250, 5, '["properties.basic","leads.basic","reports.basic","crm.core"]'::jsonb, true, true, 'individual', 0),
  ('Starter Plan', 'starter', 'For boutique real estate agencies starting digital asset management.', 49.00, 49.00, 490.00, 'monthly', 0.00, 5, 5, 100, 100, 1000, 10, '["properties.basic","leads.basic","reports.basic","crm.core"]'::jsonb, true, true, 'both', 1),
  ('Professional Plan', 'professional', 'For established brokerage firms requiring team hierarchy and finance tracking.', 149.00, 149.00, 1490.00, 'monthly', 0.25, 25, 25, 1000, 1000, 5000, 50, '["properties.all","leads.all","finance.all","team.roles","reports.advanced","automation"]'::jsonb, true, true, 'agency', 2),
  ('Enterprise Plan', 'enterprise', 'For large institutional brokerages, multi-branch firms, and developers.', 299.00, 299.00, 2990.00, 'monthly', 0.50, 100, 100, 10000, 10000, 50000, 250, '["unlimited","custom.branding","api.access","dedicated.support","rbac.custom"]'::jsonb, true, true, 'agency', 3)
ON CONFLICT (code) DO NOTHING;

-- Link flagship organization to Professional subscription
INSERT INTO tenant_subscriptions (
  tenant_id, plan_id, billing_model, status, start_date, renewal_date, current_period_start, current_period_end
)
SELECT 1, id, 'subscription', 'active', CURRENT_DATE, CURRENT_DATE + INTERVAL '1 month', CURRENT_DATE, CURRENT_DATE + INTERVAL '1 month'
FROM plans WHERE code = 'professional'
ON CONFLICT (tenant_id) DO NOTHING;

-- SaaS Super Admin platform owner (password: admin123)
INSERT INTO users (
  name, email, password_hash, phone, role, title, tenant_id, active
) VALUES (
  'Platform Owner',
  'superadmin@natstonehomes.com',
  '$2a$10$0e5AlTSm70KROVpKhNuPI.BkfsFwFbILEYicD7UgFAsJXgB8KXTIa',
  '+1 (202) 555-0001',
  'super_admin',
  'SaaS Platform Super Admin',
  NULL,
  true
) ON CONFLICT (email) DO NOTHING;

-- Currency dictionary
INSERT INTO currency_settings (code, name, symbol, symbol_native, decimal_digits, rounding, name_plural, is_enabled, is_base, format_template)
VALUES
  ('USD', 'US Dollar', '$', '$', 2, 0, 'US dollars', true, true, '${amount}'),
  ('ETB', 'Ethiopian Birr', 'ETB', 'ብር', 2, 0, 'Ethiopian birr', true, false, '{amount} ETB'),
  ('EUR', 'Euro', '€', '€', 2, 0, 'euros', true, false, '€{amount}'),
  ('GBP', 'British Pound', '£', '£', 2, 0, 'British pounds', true, false, '£{amount}'),
  ('AED', 'UAE Dirham', 'AED', 'د.إ', 2, 0, 'UAE dirhams', true, false, '{amount} AED'),
  ('SAR', 'Saudi Riyal', 'SAR', 'ر.س', 2, 0, 'Saudi riyals', true, false, '{amount} SAR')
ON CONFLICT (code) DO NOTHING;
