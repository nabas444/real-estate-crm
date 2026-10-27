import { query } from '../../db.js';
import { logger } from '../../util/logger.js';

export async function migrateTelebirrAndLifecycle() {
  logger.info('Running migration: Telebirr payment transactions, lifecycle grace period, and notification log...');

  try {
    // 1. Update status check constraints to allow 'expired'
    await query(`
      ALTER TABLE tenant_subscriptions DROP CONSTRAINT IF EXISTS tenant_subscriptions_status_check;
      ALTER TABLE tenant_subscriptions ADD CONSTRAINT tenant_subscriptions_status_check 
        CHECK (status = ANY (ARRAY['trial'::text, 'active'::text, 'past_due'::text, 'grace_period'::text, 'expired'::text, 'suspended'::text, 'cancelled'::text]));

      ALTER TABLE organizations DROP CONSTRAINT IF EXISTS organizations_status_check;
      ALTER TABLE organizations ADD CONSTRAINT organizations_status_check 
        CHECK (status = ANY (ARRAY['prospect'::text, 'trial'::text, 'active'::text, 'past_due'::text, 'grace_period'::text, 'expired'::text, 'suspended'::text, 'cancelled'::text]));
    `);

    // 2. Add grace_ends_at to tenant_subscriptions if not present
    await query(`
      ALTER TABLE tenant_subscriptions ADD COLUMN IF NOT EXISTS grace_ends_at TIMESTAMPTZ;
    `);

    // 3. Create payment_transactions table for Telebirr / payment ledger
    await query(`
      CREATE TABLE IF NOT EXISTS payment_transactions (
        id SERIAL PRIMARY KEY,
        subscription_id INTEGER REFERENCES tenant_subscriptions(id) ON DELETE SET NULL,
        agency_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        plan_code VARCHAR(50) NOT NULL,
        amount NUMERIC(12,2) NOT NULL,
        currency VARCHAR(10) NOT NULL DEFAULT 'ETB',
        telebirr_order_id VARCHAR(100) UNIQUE NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'success', 'failed')),
        payment_url TEXT,
        trade_no VARCHAR(100),
        raw_response JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        verified_at TIMESTAMPTZ
      );

      CREATE INDEX IF NOT EXISTS idx_payment_transactions_agency ON payment_transactions(agency_id);
      CREATE INDEX IF NOT EXISTS idx_payment_transactions_sub ON payment_transactions(subscription_id);
      CREATE INDEX IF NOT EXISTS idx_payment_transactions_order ON payment_transactions(telebirr_order_id);
      CREATE INDEX IF NOT EXISTS idx_payment_transactions_status ON payment_transactions(status, created_at);
    `);

    // 4. Create notification_log table (unique on subscription_id, reminder_type)
    await query(`
      CREATE TABLE IF NOT EXISTS notification_log (
        id SERIAL PRIMARY KEY,
        subscription_id INTEGER NOT NULL REFERENCES tenant_subscriptions(id) ON DELETE CASCADE,
        reminder_type VARCHAR(50) NOT NULL,
        channel VARCHAR(50) NOT NULL DEFAULT 'email_and_inapp',
        metadata JSONB DEFAULT '{}'::jsonb,
        sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (subscription_id, reminder_type)
      );

      CREATE INDEX IF NOT EXISTS idx_notification_log_sub_type ON notification_log(subscription_id, reminder_type);
      CREATE INDEX IF NOT EXISTS idx_notification_log_sent_at ON notification_log(sent_at);
    `);

    logger.info('✓ Migration completed successfully: Telebirr tables and lifecycle constraints verified.');
  } catch (err) {
    logger.error('Failed to run migrateTelebirrAndLifecycle migration:', err);
    throw err;
  }
}

if (process.argv[1]?.endsWith('migrate-telebirr-and-lifecycle.js')) {
  migrateTelebirrAndLifecycle()
    .then(() => {
      console.log('Migration succeeded');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
