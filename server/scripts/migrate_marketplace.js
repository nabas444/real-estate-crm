import 'dotenv/config';
import { query } from '../src/db.js';

async function run() {
  try {
    await query(`
      ALTER TABLE properties
        ADD COLUMN IF NOT EXISTS marketplace_status VARCHAR(32) DEFAULT 'approved',
        ADD COLUMN IF NOT EXISTS marketplace_section VARCHAR(32) DEFAULT 'available',
        ADD COLUMN IF NOT EXISTS marketplace_fee NUMERIC(12,2) DEFAULT 0.00,
        ADD COLUMN IF NOT EXISTS marketplace_fee_type VARCHAR(16) DEFAULT 'fixed',
        ADD COLUMN IF NOT EXISTS marketplace_requested_at TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS marketplace_reviewed_at TIMESTAMP WITH TIME ZONE,
        ADD COLUMN IF NOT EXISTS marketplace_reviewed_by INTEGER,
        ADD COLUMN IF NOT EXISTS marketplace_notes TEXT;

      UPDATE properties
      SET marketplace_status = 'approved',
          marketplace_section = CASE WHEN featured = true THEN 'featured' ELSE 'available' END
      WHERE marketplace_status IS NULL;
    `);
    console.log('Migration succeeded: marketplace columns added to properties table.');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

run();
