import { query, pool } from '../../db.js';

export async function runClientEngagementMigration() {
  console.log('Running Client Engagement & Portal Migration...');

  await query(`
    -- 1. Client magic link authentication tokens
    CREATE TABLE IF NOT EXISTS client_portal_tokens (
      id SERIAL PRIMARY KEY,
      client_id INTEGER REFERENCES clients(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_cpt_token_hash ON client_portal_tokens(token_hash);
    CREATE INDEX IF NOT EXISTS idx_cpt_client_id ON client_portal_tokens(client_id);
    CREATE INDEX IF NOT EXISTS idx_cpt_email ON client_portal_tokens(lower(email));

    -- 2. Client favorite / shortlisted properties
    CREATE TABLE IF NOT EXISTS client_favorites (
      id SERIAL PRIMARY KEY,
      client_id INTEGER REFERENCES clients(id) ON DELETE CASCADE,
      property_id INTEGER REFERENCES properties(id) ON DELETE CASCADE,
      tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(client_id, property_id)
    );
    CREATE INDEX IF NOT EXISTS idx_cf_client ON client_favorites(client_id);
    CREATE INDEX IF NOT EXISTS idx_cf_property ON client_favorites(property_id);

    -- 3. Saved searches / Property alert subscriptions
    CREATE TABLE IF NOT EXISTS saved_searches (
      id SERIAL PRIMARY KEY,
      client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
      tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT 'Property Alert',
      criteria JSONB NOT NULL DEFAULT '{}',
      notify_frequency TEXT NOT NULL DEFAULT 'instant', -- 'instant', 'daily', 'weekly'
      active BOOLEAN NOT NULL DEFAULT true,
      last_notified_at TIMESTAMPTZ,
      notified_property_ids INTEGER[] DEFAULT '{}',
      unsubscribe_token TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE saved_searches ADD COLUMN IF NOT EXISTS notified_property_ids INTEGER[] DEFAULT '{}';
    ALTER TABLE saved_searches ADD COLUMN IF NOT EXISTS unsubscribe_token TEXT;
    CREATE INDEX IF NOT EXISTS idx_saved_searches_email ON saved_searches(lower(email));
    CREATE INDEX IF NOT EXISTS idx_saved_searches_tenant ON saved_searches(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_saved_searches_active ON saved_searches(active);
    CREATE INDEX IF NOT EXISTS idx_saved_searches_unsub ON saved_searches(unsubscribe_token);

    -- 4. Direct agent-client messaging
    CREATE TABLE IF NOT EXISTS client_messages (
      id SERIAL PRIMARY KEY,
      client_id INTEGER REFERENCES clients(id) ON DELETE CASCADE,
      agent_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
      sender_type TEXT NOT NULL CHECK (sender_type IN ('client', 'agent')),
      sender_name TEXT NOT NULL,
      message TEXT NOT NULL,
      read_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_cm_client ON client_messages(client_id);
    CREATE INDEX IF NOT EXISTS idx_cm_agent ON client_messages(agent_id);
    CREATE INDEX IF NOT EXISTS idx_cm_created ON client_messages(created_at);

    -- 5. Extend reviews table with deal verification and tenant isolation
    ALTER TABLE reviews
      ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS deal_id INTEGER REFERENCES deals(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;

    CREATE INDEX IF NOT EXISTS idx_reviews_tenant ON reviews(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_reviews_client ON reviews(client_id);
    CREATE INDEX IF NOT EXISTS idx_reviews_deal ON reviews(deal_id);
    CREATE INDEX IF NOT EXISTS idx_reviews_verified ON reviews(is_verified);
  `);

  console.log('✅ Client Engagement & Portal migration completed successfully.');
}

if (process.argv[1]?.includes('migrate-client-engagement.js')) {
  runClientEngagementMigration()
    .then(() => pool.end())
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
