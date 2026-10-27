import { query } from '../../db.js';

/**
 * Migration: Data Integrity and Concurrency Hardening
 * - Adds partial unique index on transactions to prevent duplicate commission creation under concurrency
 * - Adds tenant_id column and index on notifications table for tenant-scoped notifications
 */
export async function runDataIntegrityMigration() {
  console.log('🔄 Checking data integrity constraints & unique indexes...');

  // 1. Clean up any accidental duplicate commission transactions if any exist, keeping the lowest id
  await query(`
    DELETE FROM transactions t1
    USING transactions t2
    WHERE t1.id > t2.id
      AND t1.deal_id = t2.deal_id
      AND t1.category = t2.category
      AND t1.category IN ('Commission', 'sales_commission')
      AND t1.deal_id IS NOT NULL;
  `);

  // 2. Add partial unique index on transactions for Commission
  await query(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_deal_commission
    ON transactions (deal_id)
    WHERE category = 'Commission' AND deal_id IS NOT NULL;
  `);

  // 3. Add partial unique index on transactions for sales_commission
  await query(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_deal_sales_commission
    ON transactions (deal_id)
    WHERE category = 'sales_commission' AND deal_id IS NOT NULL;
  `);

  // 4. Ensure notifications table has tenant_id column and index
  await query(`
    ALTER TABLE notifications ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE;
    CREATE INDEX IF NOT EXISTS idx_notifications_tenant ON notifications(tenant_id);
  `);

  console.log('✓ Data integrity constraints verified successfully.');
}
