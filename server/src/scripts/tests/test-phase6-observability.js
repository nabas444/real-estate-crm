import { pool, query, one } from '../../db.js';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import config from '../../config.js';

const API_BASE = `http://localhost:${config.port}`;

let testTenantId = null;
let superAdminToken = null;
let agentToken = null;
let agentUserId = null;
let agencyAdminToken = null;
let agencyAdminId = null;

async function setupTestData() {
  console.log('--- Setting up Phase 6 test fixtures ---');

  // 1. Create a test organization
  const org = await one(`
    INSERT INTO organizations (name, slug, email, status, max_users, max_properties, account_type)
    VALUES ('Phase 6 Telemetry Agency', 'phase-6-telemetry-${Date.now()}', 'p6-telemetry@test.com', 'active', 2, 2, 'agency')
    RETURNING id
  `);
  testTenantId = org.id;

  // 2. Create Super Admin user
  const saHash = await bcrypt.hash('password123', 10);
  const sa = await one(`
    INSERT INTO users (name, email, password_hash, role, active, token_version)
    VALUES ('P6 Super Admin', 'p6-superadmin-${Date.now()}@test.com', $1, 'super_admin', true, 1)
    RETURNING id, role
  `, [saHash]);
  superAdminToken = jwt.sign({ sub: sa.id, role: sa.role, tv: 1 }, config.jwtSecret, { expiresIn: '1h' });

  // 3. Create Agency Admin user
  const adminHash = await bcrypt.hash('password123', 10);
  const admin = await one(`
    INSERT INTO users (name, email, password_hash, role, active, tenant_id, token_version)
    VALUES ('P6 Agency Admin', 'p6-admin-${Date.now()}@test.com', $1, 'admin', true, $2, 1)
    RETURNING id, role, tenant_id
  `, [adminHash, testTenantId]);
  agencyAdminId = admin.id;
  agencyAdminToken = jwt.sign({ sub: admin.id, role: admin.role, tid: testTenantId, tv: 1 }, config.jwtSecret, { expiresIn: '1h' });

  // 4. Create Agency Agent user
  const agentHash = await bcrypt.hash('password123', 10);
  const agent = await one(`
    INSERT INTO users (name, email, password_hash, role, active, tenant_id, token_version)
    VALUES ('P6 Agency Agent', 'p6-agent-${Date.now()}@test.com', $1, 'agent', true, $2, 1)
    RETURNING id, role, tenant_id
  `, [agentHash, testTenantId]);
  agentUserId = agent.id;
  agentToken = jwt.sign({ sub: agent.id, role: agent.role, tid: testTenantId, tv: 1 }, config.jwtSecret, { expiresIn: '1h' });

  console.log(`Test fixtures created: Tenant ID=${testTenantId}, Admin ID=${agencyAdminId}, Agent ID=${agentUserId}`);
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

  // ── 1. PUBLIC HEALTH PROBE ────────────────────────────────────────────────
  await assertTest('Public GET /api/health returns 200 without authentication', async () => {
    const res = await fetch(`${API_BASE}/api/health`);
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    const data = await res.json();
    if (!data.ok || data.status !== 'healthy') throw new Error(`Unexpected status payload: ${JSON.stringify(data)}`);
    if (typeof data.uptime !== 'number') throw new Error('Expected numeric uptime');
    if (data.database?.status !== 'connected') throw new Error('Expected database.status: connected');
  });

  // ── 2. SUPER ADMIN DIAGNOSTIC PROBE ───────────────────────────────────────
  await assertTest('Diagnostic GET /api/health/diagnostics rejects unauthenticated caller with 401', async () => {
    const res = await fetch(`${API_BASE}/api/health/diagnostics`);
    if (res.status !== 401) throw new Error(`Expected 401, got ${res.status}`);
  });

  await assertTest('Diagnostic GET /api/health/diagnostics rejects non-super_admin with 403', async () => {
    const res = await fetch(`${API_BASE}/api/health/diagnostics`, {
      headers: { Authorization: `Bearer ${agentToken}` }
    });
    if (res.status !== 403) throw new Error(`Expected 403, got ${res.status}`);
  });

  await assertTest('Diagnostic GET /api/health/diagnostics returns deep telemetry for Super Admin', async () => {
    const res = await fetch(`${API_BASE}/api/health/diagnostics`, {
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    const data = await res.json();
    if (!data.database?.pool || typeof data.database.pool.total !== 'number') {
      throw new Error(`Missing pool metrics: ${JSON.stringify(data.database)}`);
    }
    if (!data.memory?.rssMb || !data.memory?.heapUsedMb) {
      throw new Error(`Missing memory metrics: ${JSON.stringify(data.memory)}`);
    }
    if (!data.storage?.provider) {
      throw new Error(`Missing storage telemetry: ${JSON.stringify(data.storage)}`);
    }
    if (data.realtime?.sseConnectedClients === undefined) {
      throw new Error(`Missing realtime SSE metrics: ${JSON.stringify(data.realtime)}`);
    }
  });

  // ── 3. REQUEST ID TRACING ────────────────────────────────────────────────
  await assertTest('Requests automatically receive an X-Request-Id header', async () => {
    const res = await fetch(`${API_BASE}/api/health`);
    const reqId = res.headers.get('x-request-id');
    if (!reqId || reqId.length < 10) throw new Error(`Missing or invalid X-Request-Id header: ${reqId}`);
  });

  await assertTest('Custom X-Request-Id header from client is preserved', async () => {
    const customTraceId = 'trace-client-probe-998877';
    const res = await fetch(`${API_BASE}/api/health`, {
      headers: { 'X-Request-Id': customTraceId }
    });
    const reqId = res.headers.get('x-request-id');
    if (reqId !== customTraceId) throw new Error(`Expected '${customTraceId}', got '${reqId}'`);
  });

  // ── 4. LOGIN TELEMETRY & LAST_LOGIN_AT ───────────────────────────────────
  await assertTest('Successful login updates last_login_at timestamp', async () => {
    const email = `telemetry-login-${Date.now()}@test.com`;
    const pwdHash = await bcrypt.hash('mypassword123', 10);
    const user = await one(`
      INSERT INTO users (name, email, password_hash, role, active, tenant_id)
      VALUES ('Telemetry Login User', $1, $2, 'agent', true, $3)
      RETURNING id, last_login_at
    `, [email, pwdHash, testTenantId]);

    if (user.last_login_at !== null) throw new Error('Expected last_login_at to initially be null');

    const res = await fetch(`${API_BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'mypassword123' })
    });

    if (res.status !== 200) throw new Error(`Login failed with status ${res.status}`);
    const body = await res.json();
    if (!body.user?.last_login_at) throw new Error('Expected user.last_login_at in login response');

    const checkDb = await one('SELECT last_login_at FROM users WHERE id = $1', [user.id]);
    if (!checkDb.last_login_at) throw new Error('Database last_login_at column was not updated');

    // Clean up temporary user so it doesn't occupy a seat in quota calculations
    await query('DELETE FROM users WHERE id = $1', [user.id]);
  });

  // ── 5. ACTOR MANAGEMENT & USER STATUS TOGGLE WITH SESSION REVOCATION ─────
  await assertTest('Agency admin can suspend agent account and revoke active JWT session', async () => {
    // 1. Verify agent token works before suspension
    const preRes = await fetch(`${API_BASE}/api/auth/me`, {
      headers: { Authorization: `Bearer ${agentToken}` }
    });
    if (preRes.status !== 200) throw new Error(`Expected 200 before suspension, got ${preRes.status}`);

    // 2. Suspend agent via PATCH /api/users/:id/status
    const patchRes = await fetch(`${API_BASE}/api/users/${agentUserId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${agencyAdminToken}`
      },
      body: JSON.stringify({ active: false })
    });
    if (patchRes.status !== 200) {
      const err = await patchRes.text();
      throw new Error(`PATCH /api/users/:id/status failed: ${err}`);
    }
    const patchData = await patchRes.json();
    if (patchData.user?.active !== false) throw new Error('Expected user.active to be false');

    // 3. Immediately verify the agent token is rejected
    const postRes = await fetch(`${API_BASE}/api/auth/me`, {
      headers: { Authorization: `Bearer ${agentToken}` }
    });
    if (postRes.status !== 401) {
      throw new Error(`Expected 401 after suspension, got ${postRes.status}`);
    }

    // 4. Reactivate agent via PATCH /api/users/:id/status
    const reactivateRes = await fetch(`${API_BASE}/api/users/${agentUserId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${agencyAdminToken}`
      },
      body: JSON.stringify({ active: true })
    });
    if (reactivateRes.status !== 200) throw new Error('Failed to reactivate agent');
  });

  await assertTest('User cannot deactivate their own account', async () => {
    const selfRes = await fetch(`${API_BASE}/api/users/${agencyAdminId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${agencyAdminToken}`
      },
      body: JSON.stringify({ active: false })
    });
    if (selfRes.status !== 400) throw new Error(`Expected 400, got ${selfRes.status}`);
  });

  // ── 6. PLAN SEAT QUOTA ENFORCEMENT ────────────────────────────────────────
  await assertTest('Enforces max_users seat limit on user creation', async () => {
    // Current active users in testTenantId: agencyAdminId (1) + agentUserId (1) = 2 (which is max_users: 2)
    const res = await fetch(`${API_BASE}/api/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${agencyAdminToken}`
      },
      body: JSON.stringify({
        name: 'Over Quota User',
        email: `overquota-${Date.now()}@test.com`,
        password: 'Password123!',
        role: 'agent'
      })
    });

    if (res.status !== 403) {
      throw new Error(`Expected 403 when exceeding seat quota, got ${res.status}`);
    }
    const body = await res.json();
    if (body.code !== 'PLAN_LIMIT_EXCEEDED') {
      throw new Error(`Expected code PLAN_LIMIT_EXCEEDED, got ${JSON.stringify(body)}`);
    }
  });

  // ── 7. PLAN PROPERTY QUOTA ENFORCEMENT ────────────────────────────────────
  await assertTest('Enforces max_properties listing limit on property creation', async () => {
    // Create 2 properties for this tenant to reach max_properties: 2
    for (let i = 1; i <= 2; i++) {
      await query(`
        INSERT INTO properties (title, type, listing_type, price, currency, location, tenant_id)
        VALUES ($1, 'apartment', 'sale', 100000, 'ETB', 'Addis Ababa', $2)
      `, [`Test Property ${i}`, testTenantId]);
    }

    // Attempt to create a 3rd property
    const res = await fetch(`${API_BASE}/api/properties`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${agencyAdminToken}`
      },
      body: JSON.stringify({
        title: 'Exceeding Quota Property',
        type: 'house',
        listing_type: 'sale',
        price: 250000,
        currency: 'ETB',
        location: 'Bole, Addis Ababa'
      })
    });

    if (res.status !== 403) {
      throw new Error(`Expected 403 when exceeding property quota, got ${res.status}`);
    }
    const body = await res.json();
    if (body.code !== 'PLAN_LIMIT_EXCEEDED') {
      throw new Error(`Expected code PLAN_LIMIT_EXCEEDED, got ${JSON.stringify(body)}`);
    }
  });

  // ── 8. PLATFORM ACTOR METRICS TELEMETRY ───────────────────────────────────
  await assertTest('Super Admin can retrieve platform actor metrics telemetry', async () => {
    const res = await fetch(`${API_BASE}/api/platform/actor-metrics`, {
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data.roles)) throw new Error('Expected array of role breakdowns');
    if (!Array.isArray(data.seatUtilization)) throw new Error('Expected array of seat utilization');
    if (!Array.isArray(data.lifecycleBreakdown)) throw new Error('Expected array of lifecycle breakdown');
  });

  console.log(`\n========================================`);
  console.log(`Phase 6 Tests Completed: ${passed}/${total} passed.`);
  console.log(`========================================\n`);

  if (passed !== total) {
    process.exit(1);
  }
}

runTests()
  .then(() => pool.end())
  .catch((err) => {
    console.error('Fatal error during test run:', err);
    pool.end().finally(() => process.exit(1));
  });
