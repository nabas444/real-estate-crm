import { pool } from '../../db.js';

export async function migrateTenantBranding() {
  const client = await pool.connect();
  console.log('🔄 Checking tenant branding, settings, and SaaS extensions migration...');

  try {
    await client.query('BEGIN');

    // 1. Alter settings table for tenant isolation
    await client.query(`
      ALTER TABLE settings ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE;
    `);

    // Check existing primary key on settings
    const pkRes = await client.query(`
      SELECT conname FROM pg_constraint
      WHERE conrelid = 'settings'::regclass AND contype = 'p'
    `);
    if (pkRes.rows.length > 0 && pkRes.rows[0].conname === 'settings_pkey') {
      const colRes = await client.query(`
        SELECT a.attname
        FROM pg_index i
        JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
        WHERE i.indrelid = 'settings'::regclass AND i.indisprimary
      `);
      const pkCols = colRes.rows.map(r => r.attname);
      if (pkCols.includes('key') && !pkCols.includes('id')) {
        await client.query('ALTER TABLE settings DROP CONSTRAINT settings_pkey;');
        await client.query('ALTER TABLE settings ADD COLUMN IF NOT EXISTS id SERIAL PRIMARY KEY;');
      }
    } else {
      await client.query('ALTER TABLE settings ADD COLUMN IF NOT EXISTS id SERIAL PRIMARY KEY;');
    }

    // Partial unique indexes for tenant-scoped and global settings
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS settings_tenant_key_idx
      ON settings (tenant_id, key) WHERE tenant_id IS NOT NULL;
    `);
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS settings_global_key_idx
      ON settings (key) WHERE tenant_id IS NULL;
    `);

    // 2. Alter partners table for tenant scoping
    await client.query(`
      ALTER TABLE partners ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE;
      CREATE INDEX IF NOT EXISTS idx_partners_tenant_id ON partners(tenant_id);
    `);

    // 3. Featured Placements & Monetization (Phase 5)
    await client.query(`
      ALTER TABLE organizations ADD COLUMN IF NOT EXISTS featured_until TIMESTAMPTZ;
      ALTER TABLE organizations ADD COLUMN IF NOT EXISTS notes TEXT;
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS featured_until TIMESTAMPTZ;

      CREATE TABLE IF NOT EXISTS featured_placements (
        id SERIAL PRIMARY KEY,
        tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
        target_type TEXT NOT NULL,
        target_id INTEGER NOT NULL,
        starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        ends_at TIMESTAMPTZ NOT NULL,
        amount NUMERIC(10,2) DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE INDEX IF NOT EXISTS idx_featured_placements_target ON featured_placements(target_type, target_id, ends_at);
      CREATE INDEX IF NOT EXISTS idx_featured_placements_tenant ON featured_placements(tenant_id);
    `);

    // 4. Property slugs for SEO (Phase 7)
    await client.query(`
      ALTER TABLE properties ADD COLUMN IF NOT EXISTS slug TEXT;
      CREATE INDEX IF NOT EXISTS idx_properties_slug ON properties(slug);
    `);

    // Backfill properties.slug where null
    const unsluggedProps = await client.query('SELECT id, title, ref_code FROM properties WHERE slug IS NULL');
    for (const prop of unsluggedProps.rows) {
      const base = (prop.title || 'property')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      const slug = `${base}-${prop.id}`;
      await client.query('UPDATE properties SET slug = $1 WHERE id = $2', [slug, prop.id]);
    }

    await client.query('COMMIT');
    console.log('✅ Tenant branding and SaaS schema migration verified.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Migration error:', err.message);
  } finally {
    client.release();
  }
}
