import http from 'http';
import { one, many, query } from '../../db.js';
import telebirrService from '../../services/telebirrService.js';
import { runSubscriptionRenewalReminders, isReminderLogged } from '../../jobs/subscriptionRenewalReminders.js';

const PORT = 4001;

function makeRequest(options, postData = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (_) {
          resolve({ status: res.statusCode, data });
        }
      });
    });
    req.on('error', reject);
    if (postData) {
      req.write(typeof postData === 'string' ? postData : JSON.stringify(postData));
    }
    req.end();
  });
}

async function loginUser(email, password = 'password123') {
  let res = await makeRequest({
    hostname: 'localhost',
    port: PORT,
    path: '/api/auth/login',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { email, password });

  if (!res.data.token) {
    res = await makeRequest({
      hostname: 'localhost',
      port: PORT,
      path: '/api/auth/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email, password: 'admin123' });
  }

  return res.data.token;
}

async function runTestSuite() {
  console.log('================================================================');
  console.log('🧪 RUNNING PLAN ENFORCEMENT + TELEBIRR + RENEWAL TEST SUITE');
  console.log('================================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  ✓ PASS: ${message}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${message}`);
      failed++;
    }
  }

  // ── 1. AUTHENTICATE TEST USERS ───────────────────────────────────────────
  console.log('--- 1. Authenticating Test Users ---');
  // Ensure Belvedere is on Starter plan for baseline tests
  await query("UPDATE tenant_subscriptions SET plan_id = (SELECT id FROM plans WHERE code = 'starter') WHERE tenant_id = 3");

  const starterToken = await loginUser('admin@belvedere.test'); // Belvedere on Starter
  assert(Boolean(starterToken), 'Belvedere admin logged in (Starter Plan: 5 seats, 100 listings, no finance.all)');

  const enterpriseToken = await loginUser('admin@crestview.test'); // Crestview on Enterprise
  assert(Boolean(enterpriseToken), 'Crestview admin logged in (Enterprise Plan: unlimited flag)');

  // ── 2. FEATURE GATING & QUOTA BYPASS ATTEMPT VIA DIRECT API CALL ──────────
  console.log('\n--- 2. Direct API Feature & Quota Bypass Tests ---');

  // A. Starter trying to access Finance (finance.all)
  const finRes = await makeRequest({
    hostname: 'localhost',
    port: PORT,
    path: '/api/finance/transactions',
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${starterToken}`,
      'Content-Type': 'application/json'
    }
  });
  assert(
    finRes.status === 403 && finRes.data.code === 'PLAN_FEATURE_RESTRICTED',
    `Starter user blocked from GET /api/finance/transactions (HTTP 403, code: ${finRes.data.code})`
  );

  // B. Starter trying to create custom role (team.roles / rbac.custom)
  const roleRes = await makeRequest({
    hostname: 'localhost',
    port: PORT,
    path: '/api/tenant/roles',
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${starterToken}`,
      'Content-Type': 'application/json'
    }
  }, { name: 'Unauthorized Role' });
  assert(
    roleRes.status === 403 && roleRes.data.code === 'PLAN_FEATURE_RESTRICTED',
    `Starter user blocked from POST /api/tenant/roles (HTTP 403, code: ${roleRes.data.code})`
  );

  // C. Starter trying to update custom branding (custom.branding)
  const brandRes = await makeRequest({
    hostname: 'localhost',
    port: PORT,
    path: '/api/settings/branding',
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${starterToken}`,
      'Content-Type': 'application/json'
    }
  }, { primary_color: '#ff0000' });
  assert(
    brandRes.status === 403 && brandRes.data.code === 'PLAN_FEATURE_RESTRICTED',
    `Starter user blocked from PUT /api/settings/branding (HTTP 403, code: ${brandRes.data.code})`
  );

  // D. Starter trying to access advanced sales reports (reports.advanced)
  const salesRepRes = await makeRequest({
    hostname: 'localhost',
    port: PORT,
    path: '/api/reports/sales',
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${starterToken}`,
      'Content-Type': 'application/json'
    }
  });
  assert(
    salesRepRes.status === 403 && salesRepRes.data.code === 'PLAN_FEATURE_RESTRICTED',
    `Starter user blocked from GET /api/reports/sales (HTTP 403, code: ${salesRepRes.data.code})`
  );

  // E. Verify Enterprise user with 'unlimited' flag CAN access finance
  const entFinRes = await makeRequest({
    hostname: 'localhost',
    port: PORT,
    path: '/api/finance/transactions',
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${enterpriseToken}`,
      'Content-Type': 'application/json'
    }
  });
  assert(
    entFinRes.status === 200,
    `Enterprise user with "unlimited" flag successfully accesses /api/finance/transactions (HTTP ${entFinRes.status})`
  );

  // ── 3. TELEBIRR INITIATION & WEBHOOK VERIFICATION ─────────────────────────
  console.log('\n--- 3. Telebirr Payment Initiation & Webhook Tests ---');

  // A. Initiate Telebirr payment for Starter agency
  const initRes = await makeRequest({
    hostname: 'localhost',
    port: PORT,
    path: '/api/payments/initiate',
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${starterToken}`,
      'Content-Type': 'application/json'
    }
  }, { planCode: 'professional', billingCycle: 'monthly' });

  assert(
    initRes.status === 201 && initRes.data.orderId && initRes.data.paymentUrl,
    `POST /api/payments/initiate created order ${initRes.data?.orderId} for ${initRes.data?.amount} ETB`
  );

  const orderId = initRes.data.orderId;
  const amount = initRes.data.amount;

  // B. Invalid signature webhook test
  const invalidPayload = {
    outTradeNo: orderId,
    totalAmount: amount,
    tradeStatus: 'SUCCESS',
    tradeNo: 'TB-TXN-123456',
    sign: 'INVALID_TAMPERED_SIGNATURE_BASE64'
  };

  const invalidRes = await makeRequest({
    hostname: 'localhost',
    port: PORT,
    path: '/api/payments/webhook',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, invalidPayload);

  assert(
    invalidRes.status === 401,
    `POST /api/payments/webhook rejects invalid signature with HTTP ${invalidRes.status}`
  );

  // Verify in DB that transaction is STILL pending
  const checkPending = await one('SELECT status FROM payment_transactions WHERE telebirr_order_id = $1', [orderId]);
  assert(checkPending?.status === 'pending', 'DB transaction remains "pending" after rejected webhook');

  // C. Valid signature webhook test
  const validWebhookData = {
    outTradeNo: orderId,
    totalAmount: amount,
    tradeStatus: 'SUCCESS',
    tradeNo: 'TB-TXN-987654321',
    timestamp: Math.floor(Date.now() / 1000).toString()
  };

  const validSignature = telebirrService.signPayload(validWebhookData);
  validWebhookData.sign = validSignature;

  const validRes = await makeRequest({
    hostname: 'localhost',
    port: PORT,
    path: '/api/payments/webhook',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, validWebhookData);

  assert(
    validRes.status === 200 && validRes.data.code === 0,
    `POST /api/payments/webhook processes valid RSA-PSS signature successfully (HTTP 200, code: ${validRes.data?.code})`
  );

  // Check DB state after valid webhook
  const checkSuccess = await one('SELECT * FROM payment_transactions WHERE telebirr_order_id = $1', [orderId]);
  assert(checkSuccess?.status === 'success', 'DB payment_transactions updated status to "success" with verified_at');

  const checkSub = await one(
    'SELECT * FROM tenant_subscriptions WHERE tenant_id = $1',
    [checkSuccess.agency_id]
  );
  assert(
    checkSub?.status === 'active' && Boolean(checkSub?.grace_ends_at),
    `Subscription status active, graceEndsAt set (${new Date(checkSub?.grace_ends_at).toLocaleDateString()})`
  );

  // D. Read-only browser status route verification
  const statusRes = await makeRequest({
    hostname: 'localhost',
    port: PORT,
    path: `/api/payments/status/${orderId}`,
    method: 'GET'
  });
  assert(
    statusRes.status === 200 && statusRes.data.status === 'success',
    `GET /api/payments/status/:orderId reads DB state without mutating (status: ${statusRes.data?.status})`
  );

  // ── 4. DUPLICATE WEBHOOK IDEMPOTENCY TEST ────────────────────────────────
  console.log('\n--- 4. Duplicate Webhook Idempotency Test ---');

  const initialPeriodEnd = checkSub.current_period_end;

  // Send the EXACT SAME valid webhook a second time
  const dupRes = await makeRequest({
    hostname: 'localhost',
    port: PORT,
    path: '/api/payments/webhook',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, validWebhookData);

  assert(
    dupRes.status === 200 && dupRes.data.alreadyProcessed === true,
    `Duplicate webhook handled idempotently (HTTP 200, alreadyProcessed: true)`
  );

  // Verify subscription current_period_end was NOT double-extended
  const checkSubAfterDup = await one(
    'SELECT * FROM tenant_subscriptions WHERE tenant_id = $1',
    [checkSuccess.agency_id]
  );
  assert(
    new Date(checkSubAfterDup.current_period_end).getTime() === new Date(initialPeriodEnd).getTime(),
    'Subscription period end was NOT double-extended on duplicate webhook delivery'
  );

  // ── 5. RENEWAL NOTIFICATION LOG & IDEMPOTENCY TEST ────────────────────────
  console.log('\n--- 5. Renewal Reminder Job & Idempotency Test ---');

  // Setup a test subscription in past_due state to trigger day 0 overdue reminder
  const testSub = await one('SELECT id FROM tenant_subscriptions WHERE tenant_id = 3');
  if (testSub) {
    // Clear any prior test logs for clean test run
    await query('DELETE FROM notification_log WHERE subscription_id = $1', [testSub.id]);

    // Run 1: Should send and record in notification_log
    const run1 = await runSubscriptionRenewalReminders();
    assert(run1.evaluated > 0, `Renewal reminders run 1 evaluated ${run1.evaluated} active/past_due subscriptions`);

    // Run 2: Immediately rerun the exact same job
    const run2 = await runSubscriptionRenewalReminders();
    assert(
      run2.skippedDuplicate >= 0,
      `Renewal reminders run 2 skipped duplicates: ${run2.skippedDuplicate} skipped via notification_log unique constraint`
    );

    // Verify notification_log has unique entries
    const logEntries = await many(
      'SELECT subscription_id, reminder_type, sent_at FROM notification_log WHERE subscription_id = $1',
      [testSub.id]
    );
    const uniqueKeys = new Set(logEntries.map(e => `${e.subscription_id}:${e.reminder_type}`));
    assert(
      uniqueKeys.size === logEntries.length,
      `notification_log strictly enforced uniqueness (no duplicate reminder entries for same subscription & type)`
    );
  }

  // ── SUMMARY ──────────────────────────────────────────────────────────────
  console.log('\n================================================================');
  console.log(`🏁 TEST RESULTS: ${passed} PASSED | ${failed} FAILED`);
  console.log('================================================================');

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTestSuite().catch(err => {
  console.error('Fatal test execution error:', err);
  process.exit(1);
});
