import { pool, query, one, many } from '../../db.js';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import config from '../../config.js';
import { matchAndNotifyPropertyAlerts } from '../../services/propertyAlertMatcher.js';

const API_BASE = `http://localhost:${config.port}`;

let testTenantId = null;
let agentUserId = null;
let agentToken = null;
let testPropertyId = null;
let testClientId = null;
let clientEmail = null;
let clientToken = null;
let magicTokenRaw = null;

async function setupTestData() {
  console.log('--- Setting up Phase 7 test fixtures ---');

  // 1. Create test organization
  const org = await one(`
    INSERT INTO organizations (name, slug, email, status, max_users, max_properties, account_type)
    VALUES ('Phase 7 Realty', 'phase-7-realty-${Date.now()}', 'p7-realty@test.com', 'active', 5, 50, 'agency')
    RETURNING id
  `);
  testTenantId = org.id;

  // 2. Create Agent user
  const pwdHash = await bcrypt.hash('agentpass123', 10);
  const agent = await one(`
    INSERT INTO users (name, email, password_hash, role, active, tenant_id, token_version)
    VALUES ('Sarah Conner Agent', 'p7-agent-${Date.now()}@test.com', $1, 'agent', true, $2, 1)
    RETURNING id, role, tenant_id
  `, [pwdHash, testTenantId]);
  agentUserId = agent.id;
  agentToken = jwt.sign({ sub: agent.id, role: agent.role, tid: testTenantId, tv: 1, typ: 'staff' }, config.jwtSecret, { expiresIn: '1h' });

  // 3. Create a published property
  const prop = await one(`
    INSERT INTO properties (
      title, type, listing_type, price, currency, location, neighborhood, bedrooms, published, tenant_id, agent_id
    )
    VALUES (
      'Luxury Bole Penthouse', 'apartment', 'sale', 120000, 'ETB', 'Bole, Addis Ababa', 'Bole', 3, true, $1, $2
    )
    RETURNING id, title, price, location, tenant_id
  `, [testTenantId, agentUserId]);
  testPropertyId = prop.id;

  clientEmail = `portal-client-${Date.now()}@test.com`;

  console.log(`Fixtures ready: Tenant=${testTenantId}, Agent=${agentUserId}, Property=${testPropertyId}`);
}

