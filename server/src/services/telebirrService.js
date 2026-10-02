import crypto from 'crypto';
import { query, one, withTransaction } from '../db.js';
import { logger } from '../util/logger.js';
import config from '../config.js';
import { logActivity } from '../util/helpers.js';
import notificationService from './notificationService.js';
import { reconcilePendingUpgradeRequests } from './planUpgradeService.js';

// Configuration from environment variables
const TELEBIRR_APP_ID = process.env.TELEBIRR_APP_ID || 'TELEBIRR_APP_ID_DEMO';
const TELEBIRR_APP_KEY = process.env.TELEBIRR_APP_KEY || 'TELEBIRR_APP_KEY_DEMO';
const TELEBIRR_SHORT_CODE = process.env.TELEBIRR_SHORT_CODE || '10011';
const TELEBIRR_PAYMENT_URL = process.env.TELEBIRR_PAYMENT_URL || 'https://app.ethiomobilemoney.et:2121/ammapi/payment/service-open/createOrder';
const TELEBIRR_QUERY_URL = process.env.TELEBIRR_QUERY_URL || 'https://app.ethiomobilemoney.et:2121/ammapi/payment/service-open/queryOrder';
const TELEBIRR_NOTIFY_URL = process.env.TELEBIRR_NOTIFY_URL || `${config.clientUrl?.replace(/:\d+$/, ':4001') || 'http://localhost:4001'}/api/payments/webhook`;
const TELEBIRR_RETURN_URL = process.env.TELEBIRR_RETURN_URL || `${config.clientUrl || 'http://localhost:5174'}/agency-settings/billing?payment=complete`;

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const KEYS_DIR = path.resolve(__dirname, '../../keys');
const PRIV_KEY_PATH = path.join(KEYS_DIR, 'telebirr_private.pem');
const PUB_KEY_PATH = path.join(KEYS_DIR, 'telebirr_public.pem');

// Shared RSA keypair for testing/sandbox across processes if not provided in environment
let localKeyPair = null;
function getFallbackKeyPair() {
  if (localKeyPair) return localKeyPair;

  try {
    if (fs.existsSync(PRIV_KEY_PATH) && fs.existsSync(PUB_KEY_PATH)) {
      localKeyPair = {
        privateKey: fs.readFileSync(PRIV_KEY_PATH, 'utf8'),
        publicKey: fs.readFileSync(PUB_KEY_PATH, 'utf8')
      };
      return localKeyPair;
    }
  } catch (_) {}

  localKeyPair = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });

  try {
    if (!fs.existsSync(KEYS_DIR)) {
      fs.mkdirSync(KEYS_DIR, { recursive: true });
    }
    fs.writeFileSync(PRIV_KEY_PATH, localKeyPair.privateKey, 'utf8');
    fs.writeFileSync(PUB_KEY_PATH, localKeyPair.publicKey, 'utf8');
  } catch (_) {}

  return localKeyPair;
}

export function getTelebirrPrivateKey() {
  return process.env.TELEBIRR_PRIVATE_KEY || getFallbackKeyPair().privateKey;
}

export function getTelebirrPublicKey() {
  return process.env.TELEBIRR_PUBLIC_KEY || getFallbackKeyPair().publicKey;
}

/**
 * Generate standard string format for Telebirr signature
 * Sorts object keys alphabetically and concatenates key=value pairs with '&'
 */
export function buildSignString(data) {
  if (typeof data === 'string') return data;
  if (!data || typeof data !== 'object') return '';

  const filteredKeys = Object.keys(data)
    .filter(k => k !== 'sign' && data[k] !== undefined && data[k] !== null && data[k] !== '')
    .sort();

  return filteredKeys.map(k => `${k}=${data[k]}`).join('&');
}

/**
 * Sign payload string using RSA-PSS with SHA256 (Telebirr standard spec)
 */
export function signPayload(data, privateKey = getTelebirrPrivateKey()) {
  const signString = typeof data === 'string' ? data : buildSignString(data);
  const signer = crypto.createSign('SHA256');
  signer.update(signString);
  signer.end();

  return signer.sign({
    key: privateKey,
    padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
    saltLength: crypto.constants.RSA_PSS_SALTLEN_DIGEST
  }, 'base64');
}

/**
 * Verify signature against data using Telebirr public key (RSA-PSS with SHA256)
 */
export function verifySignature(data, signature, publicKey = getTelebirrPublicKey()) {
  if (!signature) return false;
  try {
    const signString = typeof data === 'string' ? data : buildSignString(data);
    const verifier = crypto.createVerify('SHA256');
    verifier.update(signString);
    verifier.end();

    return verifier.verify({
      key: publicKey,
      padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
      saltLength: crypto.constants.RSA_PSS_SALTLEN_DIGEST
    }, signature, 'base64');
  } catch (err) {
    logger.warn('[Telebirr] Signature verification threw error:', { error: err.message });
    return false;
  }
}

