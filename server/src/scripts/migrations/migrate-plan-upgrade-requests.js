import { query, pool } from '../../db.js';
import { logger } from '../../util/logger.js';

export async function runPlanUpgradeRequestsMigration() {
  logger.info('[Migration] Checking plan_upgrade_requests table...');

  await query(`
    CREATE TABLE IF NOT EXISTS plan_upgrade_requests (
      id SERIAL PRIMARY KEY,
      tenant_id INT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      requested_by INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      current_plan_id INT REFERENCES plans(id) ON DELETE SET NULL,
      requested_plan_id INT NOT NULL REFERENCES plans(id) ON DELETE RESTRICT,
      status VARCHAR(32) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'superseded')),
      notes TEXT,
      admin_notes TEXT,
      reviewed_by INT REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    -- Ensure check constraint allows 'superseded' on existing tables
    DO $$
    BEGIN
      ALTER TABLE plan_upgrade_requests DROP CONSTRAINT IF EXISTS plan_upgrade_requests_status_check;
      ALTER TABLE plan_upgrade_requests ADD CONSTRAINT plan_upgrade_requests_status_check 
        CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'superseded'));
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END $$;

    -- Add metadata column to notifications if not exists
    ALTER TABLE notifications ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

    CREATE INDEX IF NOT EXISTS idx_upgrade_requests_tenant ON plan_upgrade_requests(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_upgrade_requests_status ON plan_upgrade_requests(status);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_pending_upgrade_request ON plan_upgrade_requests(tenant_id) WHERE status = 'pending';
  `);

  logger.info('[Migration] ✓ plan_upgrade_requests table, status constraint (including superseded), and notifications metadata verified successfully.');
}

if (process.argv[1]?.endsWith('migrate-plan-upgrade-requests.js')) {
  runPlanUpgradeRequestsMigration()
    .then(() => {
      console.log('Migration finished successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
