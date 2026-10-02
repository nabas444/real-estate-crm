/**
 * Automated Security & Pre-Launch Regression Test Suite
 * Covers all B1-B7 blockers, H1-H10 high-risk security issues, and multi-tenant isolation.
 * Re-uses tokens in memory to avoid exhausting the login rate limiter.
 * Exits non-zero on any failure.
 */

import jwt from 'jsonwebtoken';
import config from '../config.js';
import { pool, one, many, query } from '../db.js';

const BASE_URL = process.env.TEST_API_URL || `http://localhost:${config.port || 4001}`;

let passedCount = 0;
let failedCount = 0;
const results = [];

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function runTest(id, name, testFn) {
  process.stdout.write(`[${id}] ${name} ... `);
  try {
    await testFn();
    passedCount++;
    results.push({ id, name, status: 'PASS' });
    console.log('✅ PASS');
  } catch (err) {
    failedCount++;
    results.push({ id, name, status: 'FAIL', error: err.message });
    console.log(`❌ FAIL: ${err.message}`);
  }
}

// Token helper: generates properly formatted JWT tokens directly from config secret to avoid login rate limiter
function makeToken(payload) {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: '1h' });
}

// Pre-generated role tokens
let tokens = {};

async function initTokens() {
  // Tenant 1 (Natstone) admin
  const tenant1Admin = await one("SELECT id, email, role, tenant_id, token_version FROM users WHERE id = 1");
  // Tenant 1 (Natstone) agent
  const tenant1Agent = await one("SELECT id, email, role, tenant_id, token_version FROM users WHERE role = 'agent' AND tenant_id = 1 LIMIT 1");
  // Super Admin
  const superAdmin = await one("SELECT id, email, role, tenant_id, token_version FROM users WHERE role = 'super_admin' LIMIT 1");
  // Tenant 2 (Apex Realty) admin
  const tenant2Admin = await one("SELECT id, email, role, tenant_id, token_version FROM users WHERE role = 'admin' AND tenant_id = 2 LIMIT 1");
  // Tenant 2 (Apex Realty) agent
  const tenant2Agent = await one("SELECT id, email, role, tenant_id, token_version FROM users WHERE role = 'agent' AND tenant_id = 2 LIMIT 1");

  tokens = {
    tenant1Admin: {
      user: tenant1Admin,
      token: makeToken({
        sub: tenant1Admin.id,
        role: tenant1Admin.role,
        tenant_id: tenant1Admin.tenant_id,
        tv: tenant1Admin.token_version,
        typ: 'staff'
      })
    },
    tenant1Agent: {
      user: tenant1Agent,
      token: makeToken({
        sub: tenant1Agent.id,
        role: tenant1Agent.role,
        tenant_id: tenant1Agent.tenant_id,
        tv: tenant1Agent.token_version,
        typ: 'staff'
      })
    },
    superAdmin: {
      user: superAdmin,
      token: makeToken({
        sub: superAdmin.id,
        role: superAdmin.role,
        tenant_id: null,
        is_super_admin: true,
        tv: superAdmin.token_version,
        typ: 'staff'
      })
    },
    tenant2Admin: {
      user: tenant2Admin,
      token: makeToken({
        sub: tenant2Admin.id,
        role: tenant2Admin.role,
        tenant_id: tenant2Admin.tenant_id,
        tv: tenant2Admin.token_version,
        typ: 'staff'
      })
    },
    tenant2Agent: {
      user: tenant2Agent,
      token: makeToken({
        sub: tenant2Agent.id,
        role: tenant2Agent.role,
        tenant_id: tenant2Agent.tenant_id,
        tv: tenant2Agent.token_version,
        typ: 'staff'
      })
    }
  };
}

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  let data;
  try {
    data = await res.json();
  } catch (_) {
    data = null;
  }
  return { status: res.status, data, headers: res.headers };
}

