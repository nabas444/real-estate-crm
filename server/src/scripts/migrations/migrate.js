import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { withAdvisoryLock, pool } from '../../db.js';
import { logger } from '../../util/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
import { runDataIntegrityMigration } from './migrate-data-integrity.js';
import { runNotificationPreferencesMigration } from './migrate-notification-preferences.js';
import { runStorageMigration } from './migrate-storage-provider.js';
import { runAuthAndLifecycleMigration } from './migrate-auth-and-lifecycle.js';
import { runObservabilityAndActorsMigration } from './migrate-observability-and-actors.js';
import { runClientEngagementMigration } from './migrate-client-engagement.js';
import { migrateTenantBranding } from './migrate-tenant-branding.js';
import { runAccountTypesMigration } from './migrate-account-types.js';
import { runI18nCurrencyMigration } from './migrate-i18n-currency.js';
import { runReviewsPartnersMigration } from './migrate-reviews-partners.js';
import { runFileVariantsMigration } from './migrate-file-variants.js';
import { runSubscriptionRemindersMigration } from './migrate-subscription-reminders.js';
import { runAppointmentRemindersMigration } from './migrate-appointment-reminders.js';
import { migrateTelebirrAndLifecycle } from './migrate-telebirr-and-lifecycle.js';
import { migratePaymentsHardening } from './migrate-payments-hardening.js';
import { runPlanUpgradeRequestsMigration } from './migrate-plan-upgrade-requests.js';
import { runRefCodeMigration } from './migrate-ref-code.js';
import { runInvoicesSchemaMigration } from './migrate-invoices-schema.js';
import { runPrivateFilesSegregation } from './migrate-private-files.js';
import { runMarketplaceColumnsMigration } from './migrate-marketplace-columns.js';
import { runMfaMigration } from './migrate-mfa.js';
import { runSingleAgencyMigration } from './migrate-single-agency.js';
import { runVehiclesMigration } from './migrate-vehicles.js';

export async function runAllMigrations() {
  logger.info('[Migrations] Running full idempotent schema migration pipeline...');

  return await withAdvisoryLock(849201948, async () => {
    // 1. Check if base schema exists; if not, apply schema.sql automatically for clean cloud deployments
    const checkRes = await pool.query(`
      SELECT 1 
      FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_name = 'organizations'
      LIMIT 1
    `);

    if (checkRes.rows.length === 0) {
      logger.info('[Migrations] Fresh database detected. Applying base schema from schema.sql...');
      const schemaPath = path.resolve(__dirname, '../../schema.sql');
      if (fs.existsSync(schemaPath)) {
        const schemaSql = fs.readFileSync(schemaPath, 'utf8');
        await pool.query(schemaSql);
        logger.info('[Migrations] ✅ Base schema successfully applied.');
      }
    }

    await runDataIntegrityMigration();
    await runNotificationPreferencesMigration();
    await runStorageMigration();
    await runPrivateFilesSegregation();
    await runAuthAndLifecycleMigration();
    await runObservabilityAndActorsMigration();
    await runClientEngagementMigration();
    await migrateTenantBranding();
    await runAccountTypesMigration();
    await runI18nCurrencyMigration();
    await runReviewsPartnersMigration();
    await runFileVariantsMigration();
    await runSubscriptionRemindersMigration();
    await runAppointmentRemindersMigration();
    await migrateTelebirrAndLifecycle();
    await migratePaymentsHardening();
    await runPlanUpgradeRequestsMigration();
    await runRefCodeMigration();
    await runInvoicesSchemaMigration();
    await runMarketplaceColumnsMigration();
    await runMfaMigration();
    await runSingleAgencyMigration();
    await runVehiclesMigration();

    // 2. Auto-create initial super_admin if configured via env and no users exist
    if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
      try {
        const userCheck = await pool.query('SELECT COUNT(*) as count FROM users');
        if (parseInt(userCheck.rows[0]?.count || '0', 10) === 0) {
          logger.info('[Startup] No users detected. Provisioning initial admin from ADMIN_EMAIL...');
          const bcrypt = await import('bcryptjs');
          const hash = await bcrypt.default.hash(process.env.ADMIN_PASSWORD, 12);
          const name = process.env.ADMIN_NAME || 'System Administrator';
          await pool.query(
            `INSERT INTO users (name, email, password_hash, role, tenant_id, active, permissions)
             VALUES ($1, $2, $3, 'super_admin', NULL, true, ARRAY['*'])
             ON CONFLICT (email) DO NOTHING`,
            [name, process.env.ADMIN_EMAIL.trim().toLowerCase(), hash]
          );
          logger.info(`[Startup] ✅ Initial admin account created for ${process.env.ADMIN_EMAIL}`);
        }
      } catch (adminErr) {
        logger.warn(`[Startup] Initial admin check notice: ${adminErr.message}`);
      }
    }

    logger.info('[Migrations] ✅ All schema migrations completed successfully.');
  });
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('migrations/migrate.js')) {
  runAllMigrations()
    .then(async () => {
      console.log('✓ Migration pipeline complete.');
      try { await pool.end(); } catch (_) {}
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Migration failed:', err);
      try { await pool.end(); } catch (_) {}
      process.exit(1);
    });
}