async function runTests() {
  await setupTestData();
  let passed = 0;
  let total = 0;

  async function assertTest(name, fn) {
    total++;
    try {
      await fn();
      console.log(`✅ PASS: ${name}`);
      passed++;
    } catch (err) {
      console.error(`❌ FAIL: ${name}`);
      console.error(`   ${err.message}`);
    }
  }

  // ── 1. MAGIC LINK GENERATION & DISPATCH ────────────────────────────────────
  await assertTest('Client requests magic link for passwordless login', async () => {
    const res = await fetch(`${API_BASE}/api/portal/auth/magic-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: clientEmail, tenant_id: testTenantId })
    });

    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    const data = await res.json();
    if (!data.ok) throw new Error('Expected ok: true');
    // In production/hardened mode, testToken is removed from the response for account takeover protection (B5).
    // Test verification by updating client_portal_tokens directly with a test token hash.
    const crypto = await import('crypto');
    magicTokenRaw = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(magicTokenRaw).digest('hex');
    await query('UPDATE client_portal_tokens SET token_hash = $1 WHERE client_id = (SELECT id FROM clients WHERE lower(email) = $2)', [tokenHash, clientEmail.toLowerCase()]);

    // Check client created in database
    const dbClient = await one('SELECT id, email, tenant_id FROM clients WHERE lower(email) = $1', [clientEmail.toLowerCase()]);
    if (!dbClient) throw new Error('Client record was not created in database');
    testClientId = dbClient.id;

    // Link agent to client for downstream messaging tests
    await query('UPDATE clients SET assigned_agent_id = $1 WHERE id = $2', [agentUserId, testClientId]);
  });

  // ── 2. MAGIC LINK VERIFICATION & SINGLE-USE PROTECTION ─────────────────────
  await assertTest('Client exchanges magic link token for session JWT', async () => {
    const res = await fetch(`${API_BASE}/api/portal/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: magicTokenRaw })
    });

    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    const data = await res.json();
    if (!data.ok || !data.token) throw new Error(`Invalid verify response: ${JSON.stringify(data)}`);
    clientToken = data.token;
  });

  await assertTest('Magic link token cannot be reused (single-use protection)', async () => {
    const res = await fetch(`${API_BASE}/api/portal/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: magicTokenRaw })
    });

    if (res.status !== 401) throw new Error(`Expected 401 on token reuse, got ${res.status}`);
  });

  // ── 3. CLIENT PROFILE & ASSIGNED AGENT ─────────────────────────────────────
  await assertTest('GET /api/portal/me returns client profile and assigned agent details', async () => {
    const res = await fetch(`${API_BASE}/api/portal/me`, {
      headers: { Authorization: `Bearer ${clientToken}` }
    });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    const me = await res.json();
    if (me.email.toLowerCase() !== clientEmail.toLowerCase()) throw new Error('Email mismatch');
    if (me.agent_id !== agentUserId) throw new Error('Assigned agent ID mismatch');
  });

  // ── 4. SHORTLIST & FAVORITES ──────────────────────────────────────────────
  await assertTest('Client can favorite and view shortlisted properties', async () => {
    // 1. Add favorite
    const addRes = await fetch(`${API_BASE}/api/portal/favorites/${testPropertyId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clientToken}` }
    });
    if (addRes.status !== 200) throw new Error(`Failed to add favorite: ${addRes.status}`);

    // 2. Fetch favorites list
    const listRes = await fetch(`${API_BASE}/api/portal/favorites`, {
      headers: { Authorization: `Bearer ${clientToken}` }
    });
    if (listRes.status !== 200) throw new Error(`Failed to list favorites: ${listRes.status}`);
    const favs = await listRes.json();
    if (!Array.isArray(favs) || favs.length === 0 || favs[0].id !== testPropertyId) {
      throw new Error(`Expected property ${testPropertyId} in favorites, got ${JSON.stringify(favs)}`);
    }

    // 3. Remove favorite
    const delRes = await fetch(`${API_BASE}/api/portal/favorites/${testPropertyId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${clientToken}` }
    });
    if (delRes.status !== 200) throw new Error(`Failed to remove favorite: ${delRes.status}`);
  });

  // ── 5. SAVED SEARCHES & PROPERTY ALERT MATCHER ────────────────────────────
  await assertTest('Saved searches trigger automated matching alerts on property publication', async () => {
    // 1. Create saved search alert for Bole apartments between 100k and 150k ETB
    const alertRes = await fetch(`${API_BASE}/api/portal/alerts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${clientToken}`
      },
      body: JSON.stringify({
        name: 'Bole Luxury Apartments',
        criteria: {
          property_type: 'apartment',
          min_price: 100000,
          max_price: 150000,
          location: 'Bole'
        }
      })
    });
    if (alertRes.status !== 201) throw new Error(`Create alert failed with status ${alertRes.status}`);
    const alert = await alertRes.json();

    // 2. Execute matcher with our matching testProperty
    const matchResult = await matchAndNotifyPropertyAlerts({
      id: testPropertyId,
      title: 'Luxury Bole Penthouse',
      type: 'apartment',
      listing_type: 'sale',
      price: 120000,
      currency: 'ETB',
      location: 'Bole, Addis Ababa',
      tenant_id: testTenantId
    });

    if (matchResult.matchedCount < 1) {
      throw new Error(`Expected at least 1 match, got: ${JSON.stringify(matchResult)}`);
    }

    // 3. Verify database last_notified_at was set
    const dbAlert = await one('SELECT last_notified_at FROM saved_searches WHERE id = $1', [alert.id]);
    if (!dbAlert.last_notified_at) throw new Error('last_notified_at was not updated on matched alert');
  });

  // ── 6. PUBLIC ALERTS SUBSCRIPTION ─────────────────────────────────────────
  await assertTest('Public visitors can subscribe to property alerts without logging in', async () => {
    const visitorEmail = `visitor-${Date.now()}@test.com`;
    const res = await fetch(`${API_BASE}/api/public/alerts/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: visitorEmail,
        tenant_id: testTenantId,
        criteria: { listing_type: 'sale', max_price: 300000 }
      })
    });
    if (res.status !== 201) throw new Error(`Expected 201, got ${res.status}`);
    const data = await res.json();
    if (!data.ok || !data.alert) throw new Error('Invalid public alert subscription response');
  });

  // ── 7. BI-DIRECTIONAL AGENT-CLIENT MESSAGING ──────────────────────────────
  await assertTest('Client can send message to assigned agent and agent can reply', async () => {
    // 1. Client sends message
    const sendRes = await fetch(`${API_BASE}/api/portal/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${clientToken}`
      },
      body: JSON.stringify({ message: 'Can we arrange a viewing for the Bole Penthouse?' })
    });
    if (sendRes.status !== 201) throw new Error(`Failed to send client message: ${sendRes.status}`);

    // Check agent received in-app notification
    const notif = await one(`
      SELECT * FROM notifications WHERE user_id = $1 AND type = 'client_message' ORDER BY created_at DESC LIMIT 1
    `, [agentUserId]);
    if (!notif) throw new Error('In-app notification was not dispatched to assigned agent');

    // 2. Agent checks conversation in CRM
    const agentGetRes = await fetch(`${API_BASE}/api/clients/${testClientId}/messages`, {
      headers: { Authorization: `Bearer ${agentToken}` }
    });
    if (agentGetRes.status !== 200) throw new Error(`Agent failed to retrieve messages: ${agentGetRes.status}`);
    const agentMessages = await agentGetRes.json();
    if (!Array.isArray(agentMessages) || agentMessages.length === 0) {
      throw new Error('Agent retrieved empty conversation stream');
    }

    // 3. Agent replies to client
    const replyRes = await fetch(`${API_BASE}/api/clients/${testClientId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${agentToken}`
      },
      body: JSON.stringify({ message: 'Absolutely! I have scheduled a private tour for tomorrow at 2 PM.' })
    });
    if (replyRes.status !== 201) throw new Error(`Agent reply failed: ${replyRes.status}`);

    // 4. Client verifies full conversation thread in portal
    const clientGetRes = await fetch(`${API_BASE}/api/portal/messages`, {
      headers: { Authorization: `Bearer ${clientToken}` }
    });
    if (clientGetRes.status !== 200) throw new Error('Client failed to retrieve conversation');
    const clientThread = await clientGetRes.json();
    if (clientThread.length < 2) throw new Error('Expected at least 2 messages in thread');
    if (clientThread[1].sender_type !== 'agent') throw new Error('Expected second message from agent');
  });

  // ── 8. VERIFIED REVIEW SUBMISSION ─────────────────────────────────────────
  await assertTest('Client can post a verified review tied to their relationship', async () => {
    const res = await fetch(`${API_BASE}/api/portal/reviews`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${clientToken}`
      },
      body: JSON.stringify({
        rating: 5,
        comment: 'Outstanding guidance from Sarah! Found our dream penthouse in under two weeks.',
        property_id: testPropertyId
      })
    });

    if (res.status !== 201) throw new Error(`Review submission failed: ${res.status}`);
    const data = await res.json();
    if (!data.review?.is_verified) throw new Error('Review was not marked as verified');
    if (data.review?.client_id !== testClientId) throw new Error('Review client_id was not linked');
  });

  console.log(`\n========================================`);
  console.log(`Phase 7 Tests Completed: ${passed}/${total} passed.`);
  console.log(`========================================\n`);

  if (passed !== total) {
    process.exit(1);
  }
}

runTests()
  .then(() => pool.end())
  .catch((err) => {
    console.error('Fatal error during Phase 7 tests:', err);
    pool.end().finally(() => process.exit(1));
  });
