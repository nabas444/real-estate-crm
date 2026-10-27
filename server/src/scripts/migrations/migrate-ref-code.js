import { pool } from '../../db.js';

export async function runRefCodeMigration() {
  const client = await pool.connect();
  try {
    // 1. Drop global unique constraint on properties.ref_code if present
    await client.query(`
      ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_ref_code_key;
    `);

    // 2. Add tenant-scoped unique index for (tenant_id, ref_code)
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS properties_tenant_ref_code_idx
      ON properties(tenant_id, ref_code)
      WHERE ref_code IS NOT NULL;
    `);
  } catch (err) {
    console.error('Error during ref_code migration:', err.message);
  } finally {
    client.release();
  }
}
