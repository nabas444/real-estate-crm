import { query } from '../../db.js';
import { logger } from '../../util/logger.js';

/**
 * NEW-01: Idempotent migration adding marketplace_* columns and constraints to properties table.
 */
export async function runMarketplaceColumnsMigration() {
  logger.info('Running migration: Add marketplace columns to properties table...');

  await query(`
    ALTER TABLE properties
      ADD COLUMN IF NOT EXISTS marketplace_status VARCHAR(20) DEFAULT 'unlisted',
      ADD COLUMN IF NOT EXISTS marketplace_section VARCHAR(50) DEFAULT 'available',
      ADD COLUMN IF NOT EXISTS marketplace_fee NUMERIC(12,2) DEFAULT 0,
      ADD COLUMN IF NOT EXISTS marketplace_fee_type VARCHAR(20) DEFAULT 'fixed',
      ADD COLUMN IF NOT EXISTS marketplace_requested_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS marketplace_reviewed_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS marketplace_reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS marketplace_notes TEXT;
  `);

  // Normalize any nulls or invalid values before enforcing constraint
  await query(`
    UPDATE properties
    SET marketplace_status = 'unlisted'
    WHERE marketplace_status IS NULL
       OR marketplace_status NOT IN ('unlisted', 'pending', 'approved', 'rejected');
  `);

  // Ensure CHECK constraint on marketplace_status if not exists
  await query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'properties_marketplace_status_check'
      ) THEN
        ALTER TABLE properties
          ADD CONSTRAINT properties_marketplace_status_check
          CHECK (marketplace_status IN ('unlisted', 'pending', 'approved', 'rejected'));
      END IF;
    END $$;
  `);

  await query(`
    CREATE INDEX IF NOT EXISTS idx_properties_marketplace ON properties(marketplace_status, marketplace_section);
  `);

  logger.info('✓ Marketplace columns migration completed successfully.');
}

if (process.argv[1]?.endsWith('migrate-marketplace-columns.js')) {
  runMarketplaceColumnsMigration()
    .then(() => {
      console.log('✓ Migration finished.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
