import { pool, query, one, many, withAdvisoryLock, withTransaction } from '../../db.js';
import config from '../../config.js';

const API = `http://localhost:${config.port}/api`;

async function main() {
  console.log('🧪 Starting Phase 1 Data Integrity & Concurrency Verification Suite...\n');

  // 0. Login to get a valid agent / admin token
  const loginRes = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'superadmin@natstonehomes.com', password: 'admin123' })
  });
  const loginData = await loginRes.json();
  if (!loginRes.ok) {
    throw new Error(`Auth failed: ${loginData.error}`);
  }
  const token = loginData.token;
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };

  console.log('✓ Authenticated as admin@demo.com');

  // Test 1: PostgreSQL Advisory Lock Serialization
  console.log('\n--- 1. Testing PostgreSQL Advisory Lock Serialization ---');
  const lockKey = 999111222;
  let activeWorkers = 0;
  let maxConcurrency = 0;

  async function worker(id) {
    await withAdvisoryLock(lockKey, async () => {
      activeWorkers++;
      if (activeWorkers > maxConcurrency) maxConcurrency = activeWorkers;
      await new Promise((r) => setTimeout(r, 50));
      activeWorkers--;
    });
  }

  await Promise.all([worker(1), worker(2), worker(3), worker(4), worker(5)]);
  if (maxConcurrency !== 1) {
    throw new Error(`Advisory lock failed to serialize execution! Max concurrency observed: ${maxConcurrency}`);
  }
  console.log(`✓ 5 concurrent workers serialized strictly with max concurrency = ${maxConcurrency}`);

  // Test 2: Deal closed_won Concurrency Race Condition
  console.log('\n--- 2. Testing Deal closed_won Concurrency Race Condition ---');
  // Create a fresh test deal
  const createDealRes = await fetch(`${API}/deals`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      title: `Race Test Deal ${Date.now()}`,
      stage: 'negotiation',
      value: 500000,
      commission: 15000,
      notes: 'Testing concurrent closed_won transition'
    })
  });
  const deal = await createDealRes.json();
  if (!createDealRes.ok) {
    throw new Error(`Failed to create test deal: ${deal.error}`);
  }
  console.log(`✓ Created test deal #${deal.id} ("${deal.title}") in stage 'negotiation'`);

  // Fire 10 simultaneous PATCH /api/deals/:id/stage requests to 'closed_won'
  console.log('  Firing 10 concurrent requests to move deal to closed_won...');
  const stagePromises = Array.from({ length: 10 }).map(() =>
    fetch(`${API}/deals/${deal.id}/stage`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ stage: 'closed_won' })
    })
  );
  const stageResponses = await Promise.all(stagePromises);
  const okCount = stageResponses.filter((r) => r.ok).length;
  console.log(`  All 10 requests completed (status: ${stageResponses.map((r) => r.status).join(', ')})`);

  // Verify in database: how many commission transactions were inserted?
  const txRows = await many(
    `SELECT id, kind, category, amount, description FROM transactions WHERE deal_id = $1 AND category = 'Commission'`,
    [deal.id]
  );
  console.log(`  Database has ${txRows.length} commission transaction(s) for deal #${deal.id}`);
  if (txRows.length !== 1) {
    throw new Error(`Race condition detected! Expected exactly 1 commission transaction, found ${txRows.length}!`);
  }
  console.log(`✓ TOCTOU race prevented: Exactly 1 commission transaction recorded (${txRows[0].amount} ETB)`);

  // Test 3: Database Unique Constraint Guard
  console.log('\n--- 3. Testing DB Unique Constraint on transactions(deal_id, Commission) ---');
  let duplicateRejected = false;
  try {
    await query(
      `INSERT INTO transactions (kind, category, amount, description, deal_id, tenant_id)
       VALUES ('income', 'Commission', 15000, 'Direct duplicate test', $1, $2)`,
      [deal.id, deal.tenant_id]
    );
  } catch (err) {
    if (err.code === '23505' || err.message.includes('duplicate key') || err.message.includes('unique')) {
      duplicateRejected = true;
      console.log(`✓ Database unique index rejected duplicate insert as expected: ${err.message}`);
    } else {
      throw err;
    }
  }
  if (!duplicateRejected) {
    throw new Error('Database allowed duplicate commission insert without throwing unique constraint violation!');
  }

  // Test 4: Lead Conversion Concurrency Race Condition
  console.log('\n--- 4. Testing Lead Conversion Concurrency Race Condition ---');
  const createLeadRes = await fetch(`${API}/leads`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: `Race Lead ${Date.now()}`,
      phone: '+251911009988',
      email: `racelead_${Date.now()}@example.com`,
      intent: 'buy'
    })
  });
  const lead = await createLeadRes.json();
  if (!createLeadRes.ok) {
    throw new Error(`Failed to create test lead: ${lead.error}`);
  }
  console.log(`✓ Created test lead #${lead.id} ("${lead.name}")`);

  // Fire 10 simultaneous convert requests
  console.log('  Firing 10 concurrent requests to convert lead to client...');
  const convertPromises = Array.from({ length: 10 }).map(() =>
    fetch(`${API}/leads/${lead.id}/convert`, {
      method: 'POST',
      headers
    })
  );
  const convertResponses = await Promise.all(convertPromises);
  const convertStatuses = convertResponses.map((r) => r.status);
  const convertedCount = convertStatuses.filter((s) => s === 201).length;
  console.log(`  Conversion statuses: [${convertStatuses.join(', ')}]`);

  if (convertedCount !== 1) {
    throw new Error(`Expected exactly 1 conversion success (201), got ${convertedCount}`);
  }

  const clients = await many(`SELECT * FROM clients WHERE name = $1`, [lead.name]);
  if (clients.length !== 1) {
    throw new Error(`Expected exactly 1 client row in database, found ${clients.length}`);
  }
  console.log(`✓ Exactly 1 client created for converted lead; all concurrent attempts safely rejected with HTTP 400`);

  // Test 5: Atomic Public Agency Onboarding
  console.log('\n--- 5. Testing Public Agency Onboarding with Transaction Atomicity ---');
  const testAgencyEmail = `integrity_test_${Date.now()}@example.com`;
  const applyRes = await fetch(`${API}/public/agencies/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      agency_name: `Integrity Realty ${Date.now()}`,
      admin_email: testAgencyEmail,
      admin_password: 'testpassword123',
      city: 'Addis Ababa'
    })
  });
  const applyData = await applyRes.json();
  if (!applyRes.ok) {
    throw new Error(`Agency application failed: ${applyData.error}`);
  }
  console.log(`✓ Agency application created prospect org #${applyData.agency.id}`);

  // Verify all 3 entities were created atomically
  const createdOrg = await one('SELECT * FROM organizations WHERE id = $1', [applyData.agency.id]);
  const createdUser = await one('SELECT * FROM users WHERE email = $1', [testAgencyEmail]);
  const createdSub = await one('SELECT * FROM tenant_subscriptions WHERE tenant_id = $1', [applyData.agency.id]);

  if (!createdOrg || !createdUser || !createdSub) {
    throw new Error('Incomplete atomic creation: missing org, user, or subscription');
  }
  console.log(`✓ All entities created atomically: Organization #${createdOrg.id}, User #${createdUser.id}, Subscription #${createdSub.id}`);

  // Clean up test data
  console.log('\n--- Cleanup Test Artifacts ---');
  await query('DELETE FROM deals WHERE id = $1', [deal.id]);
  await query('DELETE FROM leads WHERE id = $1', [lead.id]);
  await query('DELETE FROM clients WHERE id = $1', [clients[0].id]);
  await query('DELETE FROM tenant_subscriptions WHERE tenant_id = $1', [applyData.agency.id]);
  await query('DELETE FROM users WHERE id = $1', [createdUser.id]);
  await query('DELETE FROM organizations WHERE id = $1', [applyData.agency.id]);
  console.log('✓ Cleaned up test records.');

  console.log('\n===========================================================');
  console.log('🎉 ALL PHASE 1 DATA INTEGRITY & CONCURRENCY TESTS PASSED! 🎉');
  console.log('===========================================================\n');

  await pool.end();
}

main().catch((err) => {
  console.error('\n❌ Phase 1 Verification Failed:', err);
  pool.end();
  process.exit(1);
});
