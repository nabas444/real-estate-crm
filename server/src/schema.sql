-- ============================================================================
--  REAL ESTATE CRM — PostgreSQL schema
--  Run automatically by `npm run db:setup`. Dropping is intentional so the
--  script is idempotent (safe to re-run on a dev database).
-- ============================================================================

DROP TABLE IF EXISTS reviews            CASCADE;
DROP TABLE IF EXISTS partners           CASCADE;
DROP TABLE IF EXISTS activities        CASCADE;
DROP TABLE IF EXISTS notifications      CASCADE;
DROP TABLE IF EXISTS communications     CASCADE;
DROP TABLE IF EXISTS maintenance        CASCADE;
DROP TABLE IF EXISTS favorites          CASCADE;
DROP TABLE IF EXISTS payments           CASCADE;
DROP TABLE IF EXISTS transactions       CASCADE;
DROP TABLE IF EXISTS appointments       CASCADE;
DROP TABLE IF EXISTS tasks              CASCADE;
DROP TABLE IF EXISTS deals              CASCADE;
DROP TABLE IF EXISTS files              CASCADE;
DROP TABLE IF EXISTS leads              CASCADE;
DROP TABLE IF EXISTS properties         CASCADE;
DROP TABLE IF EXISTS clients            CASCADE;
DROP TABLE IF EXISTS settings           CASCADE;
DROP TABLE IF EXISTS users              CASCADE;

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
--  USERS  (agents / managers / admins / accountants)
-- ----------------------------------------------------------------------------
CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  name          TEXT        NOT NULL,
  email         TEXT        NOT NULL UNIQUE,
  password_hash TEXT        NOT NULL,
  phone         TEXT,
  role          TEXT        NOT NULL DEFAULT 'agent'
                            CHECK (role IN ('admin','manager','agent','accountant')),
  title         TEXT,
  avatar_url    TEXT,
  commission_rate NUMERIC(5,2) DEFAULT 2.50,
  token_version INT         NOT NULL DEFAULT 1,
  failed_login_attempts INT NOT NULL DEFAULT 0,
  locked_until  TIMESTAMPTZ,
  password_reset_token TEXT,
  password_reset_expires_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  active        BOOLEAN     NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  CLIENTS / CONTACTS
