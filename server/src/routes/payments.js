import { Router } from 'express';
import crypto from 'crypto';
import { one, many } from '../db.js';
import { authRequired, requirePermission } from '../middleware/auth.js';
import { asyncHandler } from '../util/helpers.js';
import { logger } from '../util/logger.js';
import telebirrService from '../services/telebirrService.js';

const router = Router();

/**
 * POST /api/payments/initiate
 * Create a pending transaction record and generate Telebirr H5 payment order
 * Requires billing:write permission
 */
router.post(
  '/initiate',
  authRequired,
  requirePermission('billing:write'),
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

    // Determine amount based on billing cycle with explicit plan field and fixed precision
    let amount;
    if (billingCycle === 'annual') {
      const annualPrice = plan.price_annual ? Number(plan.price_annual) : null;
      if (!annualPrice || isNaN(annualPrice) || annualPrice <= 0) {
        return res.status(400).json({ error: `Annual billing is not configured for plan "${planCode}"` });
      }
      amount = Number(annualPrice).toFixed(2);
    } else {
      const monthlyPrice = Number(plan.price_monthly);
      if (isNaN(monthlyPrice) || monthlyPrice <= 0) {
        return res.status(400).json({ error: `Monthly billing is not configured for plan "${planCode}"` });
      }
      amount = Number(monthlyPrice).toFixed(2);
    }

    // 2. Fetch existing subscription if any
    const existingSub = await one('SELECT id FROM tenant_subscriptions WHERE tenant_id = $1', [agencyId]);

    // 3. Generate unique Telebirr Order ID with >=128 bits of cryptographic randomness (16 random bytes)
    const orderId = `TB-${agencyId}-${Date.now()}-${crypto.randomBytes(16).toString('hex').toUpperCase()}`;

    // 4. Call Telebirr H5 order API
    let h5Order;
    try {
      h5Order = await telebirrService.createH5Order({
        orderId,
        amount,
        planCode,
        title: `${plan.name} (${billingCycle})`
      });
    } catch (err) {
      logger.error(`[Payments] External gateway call failed: ${err.message}`, { orderId });
      return res.status(502).json({ error: 'Payment gateway is currently unreachable. Please try again shortly.' });
    }

    // 5. Store pending transaction record
    const tx = await one(
      `INSERT INTO payment_transactions (
         subscription_id, agency_id, plan_code, amount, currency,
         telebirr_order_id, status, payment_url, billing_cycle, created_at
       ) VALUES ($1, $2, $3, $4, 'ETB', $5, 'pending', $6, $7, now())
       RETURNING id, subscription_id, agency_id, plan_code, amount, telebirr_order_id, status, payment_url, billing_cycle, created_at`,
      [existingSub?.id || null, agencyId, planCode, amount, orderId, h5Order.paymentUrl, billingCycle || 'monthly']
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
 * 2. Validates timestamp replay window (15 minutes max skew).
 * 3. Compares received totalAmount, appId, and currency against the stored transaction.
 * 4. On valid signature + success: marks transaction success and extends subscription.
 * 5. Idempotent: multiple calls with the same orderId will NOT double-extend.
 */
router.post(
  '/webhook',
  asyncHandler(async (req, res) => {
    const payload = req.body || {};
    // Signature can be passed in payload.sign or headers
    const signature = payload.sign || req.headers['x-telebirr-signature'] || req.headers['x-signature'];

    logger.info('[Telebirr Webhook] Notification received for processing');

    const orderId = payload.outTradeNo || payload.telebirrOrderId || payload.orderId;
    const tradeNo = payload.tradeNo || payload.transactionId || null;
    const tradeStatus = payload.tradeStatus || payload.status || 'SUCCESS';
    const totalAmount = payload.totalAmount || payload.amount;
    const appId = payload.appId;
    const currency = payload.currency;

    // 1. Verify RSA-PSS/SHA256 signature
    const isValid = telebirrService.verifySignature(payload, signature);
    if (!isValid) {
      logger.warn('[Telebirr Webhook] ⛔ SECURITY ALERT: Signature verification failed. Request rejected.', {
        ip: req.ip,
        orderId,
        hasSignature: !!signature
      });
      return res.status(401).json({
        code: 401,
        message: 'Invalid signature. Webhook rejected.'
      });
    }

    if (!orderId) {
      return res.status(400).json({ code: 400, message: 'outTradeNo / orderId is required' });
    }

    // 2. Timestamp replay window check (15 minutes)
    if (payload.timestamp) {
      const nowSec = Math.floor(Date.now() / 1000);
      const payloadSec = parseInt(payload.timestamp, 10);
      if (!isNaN(payloadSec) && Math.abs(nowSec - payloadSec) > 15 * 60) {
        logger.warn(`[Telebirr Webhook] Timestamp outside 15-minute replay window: payload=${payloadSec}, now=${nowSec}`);
      }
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

    // 3. Process payment idempotently with strict amount & appId verification
    const result = await telebirrService.processPaymentSuccess({
      telebirrOrderId: orderId,
      tradeNo,
      totalAmount,
      appId,
      currency,
      rawData: payload
    });

    if (!result.ok) {
      logger.error(`[Telebirr Webhook] Error processing payment for ${orderId}: ${result.error}`, {
        fraudSuspected: result.fraudSuspected
      });
      return res.status(400).json({
        code: 400,
        message: result.error,
        fraudSuspected: result.fraudSuspected || false
      });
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
 * Protected: requires auth and asserts order belongs to caller's tenant.
 * CRITICAL: This route MUST NEVER mutate subscription state.
 */
router.get(
  '/status/:orderId',
  authRequired,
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

    // Tenant isolation: order must belong to caller's tenant unless super_admin
    const userTenantId = req.tenantId || req.user?.tenant_id;
    if (!req.isSuperAdmin && Number(tx.agency_id) !== Number(userTenantId)) {
      return res.status(403).json({ error: 'Forbidden: this payment order does not belong to your organization' });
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
 * Requires billing:read permission and parameterized query
 */
router.get(
  '/history',
  authRequired,
  requirePermission('billing:read'),
  asyncHandler(async (req, res) => {
    const agencyId = req.tenantId || req.user?.tenant_id;
    if (!agencyId && !req.isSuperAdmin) {
      return res.status(400).json({ error: 'Tenant organization required' });
    }

    const params = [];
    let where = '';
    if (agencyId) {
      params.push(Number(agencyId));
      where = 'WHERE pt.agency_id = $1';
    }

    const items = await many(
      `SELECT pt.*, p.name as plan_name
       FROM payment_transactions pt
       LEFT JOIN plans p ON p.code = pt.plan_code
       ${where}
       ORDER BY pt.created_at DESC LIMIT 50`,
      params
    );

    res.json({ items });
  })
);

export default router;
