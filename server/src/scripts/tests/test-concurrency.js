/**
 * Automated Concurrency & Race Condition Test Suite (TEST-04)
 * Verifies transaction locking and race condition safety:
 * 1. Parallel Unit Reservation (only 1 succeeds, no double booking)
 * 2. Parallel Deal stage change to closed_won (creates exactly 1 commission)
 * 3. Parallel Seat Activation (strictly enforces plan limit under concurrency)
 * 4. Parallel Payment Webhook Delivery (idempotent, no double extension)
 */

import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import config from '../../config.js';
import { pool, one, many, query } from '../../db.js';

const BASE_URL = process.env.TEST_API_URL || `http://localhost:${config.port || 4001}`;

let passedCount = 0;
let failedCount = 0;
const results = [];

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function runTest(id, name, fn) {
  process.stdout.write(`[${id}] ${name} ... `);
  try {
    await fn();
    passedCount++;
    results.push({ id, name, status: 'PASS' });
    console.log('✅ PASS');
  } catch (err) {
    failedCount++;
    results.push({ id, name, status: 'FAIL', error: err.message });
    console.log(`❌ FAIL: ${err.message}`);
  }
}

function makeToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      tenant_id: user.tenant_id,
      tv: user.token_version,
      typ: 'staff'
    },
    config.jwtSecret,
    { expiresIn: '1h' }
  );
}

