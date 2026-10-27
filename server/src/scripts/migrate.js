/**
 * Master Migration Runner (Re-exports from ./migrations/migrate.js)
 */
import { pool } from '../db.js';
import { runAllMigrations } from './migrations/migrate.js';

export { runAllMigrations };

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('scripts/migrate.js')) {
  runAllMigrations()
    .then(async () => {
      console.log('✓ Migration pipeline complete.');
      try { await pool.end(); } catch (_) {}
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Fatal migration error:', err);
      try { await pool.end(); } catch (_) {}
      process.exit(1);
    });
}
