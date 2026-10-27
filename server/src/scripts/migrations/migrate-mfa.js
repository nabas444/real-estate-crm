import { query } from '../../db.js';
import { logger } from '../../util/logger.js';

export async function runMfaMigration() {
  logger.info('Running migration: Add TOTP MFA support to users table (P1-03)...');

  try {
    await query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_secret TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_backup_codes JSONB NOT NULL DEFAULT '[]'::jsonb;
    `);

    logger.info('✓ MFA schema migration completed successfully.');
  } catch (err) {
    logger.error('Failed to run MFA migration:', err);
    throw err;
  }
}

if (process.argv[1]?.endsWith('migrate-mfa.js')) {
  runMfaMigration()
    .then(() => {
      console.log('MFA migration complete.');
      process.exit(0);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
