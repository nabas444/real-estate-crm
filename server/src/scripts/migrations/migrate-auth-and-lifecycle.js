import { query, pool } from '../../db.js';

export async function runAuthAndLifecycleMigration() {
  console.log('Running Auth Completeness & Subscription Lifecycle Migration...');

  // 1. Users table auth & security columns
  await query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS token_version INT NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS failed_login_attempts INT NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS password_reset_token TEXT,
      ADD COLUMN IF NOT EXISTS password_reset_expires_at TIMESTAMPTZ;

    CREATE INDEX IF NOT EXISTS idx_users_reset_token ON users(password_reset_token);
  `);

  // 2. Organizations grace period column
  await query(`
    ALTER TABLE organizations
      ADD COLUMN IF NOT EXISTS grace_period_ends_at TIMESTAMPTZ;
  `);

  // 3. Subscription events audit table
  await query(`
    CREATE TABLE IF NOT EXISTS subscription_events (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
      subscription_id INTEGER,
      event_type TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT,
      reason TEXT,
      metadata JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS idx_sub_events_tenant ON subscription_events(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_sub_events_type ON subscription_events(event_type);
    CREATE INDEX IF NOT EXISTS idx_sub_events_created ON subscription_events(created_at);
  `);

  console.log('✅ Auth and Lifecycle migration completed successfully.');
}

if (process.argv[1]?.includes('migrate-auth-and-lifecycle.js')) {
  runAuthAndLifecycleMigration()
    .then(() => pool.end())
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
