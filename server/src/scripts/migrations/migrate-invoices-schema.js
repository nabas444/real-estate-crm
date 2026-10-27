import { pool } from '../../db.js';

/**
 * Migration: ensures invoices table has currency, period_start, period_end,
 * payment_method, notes, and updated status check constraint allowing 'unpaid'.
 */
export async function runInvoicesSchemaMigration() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE SEQUENCE IF NOT EXISTS invoice_number_seq START WITH 1001;
      DO $$
      DECLARE
        max_num INTEGER;
      BEGIN
        SELECT COALESCE(MAX(SUBSTRING(invoice_number FROM '[0-9]+$')::int), 1000) INTO max_num FROM invoices WHERE invoice_number ~ '[0-9]+$';
        IF max_num >= 1000 THEN
          PERFORM setval('invoice_number_seq', max_num + 1, false);
        END IF;
      END $$;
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
