import { query, one } from '../db.js';

async function main() {
  await query(`
    INSERT INTO settings (key, value, tenant_id)
    VALUES ('modules.cars_enabled', 'true'::jsonb, 1)
    ON CONFLICT (key, COALESCE(tenant_id, 0))
    DO UPDATE SET value = 'true'::jsonb;
  `).catch(async () => {
    // If table schema does not have the exact unique index on coalesce, standard update/insert:
    await query(`UPDATE settings SET value = 'true'::jsonb WHERE key = 'modules.cars_enabled'`);
  });

  // Verify
  const rows = await query(`SELECT key, value, tenant_id FROM settings WHERE key = 'modules.cars_enabled'`);
  console.log('Cars module setting:', rows.rows);
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
