import { query } from '../db.js';

async function main() {
  console.log('Updating invoices schema...');
  await query(`
    ALTER TABLE invoices ADD COLUMN IF NOT EXISTS currency TEXT DEFAULT 'USD';
    ALTER TABLE invoices ADD COLUMN IF NOT EXISTS period_start DATE;
    ALTER TABLE invoices ADD COLUMN IF NOT EXISTS period_end DATE;
    ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_method TEXT;
    ALTER TABLE invoices ADD COLUMN IF NOT EXISTS notes TEXT;
    ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_status_check;
    ALTER TABLE invoices ADD CONSTRAINT invoices_status_check CHECK (status IN ('draft', 'pending', 'unpaid', 'paid', 'overdue', 'cancelled'));
  `);
  console.log('Invoices schema updated successfully!');
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
