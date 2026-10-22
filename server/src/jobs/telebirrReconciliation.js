import cron from 'node-cron';
import { query, many, one, withAdvisoryLock } from '../db.js';
import { logger } from '../util/logger.js';
import telebirrService from '../services/telebirrService.js';

export const TELEBIRR_RECONCILIATION_LOCK_ID = 849201965;

/**
 * Reconcile pending Telebirr transactions and recover past_due subscriptions
 */
export async function runTelebirrReconciliation() {
  return await withAdvisoryLock(TELEBIRR_RECONCILIATION_LOCK_ID, async () => {
    logger.info('[Telebirr Reconciliation] 🔄 Running automated payment status reconciliation...');

    try {
      // 1. Find all transactions that have been pending for more than 5 minutes
    const pendingTransactions = await many(`
      SELECT pt.*, ts.status as sub_status
      FROM payment_transactions pt
      LEFT JOIN tenant_subscriptions ts ON ts.id = pt.subscription_id OR ts.tenant_id = pt.agency_id
      WHERE pt.status = 'pending'
        AND pt.created_at <= (NOW() - INTERVAL '5 minutes')
      ORDER BY pt.created_at ASC
      LIMIT 100
    `);

    // 2. Also find any transactions belonging to past_due or expired agencies that are still marked pending
    const pastDuePending = await many(`
      SELECT pt.*, ts.status as sub_status
      FROM payment_transactions pt
      JOIN tenant_subscriptions ts ON (ts.id = pt.subscription_id OR ts.tenant_id = pt.agency_id)
      WHERE pt.status = 'pending'
        AND ts.status IN ('past_due', 'expired')
      ORDER BY pt.created_at ASC
      LIMIT 100
    `);

    // Merge and deduplicate by order ID
    const orderMap = new Map();
    for (const tx of [...pendingTransactions, ...pastDuePending]) {
      orderMap.set(tx.telebirr_order_id, tx);
    }

    const candidates = Array.from(orderMap.values());
    logger.info(`[Telebirr Reconciliation] Found ${candidates.length} transaction(s) to verify against Telebirr gateway.`);

    let recovered = 0;
    let failed = 0;

    for (const tx of candidates) {
      try {
        const orderResult = await telebirrService.queryTelebirrOrder(tx.telebirr_order_id);

        if (orderResult) {
          const tradeStatus = orderResult.tradeStatus || orderResult.status || orderResult.data?.tradeStatus;
          const isSuccess = tradeStatus === 'SUCCESS' || tradeStatus === 'success' || tradeStatus === 'PAID' || tradeStatus === 0 || tradeStatus === '0';

          if (isSuccess) {
            logger.info(`[Telebirr Reconciliation] ✅ Verified payment success for order ${tx.telebirr_order_id}. Auto-recovering subscription.`);
            await telebirrService.processPaymentSuccess({
              telebirrOrderId: tx.telebirr_order_id,
              tradeNo: orderResult.tradeNo || orderResult.data?.tradeNo || null,
              totalAmount: orderResult.totalAmount || orderResult.data?.totalAmount || tx.amount,
              appId: orderResult.appId || orderResult.data?.appId || null,
              rawData: orderResult
            });
            recovered++;
          } else if (tradeStatus === 'FAILED' || tradeStatus === 'CLOSED' || tradeStatus === 'EXPIRED') {
            await query(
              `UPDATE payment_transactions SET status = 'failed', verified_at = now(), raw_response = $1 WHERE id = $2`,
              [JSON.stringify(orderResult), tx.id]
            );
            failed++;
          }
        }
      } catch (err) {
        logger.warn(`[Telebirr Reconciliation] Error checking order ${tx.telebirr_order_id}:`, { error: err.message });
      }
    }

    logger.info(`[Telebirr Reconciliation] Reconciliation complete. Recovered: ${recovered}, Failed: ${failed}.`);
    return { evaluated: candidates.length, recovered, failed };
  } catch (err) {
    logger.error('[Telebirr Reconciliation] Fatal error during reconciliation run:', { error: err.message });
    throw err;
  }
  });
}

/**
 * Initializes the node-cron scheduler for Telebirr reconciliation (every 10 minutes)
 */
export function initTelebirrReconciliationCron() {
  logger.info('[Telebirr Reconciliation] Scheduling reconciliation job: every 10 minutes (*/10 * * * *)');

  // Runs every 10 minutes: */10 * * * *
  const task = cron.schedule('*/10 * * * *', async () => {
    try {
      await runTelebirrReconciliation();
    } catch (err) {
      logger.error('[Telebirr Reconciliation] Cron task error:', { error: err.message });
    }
  });

  return task;
}

export default {
  runTelebirrReconciliation,
  initTelebirrReconciliationCron
};