/**
 * Call Telebirr H5 Create Order API
 */
export async function createH5Order({ orderId, amount, title, notifyUrl = TELEBIRR_NOTIFY_URL, returnUrl = TELEBIRR_RETURN_URL }) {
  const nonce = crypto.randomBytes(16).toString('hex');
  const timestamp = Math.floor(Date.now() / 1000).toString();

  const orderPayload = {
    appId: TELEBIRR_APP_ID,
    shortCode: TELEBIRR_SHORT_CODE,
    outTradeNo: orderId,
    subject: title || 'CRM Subscription',
    totalAmount: Number(amount).toFixed(2),
    receiveName: 'NATSTONE CRM Platforms',
    notifyUrl,
    returnUrl,
    timestamp,
    nonce,
    timeoutExpress: '30m'
  };

  const signature = signPayload(orderPayload);
  const requestBody = {
    ...orderPayload,
    sign: signature
  };

  logger.info(`[Telebirr] Initiating H5 order for Order ID: ${orderId}, Amount: ${amount} ETB`);

  // In live production, dispatch to Telebirr H5 API endpoint.
  // In development/test environments or when Telebirr endpoint is unreachable, fallback to simulation URL.
  let paymentUrl = `${TELEBIRR_PAYMENT_URL}?orderId=${encodeURIComponent(orderId)}&amount=${encodeURIComponent(amount)}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);

    const res = await fetch(TELEBIRR_PAYMENT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (res.ok) {
      const json = await res.json();
      if (json.data?.toPayUrl) {
        paymentUrl = json.data.toPayUrl;
      }
    }
  } catch (err) {
    // Graceful fallback for sandbox / mock testing
    logger.info(`[Telebirr] External gateway unreachable, using simulation payment URL: ${err.message}`);
    paymentUrl = `${returnUrl}&simulatedOrder=${encodeURIComponent(orderId)}&amount=${encodeURIComponent(amount)}`;
  }

  return {
    orderId,
    paymentUrl,
    amount: Number(amount).toFixed(2)
  };
}

let mockQueryHandler = null;
export function setMockQueryHandler(fn) {
  mockQueryHandler = fn;
}

/**
 * Query Telebirr order status API
 */
export async function queryTelebirrOrder(orderId) {
  const nonce = crypto.randomBytes(16).toString('hex');
  const timestamp = Math.floor(Date.now() / 1000).toString();

  const queryPayload = {
    appId: TELEBIRR_APP_ID,
    shortCode: TELEBIRR_SHORT_CODE,
    outTradeNo: orderId,
    timestamp,
    nonce
  };

  const signature = signPayload(queryPayload);

  if (typeof mockQueryHandler === 'function') {
    return await mockQueryHandler(orderId, { ...queryPayload, sign: signature });
  }

  try {
    const res = await fetch(TELEBIRR_QUERY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...queryPayload, sign: signature })
    });
    if (res.ok) {
      const data = await res.json();
      return data;
    }
  } catch (err) {
    logger.warn(`[Telebirr] queryTelebirrOrder network error for ${orderId}: ${err.message}`);
  }

  return null;
}

/**
 * Process Telebirr payment success idempotently
 * 1. Verifies order is currently in pending state
 * 2. Marks payment_transactions status = 'success'
 * 3. Immediately flips subscription to 'active'
 * 4. Recalculates currentPeriodEnd and sets graceEndsAt (currentPeriodEnd + 5 days)
 * 5. Clears past_due / grace clocks
 * 6. Guarantees that duplicate webhooks do NOT double-extend
 */
export async function processPaymentSuccess({ telebirrOrderId, tradeNo = null, rawData = {} }) {
  return await withTransaction(async (client) => {
    // Lock transaction record for update
    const txRes = await client.query(
      `SELECT * FROM payment_transactions WHERE telebirr_order_id = $1 FOR UPDATE`,
      [telebirrOrderId]
    );

    if (txRes.rows.length === 0) {
      return { ok: false, error: 'Transaction record not found' };
    }

    const tx = txRes.rows[0];

    // Idempotency: if already marked success, return without double-extending
    if (tx.status === 'success') {
      logger.info(`[Telebirr] Idempotency: Order ${telebirrOrderId} already processed successfully. Skipping.`);
      return { ok: true, alreadyProcessed: true, transaction: tx };
    }

    // 1. Mark transaction success
    await client.query(
      `UPDATE payment_transactions
       SET status = 'success', trade_no = COALESCE($1, trade_no), raw_response = $2, verified_at = now()
       WHERE id = $3`,
      [tradeNo, JSON.stringify(rawData), tx.id]
    );

    // 2. Fetch target plan
    const planRes = await client.query(`SELECT * FROM plans WHERE code = $1`, [tx.plan_code]);
    const plan = planRes.rows[0];
    const planId = plan?.id;

    // 3. Fetch current subscription
    const subRes = await client.query(
      `SELECT * FROM tenant_subscriptions WHERE tenant_id = $1 FOR UPDATE`,
      [tx.agency_id]
    );

    const now = new Date();
    // Default 30 days subscription duration
    const durationDays = 30;

    let newPeriodStart = now;
    let newPeriodEnd = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);

    if (subRes.rows.length > 0) {
      const currentSub = subRes.rows[0];
      const existingEnd = currentSub.current_period_end ? new Date(currentSub.current_period_end) : null;

      // If active and end date is in the future, extend from existing end date
      if (currentSub.status === 'active' && existingEnd && existingEnd > now) {
        newPeriodStart = currentSub.current_period_start || now;
        newPeriodEnd = new Date(existingEnd.getTime() + durationDays * 24 * 60 * 60 * 1000);
      } else {
        // If past_due, expired, or lapsed: recalculate from payment date (now)
        newPeriodStart = now;
        newPeriodEnd = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);
      }

      // graceEndsAt is strictly currentPeriodEnd + 5 days
      const graceEndsAt = new Date(newPeriodEnd.getTime() + 5 * 24 * 60 * 60 * 1000);

      await client.query(
        `UPDATE tenant_subscriptions
         SET plan_id = COALESCE($1, plan_id),
             status = 'active',
             current_period_start = $2,
             current_period_end = $3,
             grace_ends_at = $4,
             updated_at = now()
         WHERE tenant_id = $5`,
        [planId || null, newPeriodStart, newPeriodEnd, graceEndsAt, tx.agency_id]
      );
    } else {
      const graceEndsAt = new Date(newPeriodEnd.getTime() + 5 * 24 * 60 * 60 * 1000);
      await client.query(
        `INSERT INTO tenant_subscriptions (
           tenant_id, plan_id, status, billing_cycle, current_period_start, current_period_end, grace_ends_at
         ) VALUES ($1, $2, 'active', 'monthly', $3, $4, $5)`,
        [tx.agency_id, planId, newPeriodStart, newPeriodEnd, graceEndsAt]
      );
    }

    // 4. Update organization status to active and sync limits
    const graceEndsAt = new Date(newPeriodEnd.getTime() + 5 * 24 * 60 * 60 * 1000);
    await client.query(
      `UPDATE organizations
       SET status = 'active',
           grace_period_ends_at = $1,
           max_users = COALESCE($2, max_users),
           max_properties = COALESCE($3, max_properties),
           updated_at = now()
       WHERE id = $4`,
      [graceEndsAt, plan?.max_users || null, plan?.max_properties || null, tx.agency_id]
    );

    // 5. Reconcile any pending upgrade requests for this tenant
    if (planId) {
      await reconcilePendingUpgradeRequests({
        tenantId: tx.agency_id,
        newPlanId: planId,
        reason: 'Approved via Telebirr payment settlement'
      }).catch(err => logger.warn('[Telebirr] Plan reconciliation warning:', err.message));
    }

    logger.info(`[Telebirr] Subscription successfully renewed for Agency ${tx.agency_id}. New Period End: ${newPeriodEnd.toISOString()}`);

    // Send confirmation in-app notification & email
    const adminUser = await one(
      `SELECT id, name, email FROM users WHERE tenant_id = $1 AND role IN ('admin', 'manager') AND active = true ORDER BY id ASC LIMIT 1`,
      [tx.agency_id]
    );

    if (adminUser) {
      notificationService.dispatchNotification({
        userId: adminUser.id,
        tenantId: tx.agency_id,
        type: 'subscription',
        title: '🎉 Subscription Payment Confirmed',
        body: `Your payment of ${tx.amount} ETB via Telebirr has been verified. Your workspace is active through ${newPeriodEnd.toLocaleDateString()}.`,
        link: '/billing',
        metadata: {
          tenant_id: tx.agency_id,
          order_id: tx.telebirr_order_id,
          amount: tx.amount,
          plan_code: tx.plan_code
        }
      }).catch(err => logger.warn('[Telebirr] Notification dispatch error:', err.message));
    }

    return {
      ok: true,
      alreadyProcessed: false,
      transaction: tx,
      currentPeriodEnd: newPeriodEnd
    };
  });
}

export default {
  signPayload,
  verifySignature,
  buildSignString,
  createH5Order,
  queryTelebirrOrder,
  processPaymentSuccess,
  getTelebirrPrivateKey,
  getTelebirrPublicKey
};
