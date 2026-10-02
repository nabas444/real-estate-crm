import { Router } from 'express';
import crypto from 'crypto';
import { one, many } from '../db.js';
import { authRequired } from '../middleware/auth.js';
import { asyncHandler } from '../util/helpers.js';
import { logger } from '../util/logger.js';
import telebirrService from '../services/telebirrService.js';

const router = Router();

/**
 * POST /api/payments/initiate
 * Create a pending transaction record and generate Telebirr H5 payment order
 */
router.post(
  '/initiate',
  authRequired,
  asyncHandler(async (req, res) => {
    const { planCode, billingCycle = 'monthly' } = req.body;
    const agencyId = req.tenantId || req.user?.tenant_id;

    if (!agencyId) {
      return res.status(400).json({ error: 'Tenant agency organization required' });
    }

    if (!planCode) {
      return res.status(400).json({ error: 'planCode is required (starter, professional, solo, enterprise)' });
    }

    // 1. Fetch target plan details from database
    const plan = await one('SELECT * FROM plans WHERE code = $1 AND is_active = true', [planCode]);
    if (!plan) {
      return res.status(404).json({ error: `Plan "${planCode}" not found or inactive` });
    }

    // Determine amount based on billing cycle
    const amount = billingCycle === 'annual'
      ? (parseFloat(plan.price_annual) || parseFloat(plan.price_monthly) * 10)
      : parseFloat(plan.price_monthly);

    // 2. Fetch existing subscription if any
    const existingSub = await one('SELECT id FROM tenant_subscriptions WHERE tenant_id = $1', [agencyId]);

    // 3. Generate unique Telebirr Order ID
    const orderId = `TB-${agencyId}-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    // 4. Call Telebirr H5 order API
    const h5Order = await telebirrService.createH5Order({
      orderId,
      amount,
      planCode,
      title: `${plan.name} (${billingCycle})`
    });

    // 5. Store pending transaction record
    const tx = await one(
      `INSERT INTO payment_transactions (
         subscription_id, agency_id, plan_code, amount, currency,
         telebirr_order_id, status, payment_url, created_at
       ) VALUES ($1, $2, $3, $4, 'ETB', $5, 'pending', $6, now())
       RETURNING id, subscription_id, agency_id, plan_code, amount, telebirr_order_id, status, payment_url, created_at`,
      [existingSub?.id || null, agencyId, planCode, amount, orderId, h5Order.paymentUrl]
    );

    res.status(201).json({
      ok: true,
      transactionId: tx.id,
      orderId: tx.telebirr_order_id,
      amount: tx.amount,
      currency: 'ETB',
      paymentUrl: tx.payment_url,
      plan: {
        code: plan.code,
        name: plan.name,
        billingCycle
      }
    });
  })
);

/**
 * POST /api/payments/webhook
 * Telebirr notification callback.
 * 1. Verifies incoming RSA-PSS/SHA256 signature against Telebirr's public key.
 * 2. On valid signature + success: marks transaction success and extends subscription.
 * 3. Idempotent: multiple calls with the same orderId will NOT double-extend.
 */
router.post(
  '/webhook',
  asyncHandler(async (req, res) => {
    const payload = req.body || {};
    // Signature can be passed in payload.sign or headers
    const signature = payload.sign || req.headers['x-telebirr-signature'] || req.headers['x-signature'];

    logger.info('[Telebirr Webhook] Notification received for processing');

    // 1. Verify RSA-PSS/SHA256 signature
    const isValid = telebirrService.verifySignature(payload, signature);
    if (!isValid) {
      logger.warn('[Telebirr Webhook] ⛔ Signature verification failed. Request rejected.');
      return res.status(401).json({
        code: 401,
        message: 'Invalid signature. Webhook rejected.'
      });
    }

    const orderId = payload.outTradeNo || payload.telebirrOrderId || payload.orderId;
    const tradeNo = payload.tradeNo || payload.transactionId || null;
    const tradeStatus = payload.tradeStatus || payload.status || 'SUCCESS';

    if (!orderId) {
      return res.status(400).json({ code: 400, message: 'outTradeNo / orderId is required' });
    }

    // Check payment outcome
    const isSuccess = tradeStatus === 'SUCCESS' || tradeStatus === 'success' || tradeStatus === 'PAID' || tradeStatus === 0 || tradeStatus === '0';

    if (!isSuccess) {
      logger.warn(`[Telebirr Webhook] Payment failed for order ${orderId}: ${tradeStatus}`);
      await one(
        `UPDATE payment_transactions
         SET status = 'failed', raw_response = $1, verified_at = now()
         WHERE telebirr_order_id = $2 AND status = 'pending'`,
        [JSON.stringify(payload), orderId]
      );
      return res.json({ code: 0, message: 'FAILURE_RECORDED' });
    }

    // 2. Process payment idempotently
    const result = await telebirrService.processPaymentSuccess({
      telebirrOrderId: orderId,
      tradeNo,
      rawData: payload
    });

    if (!result.ok) {
      logger.error(`[Telebirr Webhook] Error processing payment for ${orderId}:`, result.error);
      return res.status(400).json({ code: 400, message: result.error });
    }

    // Return standard Telebirr success acknowledgment
    res.json({
      code: 0,
      message: 'SUCCESS',
      alreadyProcessed: result.alreadyProcessed
    });
  })
);

/**
 * GET /api/payments/status/:orderId
 * Browser return route: Purely reads DB state to display payment confirmation.
 * CRITICAL: This route MUST NEVER mutate subscription state.
 */
router.get(
  '/status/:orderId',
  asyncHandler(async (req, res) => {
    const { orderId } = req.params;
    const tx = await one(
      `SELECT pt.id, pt.telebirr_order_id, pt.plan_code, pt.amount, pt.currency, pt.status,
              pt.created_at, pt.verified_at, pt.agency_id, o.name as agency_name,
              p.name as plan_name
       FROM payment_transactions pt
       JOIN organizations o ON o.id = pt.agency_id
       LEFT JOIN plans p ON p.code = pt.plan_code
       WHERE pt.telebirr_order_id = $1`,
      [orderId]
    );

    if (!tx) {
      return res.status(404).json({ error: 'Payment transaction not found' });
    }

    res.json({
      orderId: tx.telebirr_order_id,
      agencyName: tx.agency_name,
      planName: tx.plan_name || tx.plan_code,
      amount: tx.amount,
      currency: tx.currency,
      status: tx.status,
      verifiedAt: tx.verified_at,
      createdAt: tx.created_at
    });
  })
);

/**
 * GET /api/payments/history
 * List transaction history for the authenticated agency
 */
router.get(
  '/history',
  authRequired,
  asyncHandler(async (req, res) => {
    const agencyId = req.tenantId || req.user?.tenant_id;
    if (!agencyId && !req.isSuperAdmin) {
      return res.status(400).json({ error: 'Tenant organization required' });
    }

    const where = req.isSuperAdmin && !agencyId ? '' : `WHERE pt.agency_id = ${agencyId}`;
    const items = await many(
      `SELECT pt.*, p.name as plan_name
       FROM payment_transactions pt
       LEFT JOIN plans p ON p.code = pt.plan_code
       ${where}
       ORDER BY pt.created_at DESC LIMIT 50`
    );

    res.json({ items });
  })
);

export default router;
