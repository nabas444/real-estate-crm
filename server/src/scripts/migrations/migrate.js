import { withAdvisoryLock, pool } from '../../db.js';
import { logger } from '../../util/logger.js';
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

export async function runAllMigrations() {
  logger.info('[Migrations] Running full idempotent schema migration pipeline...');

  return await withAdvisoryLock(849201948, async () => {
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
