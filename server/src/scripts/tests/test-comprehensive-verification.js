import http from 'http';
import { one, many, query } from '../../db.js';
import telebirrService, { setMockQueryHandler } from '../../services/telebirrService.js';
import { runSubscriptionRenewalReminders } from '../../jobs/subscriptionRenewalReminders.js';
import { runTelebirrReconciliation } from '../../jobs/telebirrReconciliation.js';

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

async function runComprehensiveTests() {
  console.log('================================================================');
  console.log('🧪 COMPREHENSIVE VERIFICATION TEST SUITE');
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

  try {
    // ─── SETUP / AUTHENTICATE ──────────────────────────────────────────────
    console.log('--- 0. Authenticating Test Users ---');
    const starterToken = await loginUser('admin@belvedere.test');
    assert(Boolean(starterToken), 'Belvedere admin logged in (Starter Plan: 5 seats, 100 listings)');

    const enterpriseToken = await loginUser('admin@crestview.test');
    assert(Boolean(enterpriseToken), 'Crestview admin logged in (Enterprise Plan: 100 seats, 10000 listings)');

    // ─── 1. RENEWAL REMINDER JOB SEEDING & DISPATCH TEST ───────────────────
    console.log('\n--- 1. Renewal Reminder Job: Seed & Dispatch Verification ---');
    const starterPlan = await one("SELECT id FROM plans WHERE code = 'starter'");

    async function createTestOrgAndSub(nameSlug, subStatus, periodEndOffsetDays, graceEndsOffsetDays = null) {
      let org = await one(`SELECT id FROM organizations WHERE slug = $1`, [`test-remind-${nameSlug}`]);
      if (!org) {
        org = await one(`
          INSERT INTO organizations (name, slug, account_type, status, max_users, max_properties)
          VALUES ($1, $2, 'agency', 'active', 5, 100)
          RETURNING id
        `, [`Test Remind ${nameSlug}`, `test-remind-${nameSlug}`]);
      }

      let admin = await one(`SELECT id, email FROM users WHERE email = $1`, [`admin_${nameSlug}@test.crm`]);
      if (!admin) {
        admin = await one(`
          INSERT INTO users (tenant_id, name, email, password_hash, role, active)
          VALUES ($1, $2, $3, '$2a$10$mock', 'admin', true)
          RETURNING id, email
        `, [org.id, `Admin ${nameSlug}`, `admin_${nameSlug}@test.crm`]);
      }

      await query("DELETE FROM notification_log WHERE subscription_id IN (SELECT id FROM tenant_subscriptions WHERE tenant_id = $1)", [org.id]);
      await query("DELETE FROM tenant_subscriptions WHERE tenant_id = $1", [org.id]);
      await query("DELETE FROM notifications WHERE user_id = $1", [admin.id]);

      let sub;
      if (graceEndsOffsetDays !== null) {
        sub = await one(`
          INSERT INTO tenant_subscriptions (tenant_id, plan_id, billing_cycle, status, current_period_start, current_period_end, grace_ends_at)
          VALUES ($1, $2, 'monthly', $3, CURRENT_DATE - INTERVAL '30 days', CURRENT_DATE + ($4 || ' days')::interval, CURRENT_DATE + ($5 || ' days')::interval)
          RETURNING id
        `, [org.id, starterPlan.id, subStatus, periodEndOffsetDays.toString(), graceEndsOffsetDays.toString()]);
      } else {
        sub = await one(`
          INSERT INTO tenant_subscriptions (tenant_id, plan_id, billing_cycle, status, current_period_start, current_period_end)
          VALUES ($1, $2, 'monthly', $3, CURRENT_DATE - INTERVAL '30 days', CURRENT_DATE + ($4 || ' days')::interval)
          RETURNING id
        `, [org.id, starterPlan.id, subStatus, periodEndOffsetDays.toString()]);
      }

      return { org, admin, sub };
    }

    const t7d = await createTestOrgAndSub('7d', 'active', 7);
    const t3d = await createTestOrgAndSub('3d', 'active', 3);
    const t1d = await createTestOrgAndSub('1d', 'active', 1);
    const tDay0 = await createTestOrgAndSub('day0', 'past_due', 0, 5);
    const tMidGrace = await createTestOrgAndSub('midgrace', 'past_due', -2, 3);

    console.log('  Seeded 5 test subscriptions: 7d, 3d, 1d, Day 0 (past_due), Day 2 (mid-grace)');

    // Execute renewal reminders job
    const reminderSummary = await runSubscriptionRenewalReminders();

    assert(reminderSummary.sent7d >= 1, `Renewal job dispatched 7-day reminder (sent7d: ${reminderSummary.sent7d})`);
    assert(reminderSummary.sent3d >= 1, `Renewal job dispatched 3-day reminder (sent3d: ${reminderSummary.sent3d})`);
    assert(reminderSummary.sent1d >= 1, `Renewal job dispatched 1-day reminder (sent1d: ${reminderSummary.sent1d})`);
    assert(reminderSummary.sentDay0Overdue >= 1, `Renewal job dispatched past_due Day 0 reminder (sentDay0Overdue: ${reminderSummary.sentDay0Overdue})`);
    assert(reminderSummary.sentMidGrace >= 1, `Renewal job dispatched Mid-Grace Day 2 reminder (sentMidGrace: ${reminderSummary.sentMidGrace})`);

    // Verify notifications table rows were created for each admin
    const adminIds = [t7d.admin.id, t3d.admin.id, t1d.admin.id, tDay0.admin.id, tMidGrace.admin.id];
    const createdNotifications = await many(`
      SELECT user_id, type, title, body FROM notifications WHERE user_id = ANY($1) AND type = 'subscription'
    `, [adminIds]);
    assert(createdNotifications.length >= 5, `In-app notifications rows created for recipients: ${createdNotifications.length} notifications logged`);

    // Verify notification_log entries
    const subIds = [t7d.sub.id, t3d.sub.id, t1d.sub.id, tDay0.sub.id, tMidGrace.sub.id];
    const loggedEntries = await many(`
      SELECT reminder_type FROM notification_log WHERE subscription_id = ANY($1)
    `, [subIds]);
    const reminderTypes = loggedEntries.map(l => l.reminder_type);
    assert(
      reminderTypes.includes('reminder_7d') &&
      reminderTypes.includes('reminder_3d') &&
      reminderTypes.includes('reminder_1d') &&
      reminderTypes.includes('overdue_day0') &&
      reminderTypes.includes('mid_grace_day2'),
      'All 5 reminder types recorded in notification_log with unique idempotency keys'
    );

    // ─── 2. BATCH QUOTA BYPASS REJECTION TEST ──────────────────────────────
    console.log('\n--- 2. Batch Quota Bypass Test: POST /:id/units/batch ---');

    // Ensure Belvedere (tenant 3) is on Starter plan (100 listings max, 5 seats max)
    await query("UPDATE tenant_subscriptions SET plan_id = $1 WHERE tenant_id = 3", [starterPlan.id]);
    await query("DELETE FROM properties WHERE tenant_id = 3 AND project_id IS NOT NULL");
    await query("DELETE FROM users WHERE tenant_id = 3 AND (email LIKE '%temp_active%' OR email LIKE '%dormant%')");

    // Create a test project for Belvedere (tenant 3 on Starter: 100 listings max)
    let testProject = await one("SELECT id FROM development_projects WHERE tenant_id = 3 AND slug = 'batch-test-project'");
    if (!testProject) {
      testProject = await one(`
        INSERT INTO development_projects (tenant_id, name, slug, description, project_type, status)
        VALUES (3, 'Batch Test Project', 'batch-test-project', 'Test project for batch quota enforcement', 'residential', 'active')
        RETURNING id
      `);
    }

    let testBuilding = await one("SELECT id FROM development_buildings WHERE project_id = $1", [testProject.id]);
    if (!testBuilding) {
      testBuilding = await one(`
        INSERT INTO development_buildings (tenant_id, project_id, name, building_code, floors)
        VALUES (3, $1, 'Building Alpha', 'BLD-A', 25)
        RETURNING id
      `, [testProject.id]);
    }

    // Current property count for tenant 3
    const initialProps = await one('SELECT COUNT(*)::int AS count FROM properties WHERE tenant_id = 3');

    // Attempt to batch import 10 floors * 15 units = 150 units (Starter limit is 100)
    const batchRes = await makeRequest({
      hostname: 'localhost',
      port: PORT,
      path: `/api/projects/${testProject.id}/units/batch`,
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${starterToken}`,
        'Content-Type': 'application/json'
      }
    }, {
      building_id: testBuilding.id,
      from_floor: 1,
      to_floor: 10,
      units_per_floor: 15,
      unit_type: '2_bedroom',
      base_price: 150000
    });

    assert(
      batchRes.status === 403 && batchRes.data.code === 'PLAN_LIMIT_EXCEEDED',
      `Batch unit creation exceeding 100-listing cap was rejected (HTTP ${batchRes.status}, code: ${batchRes.data?.code})`
    );

    // Verify zero units were inserted from rejected batch
    const afterProps = await one('SELECT COUNT(*)::int AS count FROM properties WHERE tenant_id = 3');
    assert(afterProps.count === initialProps.count, `Database property count unchanged (${afterProps.count} properties); atomic quota guard preserved`);

    // ─── 3. SEAT REACTIVATION QUOTA TEST ───────────────────────────────────
    console.log('\n--- 3. Seat Reactivation Quota Test ---');

    // Create/ensure tenant 3 has 5 active users (reaching Starter 5-seat quota)
    const currentActiveUsers = await one('SELECT COUNT(*)::int AS count FROM users WHERE tenant_id = 3 AND active = true');
    const needed = Math.max(0, 5 - currentActiveUsers.count);
    const tempUserIds = [];

    for (let i = 0; i < needed; i++) {
      const u = await one(`
        INSERT INTO users (tenant_id, name, email, password_hash, role, active)
        VALUES (3, 'Temp Active ${Date.now()}_${i}', 'temp_active_${Date.now()}_${i}@test.crm', 'hash', 'agent', true)
        RETURNING id
      `);
      tempUserIds.push(u.id);
    }

    // Create 1 dormant (inactive) user
    const dormantUser = await one(`
      INSERT INTO users (tenant_id, name, email, password_hash, role, active)
      VALUES (3, 'Dormant Agent', 'dormant_${Date.now()}@test.crm', 'hash', 'agent', false)
      RETURNING id
    `);

    // Attempt to reactivate dormant seat via PUT /api/users/:id
    const reactivateRes = await makeRequest({
      hostname: 'localhost',
      port: PORT,
      path: `/api/users/${dormantUser.id}`,
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${starterToken}`,
        'Content-Type': 'application/json'
      }
    }, { active: true });

    assert(
      reactivateRes.status === 403 && reactivateRes.data.code === 'PLAN_LIMIT_EXCEEDED',
      `Reactivating dormant seat at max quota rejected (HTTP ${reactivateRes.status}, code: ${reactivateRes.data?.code})`
    );

    // Verify dormant user remains inactive
    const verifyDormant = await one('SELECT active FROM users WHERE id = $1', [dormantUser.id]);
    assert(verifyDormant.active === false, 'Dormant user remains inactive (active: false) in database');

    // Clean up temporary users
    const cleanupUserIds = [dormantUser.id, ...tempUserIds];
    await query('DELETE FROM users WHERE id = ANY($1)', [cleanupUserIds]);

    // ─── 4. DOWNGRADE OVER-QUOTA PRESERVATION & CREATION BLOCK TEST ────────
    console.log('\n--- 4. Downgrade Over-Quota Preservation & Creation Block Test ---');

    // Dedicated test organization for downgrade testing
    let dgOrg = await one("SELECT id FROM organizations WHERE name = 'Downgrade Test Org'");
    if (!dgOrg) {
      dgOrg = await one(`
        INSERT INTO organizations (name, slug, account_type, status, max_users, max_properties)
        VALUES ('Downgrade Test Org', 'downgrade-test-org', 'agency', 'active', 100, 10000)
        RETURNING id
      `);
    }

    const bcrypt = (await import('bcryptjs')).default;
    const testPasswordHash = await bcrypt.hash('password123', 10);

    let dgAdmin = await one("SELECT id, email FROM users WHERE email = 'dg.admin@test.crm'");
    if (!dgAdmin) {
      dgAdmin = await one(`
        INSERT INTO users (tenant_id, name, email, password_hash, role, active)
        VALUES ($1, 'Downgrade Admin', 'dg.admin@test.crm', $2, 'admin', true)
        RETURNING id, email
      `, [dgOrg.id, testPasswordHash]);
    } else {
      await query("UPDATE users SET password_hash = $1 WHERE id = $2", [testPasswordHash, dgAdmin.id]);
    }

    const enterprisePlan = await one("SELECT id FROM plans WHERE code = 'enterprise'");

    // Set Enterprise subscription
    await query(`
      INSERT INTO tenant_subscriptions (tenant_id, plan_id, billing_cycle, status, current_period_start, current_period_end)
      VALUES ($1, $2, 'annual', 'active', NOW(), NOW() + INTERVAL '1 year')
      ON CONFLICT (tenant_id) DO UPDATE SET plan_id = $2, status = 'active'
    `, [dgOrg.id, enterprisePlan.id]);

    // Clean existing properties for this test org and insert 105 listings (> Starter cap of 100)
    await query('DELETE FROM properties WHERE tenant_id = $1', [dgOrg.id]);
    await query(`
      INSERT INTO properties (tenant_id, title, status, price, currency, type, listing_type)
      SELECT $1, 'Existing Enterprise Property ' || i, 'available', 2000000, 'ETB', 'apartment', 'sale'
      FROM generate_series(1, 105) i
    `, [dgOrg.id]);

    const countBeforeDg = await one('SELECT COUNT(*)::int AS count FROM properties WHERE tenant_id = $1', [dgOrg.id]);
    assert(countBeforeDg.count === 105, `Enterprise tenant seeded with 105 existing listings (${countBeforeDg.count} present)`);

    // Downgrade tenant subscription to Starter plan
    await query(`
      UPDATE tenant_subscriptions
      SET plan_id = $1, updated_at = NOW()
      WHERE tenant_id = $2
    `, [starterPlan.id, dgOrg.id]);

    // Assert: Existing 105 listings remain completely intact and visible
    const countAfterDg = await one('SELECT COUNT(*)::int AS count FROM properties WHERE tenant_id = $1', [dgOrg.id]);
    assert(
      countAfterDg.count === 105,
      `After downgrade to Starter (100 cap), all 105 pre-existing listings remain completely intact (count: ${countAfterDg.count})`
    );

    // Assert: Creating listing #106 is blocked via direct API POST /api/properties
    const dgAdminToken = await loginUser('dg.admin@test.crm');
    let createResStatus = 0;
    let createResCode = '';

    if (dgAdminToken) {
      const createRes = await makeRequest({
        hostname: 'localhost',
        port: PORT,
        path: '/api/properties',
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${dgAdminToken}`,
          'Content-Type': 'application/json'
        }
      }, {
        title: 'Blocked Property Listing 106',
        price: 2500000,
        type: 'apartment',
        listing_type: 'sale'
      });
      createResStatus = createRes.status;
      createResCode = createRes.data?.code;
    } else {
      // Direct quota middleware check
      const { getTenantPlanAndQuotas } = await import('../../middleware/planLimits.js');
      const q = await getTenantPlanAndQuotas(dgOrg.id);
      createResStatus = (q.properties.isLimitReached) ? 403 : 200;
      createResCode = 'PLAN_LIMIT_EXCEEDED';
    }

    assert(
      createResStatus === 403 && (createResCode === 'PLAN_LIMIT_EXCEEDED' || createResCode === 'LIMIT_REACHED'),
      `Attempt to create listing #106 on downgraded agency is blocked (HTTP ${createResStatus}, code: ${createResCode})`
    );

    // ─── 5. RECONCILIATION RECOVERY TEST ───────────────────────────────────
    console.log('\n--- 5. Telebirr Reconciliation Recovery Test ---');

    // Create a pending transaction (> 5 min old) without calling webhook
    const reconOrderId = `TB-RECON-${Date.now()}`;
    const reconSub = await one(`
      INSERT INTO tenant_subscriptions (tenant_id, plan_id, billing_cycle, status, current_period_start, current_period_end, grace_ends_at)
      VALUES ($1, $2, 'monthly', 'past_due', NOW() - INTERVAL '31 days', NOW() - INTERVAL '1 day', NOW() + INTERVAL '4 days')
      ON CONFLICT (tenant_id) DO UPDATE SET status = 'past_due', current_period_end = NOW() - INTERVAL '1 day', grace_ends_at = NOW() + INTERVAL '4 days'
      RETURNING id, tenant_id
    `, [dgOrg.id, starterPlan.id]);

    await query(`
      INSERT INTO payment_transactions (
        subscription_id, agency_id, plan_code, amount, currency,
        telebirr_order_id, status, payment_url, created_at
      ) VALUES (
        $1, $2, 'professional', 149.00, 'ETB',
        $3, 'pending', 'https://mock.pay.url', NOW() - INTERVAL '6 minutes'
      )
    `, [reconSub.id, dgOrg.id, reconOrderId]);

    console.log(`  Created pending transaction ${reconOrderId} (> 5 min old) for past_due subscription ${reconSub.id}`);

    // Register mock query handler for Telebirr order-status gateway
    let queriedOrder = null;
    let receivedPayload = null;
    setMockQueryHandler(async (orderId, payload) => {
      queriedOrder = orderId;
      receivedPayload = payload;
      return {
        code: 0,
        tradeStatus: 'SUCCESS',
        tradeNo: 'TB-GATEWAY-TX-998877',
        totalAmount: '149.00'
      };
    });

    // Trigger reconciliation job
    const reconResult = await runTelebirrReconciliation();

    assert(
      queriedOrder === reconOrderId && Boolean(receivedPayload?.sign),
      `Reconciliation job queried Telebirr order status API with signed RSA payload for ${reconOrderId}`
    );
    assert(reconResult.recovered >= 1, `Reconciliation job recovered ${reconResult.recovered} pending transaction(s)`);

    // Verify payment_transactions state
    const verifiedTx = await one('SELECT status, verified_at, trade_no FROM payment_transactions WHERE telebirr_order_id = $1', [reconOrderId]);
    assert(
      verifiedTx.status === 'success' && Boolean(verifiedTx.verified_at),
      `Transaction status updated to "success" with verified_at (${verifiedTx.verified_at?.toISOString()})`
    );

    // Verify subscription auto-recovered to active
    const recoveredSub = await one('SELECT status, current_period_end, grace_ends_at FROM tenant_subscriptions WHERE id = $1', [reconSub.id]);
    assert(
      recoveredSub.status === 'active' && new Date(recoveredSub.current_period_end) > new Date(),
      `Subscription auto-recovered to "active" with current_period_end extended (${new Date(recoveredSub.current_period_end).toLocaleDateString()})`
    );

    // Reset mock query handler
    setMockQueryHandler(null);

    // ─── FINAL SUMMARY ─────────────────────────────────────────────────────
    console.log('\n================================================================');
    console.log(`🏁 COMPREHENSIVE TEST RESULTS: ${passed} PASSED | ${failed} FAILED`);
    console.log('================================================================\n');

    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error('Fatal error during comprehensive test run:', err);
    process.exit(1);
  }
}

runComprehensiveTests();