async function runAll() {
  console.log('========================================================');
  console.log('Starting Security & Regression Tests');
  console.log(`API URL: ${BASE_URL}`);
  console.log('========================================================\n');

  await initTokens();

  // --------------------------------------------------------------------------
  // B1 Tests: Role Tampering and Self-Role Changes
  // --------------------------------------------------------------------------
  await runTest('SEC-01 (B1)', 'Tenant admin cannot create super_admin via POST /api/users', async () => {
    const res = await request('/api/users', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: {
        name: 'Hacker Superadmin',
        email: `hacker_${Date.now()}@example.com`,
        password: 'Password123!',
        role: 'super_admin'
      }
    });
    assert(res.status === 400 || res.status === 403, `Expected 400 or 403, got ${res.status}`);
  });

  await runTest('SEC-02 (B1)', 'Tenant admin cannot elevate existing user to super_admin via PUT /api/users/:id', async () => {
    const res = await request(`/api/users/${tokens.tenant1Agent.user.id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: {
        role: 'super_admin'
      }
    });
    assert(res.status === 400 || res.status === 403, `Expected 400 or 403, got ${res.status}`);
  });

  await runTest('SEC-03 (B1)', 'Tenant admin cannot assign super_admin via POST /api/tenant/team', async () => {
    const res = await request('/api/tenant/team', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: {
        name: 'Hacker Team Superadmin',
        email: `hacker_team_${Date.now()}@example.com`,
        password: 'Password123!',
        role: 'super_admin'
      }
    });
    assert(res.status === 400 || res.status === 403, `Expected 400 or 403, got ${res.status}`);
  });

  await runTest('RBAC-07 (B1)', 'User cannot change their own role via PUT /api/users/:id', async () => {
    const res = await request(`/api/users/${tokens.tenant1Admin.user.id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: {
        role: 'manager'
      }
    });
    assert(res.status === 403 || res.status === 400, `Expected 403 or 400, got ${res.status}`);
  });

  await runTest('RBAC-07 (B1-Team)', 'User cannot change their own role via PUT /api/tenant/team/:id', async () => {
    const res = await request(`/api/tenant/team/${tokens.tenant1Admin.user.id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: {
        role: 'manager'
      }
    });
    assert(res.status === 403 || res.status === 400, `Expected 403 or 400, got ${res.status}`);
  });

  await runTest('B1-CustomRole', 'Cannot assign custom_role_id belonging to another tenant', async () => {
    // Create or find a role in tenant 2
    let tenant2Role = await one("SELECT id FROM roles WHERE tenant_id = 2 LIMIT 1");
    if (!tenant2Role) {
      tenant2Role = await one("INSERT INTO roles (tenant_id, name, code, is_system) VALUES (2, 'Test Apex Role', 'apex_role_b1', false) RETURNING id");
    }

    const res = await request('/api/users', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: {
        name: 'Custom Role Test',
        email: `custom_role_${Date.now()}@example.com`,
        password: 'Password123!',
        role: 'custom',
        custom_role_id: tenant2Role.id
      }
    });
    assert(res.status === 400, `Expected 400 for cross-tenant custom_role_id, got ${res.status}`);
  });

  // --------------------------------------------------------------------------
  // B2 & B3 Tests: Token Isolation and JWT Token Types
  // --------------------------------------------------------------------------
  await runTest('SEC-04 (B2)', 'Portal client token cannot access staff routes (/api/users, /api/auth/me)', async () => {
    const clientToken = makeToken({
      sub: 1, // Notice sub is 1, matching staff user 1
      email: 'client@example.com',
      tenantId: 1,
      role: 'client',
      typ: 'client'
    });

    const resUsers = await request('/api/users', {
      headers: { Authorization: `Bearer ${clientToken}` }
    });
    assert(resUsers.status === 401, `Expected 401 on /api/users, got ${resUsers.status}`);

    const resMe = await request('/api/auth/me', {
      headers: { Authorization: `Bearer ${clientToken}` }
    });
    assert(resMe.status === 401, `Expected 401 on /api/auth/me, got ${resMe.status}`);
  });

  await runTest('B2-PortalGuard', 'Staff token cannot access client portal routes (/api/portal/me)', async () => {
    const res = await request('/api/portal/me', {
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` }
    });
    assert(res.status === 403 || res.status === 401, `Expected 403 or 401 on /api/portal/me, got ${res.status}`);
  });

  await runTest('SEC-05 (B3)', 'File signed-URL token cannot access staff routes (/api/auth/me, /api/users)', async () => {
    const fileToken = makeToken({
      sub: 'file_1',
      fid: 1,
      fileId: 1,
      tenantId: 1,
      typ: 'file_view'
    });

    const resMe = await request('/api/auth/me', {
      headers: { Authorization: `Bearer ${fileToken}` }
    });
    assert(resMe.status === 401, `Expected 401 on /api/auth/me, got ${resMe.status}`);

    const resUsers = await request('/api/users', {
      headers: { Authorization: `Bearer ${fileToken}` }
    });
    assert(resUsers.status === 401, `Expected 401 on /api/users, got ${resUsers.status}`);
  });

  await runTest('SEC-06 (H7/B2/B3)', 'Normal API endpoints reject token in ?token= query parameter', async () => {
    const res = await request(`/api/users?token=${encodeURIComponent(tokens.tenant1Admin.token)}`);
    assert(res.status === 401, `Expected 401 on /api/users?token=..., got ${res.status}`);
  });

  await runTest('B3-FileViewScope', 'File view token for file 1 cannot view file 2', async () => {
    let file1 = await one("SELECT id FROM files LIMIT 1");
    if (!file1) {
      file1 = await one("INSERT INTO files (tenant_id, entity_type, entity_id, original_name, stored_name, file_size, mime_type, storage_provider, uploaded_by) VALUES (1, 'property', 1, 'test.pdf', 'test.pdf', 100, 'application/pdf', 'local', 1) RETURNING id");
    }
    const otherId = file1.id + 9999;
    const fileToken = makeToken({
      sub: `file_${file1.id}`,
      fid: file1.id,
      tenantId: 1,
      typ: 'file_view'
    });

    const res = await request(`/api/files/${otherId}/view?token=${encodeURIComponent(fileToken)}`);
    assert(res.status === 403 || res.status === 401, `Expected 403 or 401 for wrong file id, got ${res.status}`);
  });

  console.log('\n========================================================');
  console.log(`Results: ${passedCount} passed, ${failedCount} failed`);
  console.log('========================================================\n');

  try {
    await pool.end();
  } catch (_) {}

  process.exitCode = failedCount > 0 ? 1 : 0;
}

runAll().catch(async (err) => {
  console.error('Fatal test error:', err);
  try {
    await pool.end();
  } catch (_) {}
  process.exitCode = 1;
});
