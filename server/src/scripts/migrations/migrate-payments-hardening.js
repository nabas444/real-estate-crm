import { query } from '../../db.js';
import { logger } from '../../util/logger.js';

export async function migratePaymentsHardening() {
  logger.info('Running migration: Payments status check constraint hardening (fraud_suspected)...');

  try {
    // 1. Expand payment_transactions status check to allow 'fraud_suspected' and 'cancelled'
    await query(`
      ALTER TABLE payment_transactions DROP CONSTRAINT IF EXISTS payment_transactions_status_check;
      ALTER TABLE payment_transactions ADD CONSTRAINT payment_transactions_status_check
        CHECK (status = ANY (ARRAY['pending'::varchar, 'success'::varchar, 'failed'::varchar, 'fraud_suspected'::varchar, 'cancelled'::varchar]));
    `);

    // 2. Ensure plans table has explicit price_annual column with valid numeric values
    await query(`
      ALTER TABLE plans ADD COLUMN IF NOT EXISTS price_annual NUMERIC(12,2);
      UPDATE plans SET price_annual = price_monthly * 10 WHERE price_annual IS NULL AND price_monthly IS NOT NULL;
    `);

    // 3. Ensure payment_transactions tracks explicit billing_cycle (NEW-04)
    await query(`
      ALTER TABLE payment_transactions ADD COLUMN IF NOT EXISTS billing_cycle VARCHAR(20) DEFAULT 'monthly';
    `);

    logger.info('✓ Migration completed successfully: Payment status check and plan pricing hardened.');
  } catch (err) {
    logger.error('Failed to run migratePaymentsHardening migration:', err);
    throw err;
  }
}

if (process.argv[1]?.endsWith('migrate-payments-hardening.js')) {
  migratePaymentsHardening()
    .then(() => {
      console.log('Migration succeeded');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