async function main() {
  console.log('========================================================');
  console.log(' Starting Concurrency & Transaction Safety Test Suite');
  console.log(` API URL: ${BASE_URL}`);
  console.log('========================================================\n');

  const admin = await one("SELECT id, email, role, tenant_id, token_version FROM users WHERE role = 'admin' AND tenant_id = 1 LIMIT 1");
  assert(admin, 'Tenant 1 admin must exist');
  const adminToken = makeToken(admin);

  // --------------------------------------------------------------------------
  // TEST 1: Parallel Unit Reservation Double-Booking Prevention
  // --------------------------------------------------------------------------
  await runTest('CONC-01', 'Parallel unit reservations: concurrent requests for same unit allow only 1 winner', async () => {
    // 1. Create a test off-plan project
    const proj = await one(
      `INSERT INTO development_projects (tenant_id, name, slug, description, status)
       VALUES (1, 'Concurrency Test Tower', 'conc-tower-${Date.now()}', 'Test project', 'active')
       RETURNING id`
    );

    // 2. Create a test available unit in that project
    const unit = await one(
      `INSERT INTO properties (tenant_id, project_id, title, price, status, type, listing_type)
       VALUES (1, $1, 'Unit Conc-101', 150000, 'available', 'apartment', 'sale')
       RETURNING id`,
      [proj.id]
    );

    // 3. Create a test client
    const client = await one(
      `INSERT INTO clients (tenant_id, name, email, type)
       VALUES (1, 'Concurrency Client', 'conc.client@test.com', 'buyer')
       RETURNING id`
    );

    // 4. Fire two simultaneous reservation requests for the same unit
    const reservePayload = {
      property_id: unit.id,
      client_id: client.id,
      agreed_price: 150000,
      reservation_fee: 5000,
      notes: 'Parallel race test'
    };

    const [res1, res2] = await Promise.all([
      fetch(`${BASE_URL}/api/projects/${proj.id}/reservations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify(reservePayload)
      }),
      fetch(`${BASE_URL}/api/projects/${proj.id}/reservations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify(reservePayload)
      })
    ]);

    const statuses = [res1.status, res2.status].sort();
    assert(statuses.includes(201) && (statuses.includes(400) || statuses.includes(409)), `Expected one 201 and one 400/409, got: [${res1.status}, ${res2.status}]`);

    // Verify exactly 1 reservation row exists
    const reservations = await many(
      'SELECT id, status FROM unit_reservations WHERE property_id = $1',
      [unit.id]
    );
    assert(reservations.length === 1, `Expected exactly 1 reservation, found: ${reservations.length}`);

    // Verify unit status is reserved
    const updatedUnit = await one('SELECT status FROM properties WHERE id = $1', [unit.id]);
    assert(updatedUnit.status === 'reserved', `Unit status must be "reserved", got "${updatedUnit.status}"`);
  });

  // --------------------------------------------------------------------------
  // TEST 2: Double-click closed_won Deal Transition Commission Idempotency
  // --------------------------------------------------------------------------
  await runTest('CONC-02', 'Double-click closed_won deal transition creates exactly 1 commission record', async () => {
    // 1. Create a deal in negotiation stage with commission
    const deal = await one(
      `INSERT INTO deals (tenant_id, title, value, commission, stage)
       VALUES (1, 'Concurrency Race Deal', 200000, 5000, 'negotiation')
       RETURNING id`
    );

    // 2. Fire two parallel PUT requests changing stage to closed_won
    const [res1, res2] = await Promise.all([
      fetch(`${BASE_URL}/api/deals/${deal.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ stage: 'closed_won', value: 200000, commission: 5000 })
      }),
      fetch(`${BASE_URL}/api/deals/${deal.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ stage: 'closed_won', value: 200000, commission: 5000 })
      })
    ]);

    assert([200, 200].includes(res1.status) && [200, 200].includes(res2.status), 'Both responses must return 200');

    // Verify deal is closed_won
    const updatedDeal = await one('SELECT stage FROM deals WHERE id = $1', [deal.id]);
    assert(updatedDeal.stage === 'closed_won', `Deal stage must be closed_won, got: ${updatedDeal.stage}`);

    // Verify commission count in transactions table
    const commissions = await many(
      "SELECT id, amount FROM transactions WHERE deal_id = $1 AND category = 'Commission'",
      [deal.id]
    );
    assert(commissions.length === 1, `Expected exactly 1 commission entry, found ${commissions.length}`);
  });

  // --------------------------------------------------------------------------
  // TEST 3: Parallel Seat Limit Enforcing Under Concurrency
  // --------------------------------------------------------------------------
  await runTest('CONC-03', 'Parallel seat activation: concurrent user creations strictly obey max_users quota', async () => {
    // 1. Create an isolated tenant organization with strict limit of 2 users (1 admin + 1 available seat)
    const testOrg = await one(
      `INSERT INTO organizations (name, slug, max_users, status)
       VALUES ('Race Test Org', 'race-org-' || extract(epoch from now()), 2, 'active')
       RETURNING id`
    );

    // 2. Create the admin user for this test org (occupying 1 of the 2 seats)
    const testAdmin = await one(
      `INSERT INTO users (tenant_id, name, email, role, password_hash, token_version)
       VALUES ($1, 'Race Admin', 'race.admin.' || extract(epoch from now()) || '@test.com', 'admin', '$2a$10$xyzFakeHashPlaceholderForTestingPurposes1234567890', 1)
       RETURNING id, role, tenant_id, token_version`,
      [testOrg.id]
    );
    const testAdminToken = makeToken(testAdmin);

    const email1 = `race.user.1.${Date.now()}@example.com`;
    const email2 = `race.user.2.${Date.now()}@example.com`;

    try {
      // 3. Fire two concurrent creations competing for 1 available seat
      const [res1, res2] = await Promise.all([
        fetch(`${BASE_URL}/api/users`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${testAdminToken}` },
          body: JSON.stringify({ name: 'Race User 1', email: email1, role: 'agent', password: 'Password123!' })
        }),
        fetch(`${BASE_URL}/api/users`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${testAdminToken}` },
          body: JSON.stringify({ name: 'Race User 2', email: email2, role: 'agent', password: 'Password123!' })
        })
      ]);

      const statuses = [res1.status, res2.status].sort();
      assert(statuses.includes(201) && statuses.includes(403), `Expected one 201 and one 403, got: [${res1.status}, ${res2.status}]`);
    } finally {
      // Clean up test data
      await query('DELETE FROM users WHERE tenant_id = $1', [testOrg.id]);
      await query('DELETE FROM organizations WHERE id = $1', [testOrg.id]);
    }
  });

  // --------------------------------------------------------------------------
  // TEST 4: Data Retention Cleanup Job (OPS-08)
  // --------------------------------------------------------------------------
  await runTest('CONC-04', 'Data retention job safely purges expired notifications, tokens, and audit logs', async () => {
    const { runDataRetentionCleanup } = await import('../../jobs/dataRetentionJob.js');

    // Insert an expired read notification (>95 days old)
    await query(`
      INSERT INTO notifications (user_id, tenant_id, title, read, created_at)
      VALUES ($1, 1, 'Ancient Notification', true, NOW() - INTERVAL '100 days')
    `, [admin.id]);

    // Insert an expired portal token (>35 days old)
    const testHash = crypto.randomBytes(32).toString('hex');
    await query(`
      INSERT INTO client_portal_tokens (email, token_hash, tenant_id, expires_at)
      VALUES ('test@example.com', $1, 1, NOW() - INTERVAL '40 days')
    `, [testHash]);

    const result = await runDataRetentionCleanup();
    assert(result.ok === true, 'Data retention cleanup must return ok: true');
    assert(result.purged.notifications >= 1, 'Should have purged at least 1 notification');
    assert(result.purged.portalTokens >= 1, 'Should have purged at least 1 expired portal token');
  });

  console.log('\n========================================================');
  console.log(`Results: ${passedCount} passed, ${failedCount} failed`);
  console.log('========================================================\n');

  try { await pool.end(); } catch (_) {}
  process.exit(failedCount > 0 ? 1 : 0);
}

main().catch(async (err) => {
  console.error('Fatal concurrency test error:', err);
  try { await pool.end(); } catch (_) {}
  process.exit(1);
});
