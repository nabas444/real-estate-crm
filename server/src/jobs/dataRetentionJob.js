import cron from 'node-cron';
import { query, withAdvisoryLock } from '../db.js';
import { logger } from '../util/logger.js';

const RETENTION_LOCK_KEY = 849201990;

/**
 * Run database retention cleanup (OPS-08)
 * - Read notifications older than 90 days
 * - Unread notifications older than 180 days
 * - Expired client portal magic link tokens older than 30 days
 * - Audit logs older than 365 days
 */
export async function runDataRetentionCleanup() {
  logger.info('[Retention] Starting automated data lifecycle retention sweep...');

  return await withAdvisoryLock(RETENTION_LOCK_KEY, async () => {
    let deletedNotifications = 0;
    let deletedTokens = 0;
    let deletedAuditLogs = 0;

    try {
      // 1. Purge read notifications > 90 days, unread > 180 days
      const notifRes = await query(`
        DELETE FROM notifications
        WHERE (read = true AND created_at < NOW() - INTERVAL '90 days')
           OR (read = false AND created_at < NOW() - INTERVAL '180 days')
      `);
      deletedNotifications = notifRes.rowCount || 0;

      // 2. Purge expired client portal magic link tokens > 30 days
      const tokenRes = await query(`
        DELETE FROM client_portal_tokens
        WHERE expires_at < NOW() - INTERVAL '30 days'
      `);
      deletedTokens = tokenRes.rowCount || 0;

      // 3. Purge activities / audit logs older than 365 days
      const auditRes = await query(`
        DELETE FROM activities
        WHERE created_at < NOW() - INTERVAL '365 days'
      `);
      deletedAuditLogs = auditRes.rowCount || 0;

      logger.info(
        `[Retention] ✅ Data lifecycle purge complete: ` +
        `${deletedNotifications} notifications, ${deletedTokens} expired tokens, ${deletedAuditLogs} audit records.`
      );

      return {
        ok: true,
        purged: {
          notifications: deletedNotifications,
          portalTokens: deletedTokens,
          auditLogs: deletedAuditLogs
        }
      };
    } catch (err) {
      logger.error('[Retention] Data lifecycle cleanup error:', err);
      throw err;
    }
  });
}

/**
 * Initialize daily retention cron (runs at 03:00 AM daily)
 */
export function initDataRetentionCron() {
  const cronExpression = '0 3 * * *';
  logger.info(`[Retention] Registering data lifecycle cron scheduler with expression: "${cronExpression}"`);

  cron.schedule(cronExpression, async () => {
    try {
      await runDataRetentionCleanup();
    } catch (err) {
      logger.error('[Retention] Scheduled retention cleanup failed:', err.message);
    }
  });
}

export default {
  runDataRetentionCleanup,
  initDataRetentionCron
};
