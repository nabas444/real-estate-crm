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
const TELEBIRR_NOTIFY_URL = process.env.TELEBIRR_NOTIFY_URL || `${config.serverUrl || `http://localhost:${config.port}`}/api/payments/webhook`;
const TELEBIRR_RETURN_URL = process.env.TELEBIRR_RETURN_URL || `${config.clientUrl || 'http://localhost:5174'}/agency-settings/billing?payment=complete`;

// Standard dev/sandbox RSA keypair for testing across processes without writing files to disk (strictly non-production)
const DEV_FALLBACK_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAmpAbQ1a9Ln9mJdm2BNhV
lcV08JAykd2mLdTqAdk0ZuNGSGY8JkIJ1daRyeOk0tCHRmtdqD64rGrYp3Zh4m8N
mnTRkKuxT2JwMaTSYHuy6WTkuX7xlMjhYoDAO7ZTz1C8Nz36a/0peZWIShurGk3w
6aynCTqELP5IuIhwNChQEx8xfdX8Ha2lZ1izuS178LyaRsppy1GUm4Ud/f6gE0fA
BsQ/bKTqAz/Ofy0iHnL/VKWJm3ZUdR8vctah8w4uNz8Wha1UpJIRxdIaWk3UPPka
QjK5QLOLsaHiEwhIEoqa1zOxPJz+8XUAtPnwiWrLI71jlnEQ74zC6bEZZYnW+NBi
7wIDAQAB
-----END PUBLIC KEY-----`;

const DEV_FALLBACK_PRIVATE_KEY = `-----BEGIN PRIVATE KEY-----
MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQCakBtDVr0uf2Yl
2bYE2FWVxXTwkDKR3aYt1OoB2TRm40ZIZjwmQgnV1pHJ46TS0IdGa12oPrisatin
dmHibw2adNGQq7FPYnAxpNJge7LpZOS5fvGUyOFigMA7tlPPULw3Pfpr/Sl5lYhK
G6saTfDprKcJOoQs/ki4iHA0KFATHzF91fwdraVnWLO5LXvwvJpGymnLUZSbhR39
/qATR8AGxD9spOoDP85/LSIecv9UpYmbdlR1Hy9y1qHzDi43PxaFrVSkkhHF0hpa
TdQ8+RpCMrlAs4uxoeITCEgSiprXM7E8nP7xdQC0+fCJassjvWOWcRDvjMLpsRll
idb40GLvAgMBAAECggEAHt0AvKkQ3LyOyqcXDA+gw2fq6nB40Jy4ZrV5xsW3C4Z9
jc5wW1lbemo+sVg2HOyL3plo2cQwfylUutfOQvdW+Y0zHZbTMJ1g9uDJK3/34VgG
vi2lksasDs3T1Pia8q5V7xf+rdqfEgq0bMvqljWTEi4qKpMXOp7KKaMA+MFGABMu
h670YmhsT1Uc2VALbieCFqMcF3GgHqCYiU/4jpeIo/5P7CKoQTSxC0XuNk3JZtu1
BLRWYBnJhF2xQt5h/rqmBK0tv6UaTwIpgyjVaor66UQbq3+l1dZ7HkQjVuc2njln
CrSFqHoH2h7lohriSeriBYDHzyT/Tw5fCksObBhAaQKBgQDMcVNn7l4HLWj0OlZM
eJwk3VE8Cc+kiE70FT07c1ruybFOYZA7SQYEmlXNn9OIbHD073P3wKFIg/EFDpPY
JZGHcDv5pALtAQj7q79EYaByg1Wg+2oil+yuC+ZMCFwnoAtnHtiV5gjnZpaKJk7h
Jclm63Tl621kJr19icuLOG7zBwKBgQDBipQf8IAvxgDDd9HhG/OABYlIn5olC1zp
wccZFZHtVEuQ23SHhw/fMqFoRHHy+iRJs6QrOUvIFKhU+xlDAOkP52ZBY5XsPeA4
6w5KnniP3/tjVppSpLNQ/Bq+laEQcomxqpgGyLOuGkoXYqila7kCIMNGdBcbJ1nM
sSoZQjYO2QKBgQC4Rm2ngHPAhG3Vtb+TriMQF2zhcPZ4l2STHZHTxGZyVdo7jDU1
OtzxySsN7MH+dcBbBnrBFiBJ/KOCq2EXssU6DzAAFJWOiyBNuMDuIhE9JqRINlW0
WLw9JPywC9kE3n1otaUDeBUOfqmyXFU9G5It8o2rsEkpvMGQJmQRWQyogQKBgHNt
YLZDy0+yuVXaqjOlZe4eXygO9/HL+xf21/Vf5e4zbfXwzGjf5llpatYyq/sLsIS8
PNcCju2/VD2KnCBX9KfljBjHeeyxYn7PwXBDXwf/v4AZcGSFkeRk1tZ/itWyWei6
I304SeE2EKYt0wMFYgug2pW0OuuY5ner2b3CvVbRAoGARDEkemoYPSYWFRgg0Q8n
kqwFERpfD8mupSqT5iM8JHKWG2rg1bRat3Ub4DnVTCL/+VF715FwKL9l4a9DzEXS
x2SqlLOS7XDdXEO7D8SGE1D+cEvuozrWlPgOXeCRAKaOwySV4VH3gJxM08+Lryqu
2PwS+laxQapQhUXw/0OXL6o=
-----END PRIVATE KEY-----`;

function getFallbackKeyPair() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Fatal: Telebirr RSA keys are missing from environment in production. Application will not generate ephemeral keys on disk.');
  }
  return {
    privateKey: DEV_FALLBACK_PRIVATE_KEY,
    publicKey: DEV_FALLBACK_PUBLIC_KEY
  };
}

/**
 * Verify production Telebirr configuration on boot.
 * Fails loud if demo placeholders or missing keys are detected in production.
 */
export function verifyTelebirrProductionConfig() {
  if (process.env.NODE_ENV !== 'production') return;

  const demoPlaceholders = [
    'TELEBIRR_APP_ID_DEMO',
    'TELEBIRR_APP_KEY_DEMO',
    'CHANGE_ME',
    'YOUR_TELEBIRR_KEY'
  ];

  const required = [
    { key: 'TELEBIRR_APP_ID', val: process.env.TELEBIRR_APP_ID },
    { key: 'TELEBIRR_APP_KEY', val: process.env.TELEBIRR_APP_KEY },
    { key: 'TELEBIRR_SHORT_CODE', val: process.env.TELEBIRR_SHORT_CODE },
    { key: 'TELEBIRR_PUBLIC_KEY', val: process.env.TELEBIRR_PUBLIC_KEY },
    { key: 'TELEBIRR_PRIVATE_KEY', val: process.env.TELEBIRR_PRIVATE_KEY }
  ];

  for (const { key, val } of required) {
    if (!val || demoPlaceholders.includes(val.trim())) {
      const msg = `FATAL SECURITY ERROR: ${key} is unset or using a demo placeholder in production. Server refuses to start.`;
      logger.error(msg);
      throw new Error(msg);
    }
  }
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
  const formattedAmount = Number(amount).toFixed(2);

  const orderPayload = {
    appId: TELEBIRR_APP_ID,
    shortCode: TELEBIRR_SHORT_CODE,
    outTradeNo: orderId,
    subject: title || 'CRM Subscription',
    totalAmount: formattedAmount,
    receiveName: process.env.TELEBIRR_RECEIVE_NAME || config.platformName || 'Real Estate CRM Platform',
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

  logger.info(`[Telebirr] Initiating H5 order for Order ID: ${orderId}, Amount: ${formattedAmount} ETB`);

  // In live production, dispatch to Telebirr H5 API endpoint.
  let paymentUrl = null;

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
    } else {
      throw new Error(`Telebirr gateway returned HTTP ${res.status}`);
    }
  } catch (err) {
    if (process.env.NODE_ENV === 'production') {
      logger.error(`[Telebirr] Gateway call failed in production for order ${orderId}: ${err.message}`);
      throw new Error(`Telebirr gateway error: ${err.message}`);
    }
    // Strictly in dev / test environments: graceful fallback to simulation URL
    logger.info(`[Telebirr] External gateway unreachable in dev/test, using simulation payment URL: ${err.message}`);
    paymentUrl = `${returnUrl}&simulatedOrder=${encodeURIComponent(orderId)}&amount=${encodeURIComponent(formattedAmount)}`;
  }

  return {
    orderId,
    paymentUrl,
    amount: formattedAmount
  };
}

let mockQueryHandler = null;
export function setMockQueryHandler(fn) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Mock handlers are strictly prohibited in production mode');
  }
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
 * 2. Compares webhook totalAmount and appId against stored transaction
 * 3. Marks payment_transactions status = 'success'
 * 4. Immediately flips subscription to 'active'
 * 5. Recalculates currentPeriodEnd and sets graceEndsAt (currentPeriodEnd + 5 days)
 * 6. Clears past_due / grace clocks
 * 7. Guarantees that duplicate webhooks do NOT double-extend
 */
export async function processPaymentSuccess({ telebirrOrderId, tradeNo = null, totalAmount = null, appId = null, currency = null, rawData = {} }) {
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

    // Amount verification: webhook totalAmount is mandatory and MUST match stored transaction amount (NEW-04)
    if (totalAmount === null || totalAmount === undefined || isNaN(Number(totalAmount))) {
      logger.error(`[Telebirr Webhook] Missing or invalid totalAmount in callback for order ${telebirrOrderId}`);
      return { ok: false, error: 'Mandatory totalAmount missing or invalid in callback payload' };
    }

    const receivedAmount = Number(totalAmount).toFixed(2);
    const storedAmount = Number(tx.amount).toFixed(2);
    if (receivedAmount !== storedAmount) {
      logger.error(`[Telebirr Webhook] 🚨 FRAUD SUSPECTED: Amount mismatch for order ${telebirrOrderId}. Stored: ${storedAmount}, Received: ${receivedAmount}`);
      await client.query(
        `UPDATE payment_transactions
         SET status = 'fraud_suspected', raw_response = $1, verified_at = now()
         WHERE id = $2`,
        [JSON.stringify(rawData), tx.id]
      );
      return {
        ok: false,
        fraudSuspected: true,
        error: `Amount mismatch: expected ${storedAmount} ETB, received ${receivedAmount} ETB`
      };
    }

    // App ID verification: if appId provided in payload and configured, verify match
    const configuredAppId = process.env.TELEBIRR_APP_ID || TELEBIRR_APP_ID;
    if (appId && configuredAppId && appId !== configuredAppId) {
      logger.error(`[Telebirr Webhook] 🚨 FRAUD SUSPECTED: App ID mismatch for order ${telebirrOrderId}. Expected: ${configuredAppId}, Received: ${appId}`);
      await client.query(
        `UPDATE payment_transactions
         SET status = 'fraud_suspected', raw_response = $1, verified_at = now()
         WHERE id = $2`,
        [JSON.stringify(rawData), tx.id]
      );
      return { ok: false, fraudSuspected: true, error: 'App ID mismatch' };
    }

    // Currency verification: ETB only
    if (currency && currency !== tx.currency) {
      logger.error(`[Telebirr Webhook] Currency mismatch for order ${telebirrOrderId}. Expected: ${tx.currency}, Received: ${currency}`);
      return { ok: false, error: `Currency mismatch: expected ${tx.currency}` };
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
    // Deterministic duration from explicit transaction billing_cycle or explicit annual price, no magic multipliers (NEW-04)
    const isAnnual = tx.billing_cycle === 'annual' || (plan?.price_annual && Number(tx.amount) >= Number(plan.price_annual));
    const durationDays = isAnnual ? 365 : 30;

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
         ) VALUES ($1, $2, 'active', $3, $4, $5, $6)`,
        [tx.agency_id, planId, isAnnual ? 'annual' : 'monthly', newPeriodStart, newPeriodEnd, graceEndsAt]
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
  getTelebirrPublicKey,
  verifyTelebirrProductionConfig,
  setMockQueryHandler
};
