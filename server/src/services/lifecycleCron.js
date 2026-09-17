import cron from 'node-cron';
import { withAdvisoryLock, query } from '../db.js';
import { evaluateSubscriptionLifecycle } from './subscriptionLifecycleService.js';
import { logger } from '../util/logger.js';

// Fixed advisory lock ID for subscription lifecycle automation
// (Distinct from migration lock 849201948 to prevent blocking)
export const LIFECYCLE_CRON_LOCK_ID = 849201950;

/**
 * Executes evaluateSubscriptionLifecycle guarded by an advisory lock
 * and records an audit trail entry in subscription_events.
 *
 * @param {'cron'|'manual_api'|'test'} source
 * @returns {Promise<Object>} summary
 */
export async function runLifecycleJobWithLock(source = 'cron') {
  return await withAdvisoryLock(LIFECYCLE_CRON_LOCK_ID, async () => {
    const startedAt = new Date().toISOString();
    console.log(`[LifecycleCron] [${startedAt}] Starting automated subscription lifecycle evaluation (source: ${source})...`);
    logger.info(`[LifecycleCron] Starting automated subscription lifecycle evaluation`, { source, startedAt });

    const summary = await evaluateSubscriptionLifecycle();

    // Persist run audit record in subscription_events
    try {
      await query(
        `INSERT INTO subscription_events (tenant_id, subscription_id, event_type, from_status, to_status, reason, metadata)
         VALUES (NULL, NULL, 'lifecycle_job_run', NULL, NULL, $1, $2)`,
        [
          `Automated run via ${source}`,
          JSON.stringify({ source, ...summary, executed_at: startedAt })
        ]
      );
    } catch (auditErr) {
      logger.warn('[LifecycleCron] Could not record run in subscription_events:', { error: auditErr.message });
    }

    console.log(`[LifecycleCron] Completed run (source: ${source}): Evaluated: ${summary.evaluated} | 7d: ${summary.warned7d} | 3d: ${summary.warned3d} | 1d: ${summary.warned1d} | PastDue: ${summary.markedPastDue} | Suspended: ${summary.suspended}`);
    logger.info(`[LifecycleCron] Completed subscription lifecycle job`, { source, ...summary });
    return summary;
  });
}

/**
 * Initializes the node-cron scheduler for subscription lifecycle automation.
 * Defaults to daily off-peak run at 02:00 AM server time ('0 2 * * *').
 *
 * @param {string} cronExpression
 * @returns {cron.ScheduledTask}
 */
export function initSubscriptionLifecycleCron(cronExpression = '0 2 * * *') {
  console.log(`⏰ Initializing Subscription Lifecycle Cron Scheduler (${cronExpression})...`);
  const task = cron.schedule(cronExpression, async () => {
    try {
      await runLifecycleJobWithLock('scheduled_cron');
    } catch (err) {
      console.error('[LifecycleCron] Scheduled execution failed:', err);
      logger.error('[LifecycleCron] Scheduled execution failed', { error: err.message, stack: err.stack });
    }
  });

  return task;
}
