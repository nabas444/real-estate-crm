import { runInvoicesSchemaMigration } from './migrate-invoices-schema.js';
import { pool } from '../db.js';

async function main() {
  console.log('Updating invoices schema...');
  await runInvoicesSchemaMigration();
  console.log('Invoices schema updated successfully!');
  await pool.end();
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
