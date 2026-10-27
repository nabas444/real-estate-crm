import { query } from '../../db.js';
import { logger } from '../../util/logger.js';

export async function runSubscriptionRemindersMigration() {
  logger.info('Running migration: add subscription_reminder_log table...');
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS subscription_reminder_log (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        subscription_id INTEGER REFERENCES tenant_subscriptions(id) ON DELETE SET NULL,
        invoice_id INTEGER REFERENCES invoices(id) ON DELETE SET NULL,
        threshold VARCHAR(50) NOT NULL,
        period_end DATE,
        channel VARCHAR(50) NOT NULL DEFAULT 'all',
        recipient_email VARCHAR(255),
        metadata JSONB DEFAULT '{}'::jsonb,
        sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE INDEX IF NOT EXISTS idx_reminder_log_lookup 
        ON subscription_reminder_log(tenant_id, threshold, period_end);

      CREATE INDEX IF NOT EXISTS idx_reminder_log_invoice 
        ON subscription_reminder_log(invoice_id, threshold);

      CREATE INDEX IF NOT EXISTS idx_reminder_log_sent_at 
        ON subscription_reminder_log(sent_at);
    `);

    logger.info('✓ Subscription reminders migration completed successfully.');
  } catch (err) {
    logger.error('Failed to run subscription reminders migration:', err);
    throw err;
  }
}
