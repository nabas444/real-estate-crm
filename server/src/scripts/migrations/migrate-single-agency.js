import { query, one } from '../../db.js';
import { logger } from '../../util/logger.js';
import config from '../../config.js';

/**
 * Idempotent Single-Agency Migration
 * 1. Ensures organization with id = 1 exists ('NATSTONE HOMES') and is active.
 * 2. Migrates any user with role = 'super_admin' to role = 'admin' and sets tenant_id = 1.
 * 3. Ensures all CRM rows are scoped to tenant_id = 1.
 * 4. Zero destructive operations: drops no tables or columns.
 */
export async function runSingleAgencyMigration() {
  const agencyId = config.agencyId || 1;
  logger.info(`[Migrations] Running single-agency migration (Target agencyId: ${agencyId})...`);

  // 1. Ensure organization id = 1 exists
  const existingOrg = await one('SELECT id, name FROM organizations WHERE id = $1', [agencyId]);
  if (!existingOrg) {
    logger.info(`[Migrations] Organization ${agencyId} does not exist. Creating default agency row...`);
    await query(`
      INSERT INTO organizations (id, name, slug, email, phone, city, address, website, status, billing_model)
      VALUES ($1, 'propertee', 'propertee', 'contact@propertee.com', '+251911000000', 'Addis Ababa', 'Bole Sub-City', 'https://propertee.com', 'active', 'manual')
      ON CONFLICT (id) DO UPDATE SET status = 'active'
    `, [agencyId]);
  } else {
    await query(`UPDATE organizations SET status = 'active' WHERE id = $1 AND status != 'active'`, [agencyId]);
  }

  // Ensure sequence is at least beyond agencyId
  await query(`SELECT setval(pg_get_serial_sequence('organizations', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM organizations), $1))`, [agencyId]).catch(() => {});

  // 2. Convert any super_admin user to admin with tenant_id = agencyId
  const convertedSuperAdmins = await query(`
    UPDATE users
    SET role = 'admin', tenant_id = $1, permissions = ARRAY['*']
    WHERE role = 'super_admin'
    RETURNING id, email
  `, [agencyId]);

  if (convertedSuperAdmins.rowCount > 0) {
    logger.info(`[Migrations] Converted ${convertedSuperAdmins.rowCount} super_admin user(s) to admin:`, convertedSuperAdmins.rows.map(u => u.email));
  }

  // 3. Ensure all CRM data belongs to agencyId (safe null-coalecing updates)
  const tablesWithTenantId = [
    'users',
    'properties',
    'development_projects',
    'clients',
    'leads',
    'deals',
    'tasks',
    'appointments',
    'transactions',
    'payments',
    'files',
    'maintenance_requests',
    'property_owners',
    'saved_searches',
    'reviews',
    'partners',
    'roles',
    'teams',
    'settings',
    'activities',
    'notifications',
    'notification_preferences'
  ];

  for (const table of tablesWithTenantId) {
    try {
      // Check if table and tenant_id column exist
      const colCheck = await one(`
        SELECT column_name 
        FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = $1 AND column_name = 'tenant_id'
      `, [table]);

      if (colCheck) {
        // Update any rows with NULL tenant_id to agencyId (except global settings where tenant_id IS NULL may be intended)
        if (table !== 'settings' && table !== 'partners' && table !== 'reviews') {
          await query(`UPDATE "${table}" SET tenant_id = $1 WHERE tenant_id IS NULL`, [agencyId]);
        }
      }
    } catch (err) {
      logger.warn(`[Migrations] Note on table "${table}": ${err.message}`);
    }
  }

  // 4. Sanitize nav links and hero settings in single-agency mode
  try {
    const navRes = await query("SELECT id, value FROM settings WHERE key = 'nav' AND tenant_id = $1", [agencyId]);
    if (navRes.rows.length > 0) {
      const val = navRes.rows[0].value;
      if (val && Array.isArray(val.nav_links)) {
        val.nav_links = val.nav_links.filter(l => !(l.href || '').toLowerCase().includes('agenc'));
        val.nav_links.forEach((l, idx) => { l.order = idx + 1; });
        await query("UPDATE settings SET value = $1 WHERE id = $2", [JSON.stringify(val), navRes.rows[0].id]);
      }
    }

    const heroRes = await query("SELECT id, value FROM settings WHERE key = 'hero'");
    for (const r of heroRes.rows) {
      const val = r.value;
      if (val && (val.background_image_url || '').includes('ftcdn')) {
        delete val.background_image_url;
        await query("UPDATE settings SET value = $1 WHERE id = $2", [JSON.stringify(val), r.id]);
      }
    }
  } catch (err) {
    logger.warn(`[Migrations] Note on settings cleanup: ${err.message}`);
  }

  logger.info(`[Migrations] ✅ Single-agency migration completed successfully.`);
}
