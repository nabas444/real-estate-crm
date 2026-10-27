import { query, pool } from '../../db.js';

export async function runObservabilityAndActorsMigration() {
  console.log('Running Observability & Actor Management Migration...');

  await query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

    CREATE INDEX IF NOT EXISTS idx_users_last_login ON users(last_login_at);
    CREATE INDEX IF NOT EXISTS idx_users_active_tenant ON users(tenant_id, active);
    CREATE INDEX IF NOT EXISTS idx_properties_tenant ON properties(tenant_id);
  `);

  console.log('✅ Observability & Actor Management migration completed successfully.');
}

if (process.argv[1]?.includes('migrate-observability-and-actors.js')) {
  runObservabilityAndActorsMigration()
    .then(() => pool.end())
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
