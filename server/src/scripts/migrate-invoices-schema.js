import { pool } from '../db.js';

/**
 * Migration: ensures invoices table has currency, period_start, period_end,
 * payment_method, notes, and updated status check constraint allowing 'unpaid'.
 */
export async function runInvoicesSchemaMigration() {
  const client = await pool.connect();
  try {
    await client.query(`
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'USD';
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS period_start DATE;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS period_end DATE;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_method TEXT;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS notes TEXT;
      ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_status_check;
      ALTER TABLE invoices ADD CONSTRAINT invoices_status_check CHECK (status IN ('draft', 'pending', 'unpaid', 'paid', 'overdue', 'cancelled'));
    `);
  } catch (err) {
    console.error('Error during invoices schema migration:', err.message);
  } finally {
    client.release();
  }
}
