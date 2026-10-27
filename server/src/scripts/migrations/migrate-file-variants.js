import { query } from '../../db.js';
import { logger } from '../../util/logger.js';

export async function runFileVariantsMigration() {
  logger.info('Running migration: add variants, thumbnail_url, optimized_url to files table...');
  try {
    await query(`
      ALTER TABLE files
      ADD COLUMN IF NOT EXISTS variants JSONB DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS thumbnail_url TEXT,
      ADD COLUMN IF NOT EXISTS optimized_url TEXT;
    `);

    // Create GIN index on variants for fast JSON querying
    await query(`
      CREATE INDEX IF NOT EXISTS idx_files_variants ON files USING gin (variants);
    `);

    logger.info('✓ File variants migration completed successfully.');
  } catch (err) {
    logger.error('Failed to run file variants migration:', err);
    throw err;
  }
}