-- ----------------------------------------------------------------------------
CREATE TABLE clients (
  id            SERIAL PRIMARY KEY,
  name          TEXT        NOT NULL,
  type          TEXT        NOT NULL DEFAULT 'buyer'
                            CHECK (type IN ('buyer','seller','tenant','landlord','owner','investor','agent','other')),
  phone         TEXT,
  email         TEXT,
  address       TEXT,
  company       TEXT,
  notes         TEXT,
  assigned_agent_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_clients_type ON clients(type);
CREATE TRIGGER trg_clients_updated BEFORE UPDATE ON clients
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  PROPERTIES
-- ----------------------------------------------------------------------------
CREATE TABLE properties (
  id            SERIAL PRIMARY KEY,
  ref_code      TEXT UNIQUE,
  title         TEXT        NOT NULL,
  type          TEXT        NOT NULL DEFAULT 'house'
                            CHECK (type IN ('house','apartment','villa','land','office','shop','warehouse','building')),
  listing_type  TEXT        NOT NULL DEFAULT 'sale'
                            CHECK (listing_type IN ('sale','rent')),
  price         NUMERIC(14,2) NOT NULL DEFAULT 0,
  location      TEXT,
  address       TEXT,
  neighborhood  TEXT,
  bedrooms      INTEGER     DEFAULT 0,
  bathrooms     INTEGER     DEFAULT 0,
  floor         INTEGER,
  size_sqft     NUMERIC(12,2),
  year_built    INTEGER,
  parking       INTEGER     DEFAULT 0,
  furnished     BOOLEAN     DEFAULT false,
  description   TEXT,
  features      TEXT[]      DEFAULT '{}',
  status        TEXT        NOT NULL DEFAULT 'available'
                            CHECK (status IN ('available','reserved','sold','rented','pending','off_market')),
  featured      BOOLEAN     NOT NULL DEFAULT false,
  published     BOOLEAN     NOT NULL DEFAULT true,
  listing_expiry DATE,
  views         INTEGER     NOT NULL DEFAULT 0,
  inquiries     INTEGER     NOT NULL DEFAULT 0,
  lead_source   TEXT,
  latitude      NUMERIC(10,6),
  longitude     NUMERIC(10,6),
  agent_id      INTEGER     REFERENCES users(id) ON DELETE SET NULL,
  owner_id      INTEGER     REFERENCES clients(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_properties_status ON properties(status);
CREATE INDEX idx_properties_type   ON properties(type);
CREATE INDEX idx_properties_agent  ON properties(agent_id);
CREATE INDEX idx_properties_owner  ON properties(owner_id);
CREATE TRIGGER trg_properties_updated BEFORE UPDATE ON properties
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  LEADS
-- ----------------------------------------------------------------------------
CREATE TABLE leads (
  id                  SERIAL PRIMARY KEY,
  name                TEXT NOT NULL,
  phone               TEXT,
  email               TEXT,
  source              TEXT DEFAULT 'website',
  interested_property_id INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  property_type       TEXT,
  budget_min          NUMERIC(14,2),
  budget_max          NUMERIC(14,2),
  preferred_location  TEXT,
  intent              TEXT DEFAULT 'buy' CHECK (intent IN ('buy','rent')),
  status              TEXT NOT NULL DEFAULT 'new'
                        CHECK (status IN ('new','contacted','interested','viewing','negotiation','converted','lost')),
  score               INTEGER DEFAULT 0,
  assigned_agent_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  notes               TEXT,
  last_contact        TIMESTAMPTZ,
  next_followup       TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_leads_status ON leads(status);
CREATE INDEX idx_leads_agent  ON leads(assigned_agent_id);
CREATE TRIGGER trg_leads_updated BEFORE UPDATE ON leads
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  DEALS  (sales pipeline)
-- ----------------------------------------------------------------------------
CREATE TABLE deals (
  id              SERIAL PRIMARY KEY,
  title           TEXT NOT NULL,
  client_id       INTEGER REFERENCES clients(id)    ON DELETE SET NULL,
  property_id     INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  agent_id        INTEGER REFERENCES users(id)      ON DELETE SET NULL,
  stage           TEXT NOT NULL DEFAULT 'new'
                    CHECK (stage IN ('new','qualified','viewing','negotiation','agreement','closed_won','closed_lost')),
  value           NUMERIC(14,2) DEFAULT 0,
  commission      NUMERIC(14,2) DEFAULT 0,
  expected_close  DATE,
  payment_status  TEXT DEFAULT 'pending'
                    CHECK (payment_status IN ('paid','partial','pending','overdue')),
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_deals_stage ON deals(stage);
CREATE INDEX idx_deals_agent ON deals(agent_id);
CREATE TRIGGER trg_deals_updated BEFORE UPDATE ON deals
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  TASKS & FOLLOW-UPS
-- ----------------------------------------------------------------------------
CREATE TABLE tasks (
  id            SERIAL PRIMARY KEY,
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
CREATE INDEX idx_tasks_status ON tasks(status);
CREATE INDEX idx_tasks_due    ON tasks(due_date);
CREATE TRIGGER trg_tasks_updated BEFORE UPDATE ON tasks
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  APPOINTMENTS / VIEWINGS
-- ----------------------------------------------------------------------------
CREATE TABLE appointments (
  id            SERIAL PRIMARY KEY,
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
CREATE INDEX idx_appts_start ON appointments(starts_at);
CREATE TRIGGER trg_appts_updated BEFORE UPDATE ON appointments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  FINANCE — transactions (income & expenses)
-- ----------------------------------------------------------------------------
CREATE TABLE transactions (
  id            SERIAL PRIMARY KEY,
  kind          TEXT NOT NULL CHECK (kind IN ('income','expense')),
  category      TEXT NOT NULL,
  amount        NUMERIC(14,2) NOT NULL DEFAULT 0,
  date          DATE NOT NULL DEFAULT CURRENT_DATE,
  description   TEXT,
  deal_id       INTEGER REFERENCES deals(id)      ON DELETE SET NULL,
  property_id   INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  agent_id      INTEGER REFERENCES users(id)      ON DELETE SET NULL,
  created_by    INTEGER REFERENCES users(id)      ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_tx_kind ON transactions(kind);
CREATE INDEX idx_tx_date ON transactions(date);
CREATE UNIQUE INDEX idx_transactions_deal_commission ON transactions(deal_id) WHERE category = 'Commission' AND deal_id IS NOT NULL;
CREATE UNIQUE INDEX idx_transactions_deal_sales_commission ON transactions(deal_id) WHERE category = 'sales_commission' AND deal_id IS NOT NULL;

-- ----------------------------------------------------------------------------
--  FINANCE — payments
-- ----------------------------------------------------------------------------
CREATE TABLE payments (
  id            SERIAL PRIMARY KEY,
  client_id     INTEGER REFERENCES clients(id)    ON DELETE SET NULL,
  property_id   INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  deal_id       INTEGER REFERENCES deals(id)      ON DELETE SET NULL,
  amount        NUMERIC(14,2) NOT NULL DEFAULT 0,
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
CREATE INDEX idx_payments_status ON payments(status);
CREATE TRIGGER trg_payments_updated BEFORE UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  FILES — unified store for photos, videos, floor plans, documents, avatars.
--  entity_type: 'property' | 'client' | 'deal' | 'lead' | 'user'
--  category:    'photo' | 'video' | 'floorplan' | 'document' | 'avatar'
-- ----------------------------------------------------------------------------
CREATE TABLE files (
  id               SERIAL PRIMARY KEY,
  tenant_id        INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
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
--  FAVORITES / SHORTLISTS
-- ----------------------------------------------------------------------------
CREATE TABLE favorites (
  id            SERIAL PRIMARY KEY,
  client_id     INTEGER REFERENCES clients(id)    ON DELETE CASCADE,
  property_id   INTEGER REFERENCES properties(id) ON DELETE CASCADE,
  note          TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (client_id, property_id)
);

-- ----------------------------------------------------------------------------
--  MAINTENANCE
-- ----------------------------------------------------------------------------
CREATE TABLE maintenance (
  id              SERIAL PRIMARY KEY,
  property_id     INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  tenant_client_id INTEGER REFERENCES clients(id)   ON DELETE SET NULL,
  title           TEXT NOT NULL,
  problem         TEXT,
  priority        TEXT DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
  assigned_to     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  cost            NUMERIC(14,2) DEFAULT 0,
  status          TEXT DEFAULT 'reported'
                    CHECK (status IN ('reported','assigned','in_progress','completed')),
  reported_at     DATE DEFAULT CURRENT_DATE,
  completed_at    DATE,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_maintenance_updated BEFORE UPDATE ON maintenance
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
--  COMMUNICATIONS (interaction history on a lead/client)
-- ----------------------------------------------------------------------------
CREATE TABLE communications (
  id            SERIAL PRIMARY KEY,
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
CREATE INDEX idx_comms_client ON communications(client_id);
CREATE INDEX idx_comms_lead   ON communications(lead_id);

-- ----------------------------------------------------------------------------
--  NOTIFICATIONS
-- ----------------------------------------------------------------------------
CREATE TABLE notifications (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER REFERENCES users(id) ON DELETE CASCADE,
  type          TEXT DEFAULT 'info',
  title         TEXT NOT NULL,
  body          TEXT,
  link          TEXT,
  read          BOOLEAN NOT NULL DEFAULT false,
  tenant_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user ON notifications(user_id, read);
CREATE INDEX idx_notifications_tenant ON notifications(tenant_id);

CREATE TABLE notification_preferences (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER REFERENCES users(id) ON DELETE CASCADE,
  tenant_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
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
--  ACTIVITY / AUDIT LOG
-- ----------------------------------------------------------------------------
CREATE TABLE activities (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action        TEXT NOT NULL,
  entity_type   TEXT,
  entity_id     INTEGER,
  description   TEXT,
  meta          JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_activities_created ON activities(created_at DESC);

-- ----------------------------------------------------------------------------
--  SETTINGS  (key/value, JSON values)
-- ----------------------------------------------------------------------------
CREATE TABLE settings (
  key           TEXT PRIMARY KEY,
  value         JSONB NOT NULL,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
--  PARTNERS
-- ----------------------------------------------------------------------------
CREATE TABLE partners (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  logo_url      TEXT,
  website_url   TEXT,
  category      TEXT DEFAULT 'agency',
  display_order INTEGER NOT NULL DEFAULT 0,
  visible       BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
--  REVIEWS
-- ----------------------------------------------------------------------------
CREATE TABLE reviews (
  id            SERIAL PRIMARY KEY,
  reviewer_name TEXT NOT NULL,
  reviewer_email TEXT,
  reviewer_phone TEXT,
  reviewer_type TEXT NOT NULL DEFAULT 'buyer'
                CHECK (reviewer_type IN ('buyer','seller','tenant','landlord','owner','investor','agent','partner','client','other')),
  rating        INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment       TEXT NOT NULL,
  target_type   TEXT NOT NULL DEFAULT 'agency'
                CHECK (target_type IN ('property','agent','service','agency')),
  target_id     INTEGER,
  target_title  TEXT,
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','approved','rejected','hidden')),
  featured      BOOLEAN NOT NULL DEFAULT false,
  avatar_url    TEXT,
  verified      BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_reviews_status ON reviews(status);
CREATE INDEX idx_reviews_target ON reviews(target_type, target_id);
CREATE INDEX idx_reviews_featured ON reviews(featured);

-- ----------------------------------------------------------------------------
--  SUBSCRIPTION EVENTS (Audit trail for warnings, past_due, grace, suspension)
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
--  CLIENT ENGAGEMENT (Portal, Favorites, Saved Searches, Messaging)
-- ----------------------------------------------------------------------------
CREATE TABLE client_portal_tokens (
  id          SERIAL PRIMARY KEY,
  client_id   INTEGER REFERENCES clients(id) ON DELETE CASCADE,
  email       TEXT NOT NULL,
  token_hash  TEXT NOT NULL UNIQUE,
  tenant_id   INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_cpt_token_hash ON client_portal_tokens(token_hash);
CREATE INDEX idx_cpt_client_id ON client_portal_tokens(client_id);
CREATE INDEX idx_cpt_email ON client_portal_tokens(lower(email));

CREATE TABLE client_favorites (
  id          SERIAL PRIMARY KEY,
  client_id   INTEGER REFERENCES clients(id) ON DELETE CASCADE,
  property_id INTEGER REFERENCES properties(id) ON DELETE CASCADE,
  tenant_id   INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(client_id, property_id)
);
CREATE INDEX idx_cf_client ON client_favorites(client_id);
CREATE INDEX idx_cf_property ON client_favorites(property_id);

CREATE TABLE saved_searches (
  id               SERIAL PRIMARY KEY,
  client_id        INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  tenant_id        INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
  email            TEXT NOT NULL,
  name             TEXT NOT NULL DEFAULT 'Property Alert',
  criteria         JSONB NOT NULL DEFAULT '{}',
  notify_frequency TEXT NOT NULL DEFAULT 'instant',
  active           BOOLEAN NOT NULL DEFAULT true,
  last_notified_at TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_saved_searches_email ON saved_searches(lower(email));
CREATE INDEX idx_saved_searches_tenant ON saved_searches(tenant_id);
CREATE INDEX idx_saved_searches_active ON saved_searches(active);

CREATE TABLE client_messages (
  id          SERIAL PRIMARY KEY,
  client_id   INTEGER REFERENCES clients(id) ON DELETE CASCADE,
  agent_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  tenant_id   INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
  sender_type TEXT NOT NULL CHECK (sender_type IN ('client', 'agent')),
  sender_name TEXT NOT NULL,
  message     TEXT NOT NULL,
  read_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_cm_client ON client_messages(client_id);
CREATE INDEX idx_cm_agent ON client_messages(agent_id);
CREATE INDEX idx_cm_created ON client_messages(created_at);



