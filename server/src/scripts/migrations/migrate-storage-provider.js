import { query, pool } from '../../db.js';

export async function runStorageMigration() {
  console.log('Running storage provider columns migration...');

  await query(`
    ALTER TABLE files
      ADD COLUMN IF NOT EXISTS storage_provider TEXT NOT NULL DEFAULT 'local',
      ADD COLUMN IF NOT EXISTS storage_key TEXT,
      ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT false;

    CREATE INDEX IF NOT EXISTS idx_files_storage ON files(storage_provider, storage_key);
  `);

  // Backfill storage_key and is_private for existing files
  await query(`
    UPDATE files
    SET storage_key = stored_name
    WHERE storage_key IS NULL;

    UPDATE files
    SET is_private = true
    WHERE category = 'document' AND is_private = false;
  `);

  console.log('✅ Storage provider migration completed.');
}

if (process.argv[1]?.includes('migrate-storage-provider.js')) {
  runStorageMigration()
    .then(() => pool.end())
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
