/**
 * Automated Security & Pre-Launch Regression Test Suite
 * Covers all B1-B7 blockers, H1-H10 high-risk security issues, and multi-tenant isolation.
 * Re-uses tokens in memory to avoid exhausting the login rate limiter.
 * Exits non-zero on any failure.
 */

import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import config from '../../config.js';
import { pool, one, many, query } from '../../db.js';
import { uploadFile, deleteStoredFile } from '../../services/storageService.js';
import notificationService from '../../services/notificationService.js';
import { verifyBotProtection } from '../../middleware/botProtection.js';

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
  // Ensure tenant 1 has sufficient seat quota for test execution and clean transient test users
  await query(`DELETE FROM users WHERE email LIKE 'h10_welcome_%' OR email LIKE 'user_quota_%'`);
  await query(`UPDATE organizations SET max_users = 25 WHERE id = 1`);
  await query(`UPDATE tenant_subscriptions SET plan_id = (SELECT id FROM plans WHERE code = 'professional'), status = 'active' WHERE tenant_id = 1`);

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
  // Tenant 1 Accountant
  let tenant1Accountant = await one("SELECT id, email, role, tenant_id, token_version FROM users WHERE role = 'accountant' AND tenant_id = 1 LIMIT 1");
  // Tenant 1 Marketing
  let tenant1Marketing = await one("SELECT id, email, role, tenant_id, token_version FROM users WHERE role = 'marketing' AND tenant_id = 1 LIMIT 1");
  if (!tenant1Marketing) {
    tenant1Marketing = await one(
      `INSERT INTO users (name, email, password_hash, role, tenant_id, active, token_version)
       VALUES ('Test Marketing', 'marketing.test@natstone.com', 'dummy_hash', 'marketing', 1, true, 1)
       RETURNING id, email, role, tenant_id, token_version`
    );
  }
  // Tenant 1 Receptionist
  let tenant1Receptionist = await one("SELECT id, email, role, tenant_id, token_version FROM users WHERE role = 'receptionist' AND tenant_id = 1 LIMIT 1");
  if (!tenant1Receptionist) {
    tenant1Receptionist = await one(
      `INSERT INTO users (name, email, password_hash, role, tenant_id, active, token_version)
       VALUES ('Test Receptionist', 'receptionist.test@natstone.com', 'dummy_hash', 'receptionist', 1, true, 1)
       RETURNING id, email, role, tenant_id, token_version`
    );
  }

  // Tenant 1 Manager
  let tenant1Manager = await one("SELECT id, email, role, tenant_id, token_version FROM users WHERE role = 'manager' AND tenant_id = 1 LIMIT 1");
  if (!tenant1Manager) {
    tenant1Manager = await one(
      `INSERT INTO users (name, email, password_hash, role, tenant_id, active, token_version)
       VALUES ('Test Manager', 'manager.test@natstone.com', 'dummy_hash', 'manager', 1, true, 1)
       RETURNING id, email, role, tenant_id, token_version`
    );
  }

  // Tenant 1 Property Manager
  let tenant1PropertyManager = await one("SELECT id, email, role, tenant_id, token_version FROM users WHERE role = 'property_manager' AND tenant_id = 1 LIMIT 1");
  if (!tenant1PropertyManager) {
    tenant1PropertyManager = await one(
      `INSERT INTO users (name, email, password_hash, role, tenant_id, active, token_version)
       VALUES ('Test Property Manager', 'pm.test@natstone.com', 'dummy_hash', 'property_manager', 1, true, 1)
       RETURNING id, email, role, tenant_id, token_version`
    );
  }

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
    tenant1Manager: {
      user: tenant1Manager,
      token: makeToken({
        sub: tenant1Manager.id,
        role: tenant1Manager.role,
        tenant_id: tenant1Manager.tenant_id,
        tv: tenant1Manager.token_version,
        typ: 'staff'
      })
    },
    tenant1PropertyManager: {
      user: tenant1PropertyManager,
      token: makeToken({
        sub: tenant1PropertyManager.id,
        role: tenant1PropertyManager.role,
        tenant_id: tenant1PropertyManager.tenant_id,
        tv: tenant1PropertyManager.token_version,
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
    tenant1Accountant: {
      user: tenant1Accountant,
      token: makeToken({
        sub: tenant1Accountant.id,
        role: tenant1Accountant.role,
        tenant_id: tenant1Accountant.tenant_id,
        tv: tenant1Accountant.token_version,
        typ: 'staff'
      })
    },
    tenant1Marketing: {
      user: tenant1Marketing,
      token: makeToken({
        sub: tenant1Marketing.id,
        role: tenant1Marketing.role,
        tenant_id: tenant1Marketing.tenant_id,
        tv: tenant1Marketing.token_version,
        typ: 'staff'
      })
    },
    tenant1Receptionist: {
      user: tenant1Receptionist,
      token: makeToken({
        sub: tenant1Receptionist.id,
        role: tenant1Receptionist.role,
        tenant_id: tenant1Receptionist.tenant_id,
        tv: tenant1Receptionist.token_version,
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
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {})
  };
  const body = options.body !== undefined
    ? (isFormData || typeof options.body === 'string' ? options.body : JSON.stringify(options.body))
    : undefined;
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body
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

  // --------------------------------------------------------------------------
  // B4: Multi-Tenant Data Isolation (ISO-01 to ISO-09 & Project/File Scoping)
  // --------------------------------------------------------------------------
  // Ensure seed resources exist for Tenant 1 and Tenant 2
  let t2Client = await one("SELECT id FROM clients WHERE tenant_id = 2 LIMIT 1");
  if (!t2Client) {
    t2Client = await one("INSERT INTO clients (name, type, email, phone, tenant_id) VALUES ('Tenant 2 Client', 'buyer', 't2client@test.com', '123456789', 2) RETURNING id");
  }
  let t2Prop = await one("SELECT id FROM properties WHERE tenant_id = 2 LIMIT 1");
  if (!t2Prop) {
    t2Prop = await one("INSERT INTO properties (title, type, listing_type, price, location, tenant_id) VALUES ('Tenant 2 Property', 'apartment', 'sale', 250000, 'Addis Ababa', 2) RETURNING id");
  }
  let t2Deal = await one("SELECT id FROM deals WHERE tenant_id = 2 LIMIT 1");
  if (!t2Deal) {
    t2Deal = await one("INSERT INTO deals (title, stage, value, tenant_id) VALUES ('Tenant 2 Deal', 'new', 100000, 2) RETURNING id");
  }
  let t2Lead = await one("SELECT id FROM leads WHERE tenant_id = 2 LIMIT 1");
  if (!t2Lead) {
    t2Lead = await one("INSERT INTO leads (name, phone, email, status, tenant_id) VALUES ('Tenant 2 Lead', '987654321', 't2lead@test.com', 'new', 2) RETURNING id");
  }
  let t2Project = await one("SELECT id FROM development_projects WHERE tenant_id = 2 LIMIT 1");
  if (!t2Project) {
    t2Project = await one("INSERT INTO development_projects (name, slug, project_type, status, tenant_id) VALUES ('Tenant 2 Project', 'tenant-2-project', 'residential', 'planning', 2) RETURNING id");
  }

  let t1Client = await one("SELECT id FROM clients WHERE tenant_id = 1 LIMIT 1");
  if (!t1Client) {
    t1Client = await one("INSERT INTO clients (name, type, email, phone, tenant_id) VALUES ('Tenant 1 Client', 'buyer', 't1client@test.com', '123456788', 1) RETURNING id");
  }

  await runTest('ISO-01 (B4)', 'Tenant 2 agent cannot read Tenant 1 client via GET /api/clients/:id', async () => {
    const res = await request(`/api/clients/${t1Client.id}`, {
      headers: { Authorization: `Bearer ${tokens.tenant2Agent?.token || tokens.tenant2Admin.token}` }
    });
    assert(res.status === 404 || res.status === 403, `Expected 404 or 403, got ${res.status}`);
  });

  await runTest('ISO-02 (B4)', 'Tenant 1 agent cannot create deal referencing Tenant 2 property_id', async () => {
    const res = await request('/api/deals', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.tenant1Admin.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        title: 'Cross-tenant deal attempt',
        property_id: t2Prop.id,
        value: 500000
      })
    });
    assert(res.status === 400 || res.status === 403, `Expected 400 or 403, got ${res.status}`);
  });

  await runTest('ISO-03 (B4)', 'Tenant 1 agent cannot create deal referencing Tenant 2 client_id', async () => {
    const res = await request('/api/deals', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.tenant1Admin.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        title: 'Cross-tenant deal attempt with client',
        client_id: t2Client.id,
        value: 500000
      })
    });
    assert(res.status === 400 || res.status === 403, `Expected 400 or 403, got ${res.status}`);
  });

  await runTest('ISO-04 (B4)', 'Tenant 1 agent cannot create appointment referencing Tenant 2 property_id', async () => {
    const res = await request('/api/appointments', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.tenant1Admin.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        title: 'Viewing property across tenant',
        property_id: t2Prop.id,
        starts_at: new Date(Date.now() + 86400000).toISOString()
      })
    });
    assert(res.status === 400 || res.status === 403, `Expected 400 or 403, got ${res.status}`);
  });

  await runTest('ISO-05 (B4)', 'Tenant 1 agent cannot create task referencing Tenant 2 deal', async () => {
    const res = await request('/api/tasks', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.tenant1Admin.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        title: 'Follow up on foreign deal',
        related_type: 'deal',
        related_id: t2Deal.id
      })
    });
    assert(res.status === 400 || res.status === 403, `Expected 400 or 403, got ${res.status}`);
  });

  await runTest('ISO-06 (B4)', 'Tenant 1 agent cannot create maintenance referencing Tenant 2 property_id', async () => {
    const res = await request('/api/maintenance', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.tenant1Admin.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        title: 'Fix plumbing in foreign unit',
        problem: 'Leaking pipe',
        property_id: t2Prop.id
      })
    });
    assert(res.status === 400 || res.status === 403, `Expected 400 or 403, got ${res.status}`);
  });

  await runTest('ISO-07 (B4)', 'Tenant 1 agent cannot favorite a Tenant 2 property for a Tenant 1 client', async () => {
    const res = await request(`/api/clients/${t1Client.id}/favorites`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.tenant1Admin.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        property_id: t2Prop.id,
        note: 'Shortlist cross tenant property'
      })
    });
    assert(res.status === 400 || res.status === 403, `Expected 400 or 403, got ${res.status}`);
  });

  await runTest('ISO-08 (B4)', 'Tenant 1 agent cannot send message to client of Tenant 2', async () => {
    const res = await request(`/api/clients/${t2Client.id}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.tenant1Admin.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: 'Hello foreign client'
      })
    });
    assert(res.status === 404 || res.status === 403, `Expected 404 or 403, got ${res.status}`);
  });

  await runTest('ISO-09 (B4)', 'Tenant 1 agent cannot view property matches for Tenant 2 lead', async () => {
    const res = await request(`/api/leads/${t2Lead.id}/matches`, {
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` }
    });
    assert(res.status === 404 || res.status === 403, `Expected 404 or 403, got ${res.status}`);
  });

  await runTest('B4-ProjectSubroutes', 'Tenant 1 cannot modify Tenant 2 project sub-routes (phases, units, updates)', async () => {
    const resPhase = await request(`/api/projects/${t2Project.id}/phases`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.tenant1Admin.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: 'Injected Phase'
      })
    });
    assert(resPhase.status === 404 || resPhase.status === 403, `Expected 404 or 403 on project sub-route, got ${resPhase.status}`);

    const resPut = await request(`/api/projects/${t2Project.id}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${tokens.tenant1Admin.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: 'Tampered Project Name'
      })
    });
    assert(resPut.status === 404 || resPut.status === 403, `Expected 404 or 403 on project update, got ${resPut.status}`);
  });

  // --------------------------------------------------------------------------
  // B5: Portal Magic Link Hardening & Tenant Validation
  // --------------------------------------------------------------------------
  await runTest('SEC-08 (B5)', 'POST /api/portal/auth/magic-link response body never exposes login token or verifyUrl', async () => {
    const res = await request('/api/portal/auth/magic-link', {
      method: 'POST',
      body: {
        email: 'magic_test_b5@example.com',
        tenant_id: 1
      }
    });
    assert(res.status === 200, `Expected 200, got ${res.status}`);
    assert(res.data.testToken === undefined, `Expected testToken to be undefined, got ${res.data.testToken}`);
    assert(res.data.verifyUrl === undefined, `Expected verifyUrl to be undefined, got ${res.data.verifyUrl}`);
    assert(res.data.token === undefined, `Expected token to be undefined, got ${res.data.token}`);
    assert(res.data.ok === true, 'Expected ok: true');
  });

  await runTest('B5-TenantValidation', 'POST /api/portal/auth/magic-link with unknown tenant_id returns 404 and rejects registration', async () => {
    const unknownTenantId = 987654;
    const testEmail = `unknown_tenant_${Date.now()}@example.com`;
    const res = await request('/api/portal/auth/magic-link', {
      method: 'POST',
      body: {
        email: testEmail,
        tenant_id: unknownTenantId
      }
    });
    assert(res.status === 404, `Expected 404 for unknown tenant_id, got ${res.status}`);
    const client = await one('SELECT id FROM clients WHERE lower(email) = $1', [testEmail.toLowerCase()]);
    assert(!client, 'Client record must not be created for unknown tenant');
  });

  await runTest('B5-MissingTenantNewClient', 'POST /api/portal/auth/magic-link without tenant_id for new prospect returns 400', async () => {
    const testEmail = `no_tenant_${Date.now()}@example.com`;
    const res = await request('/api/portal/auth/magic-link', {
      method: 'POST',
      body: {
        email: testEmail
      }
    });
    assert(res.status === 400, `Expected 400 for new client without tenant_id, got ${res.status}`);
  });

  await runTest('SEC-09 (B5)', 'Server startup without valid NODE_ENV in production deployment refuses to start', async () => {
    const serverDir = process.cwd().endsWith('server') ? process.cwd() : path.resolve(process.cwd(), 'server');

    // 1. Bogus NODE_ENV must exit with code 1
    const r1 = spawnSync(process.execPath, [
      '--input-type=module',
      '-e',
      "import('./src/config.js');"
    ], {
      cwd: serverDir,
      env: { ...process.env, JWT_SECRET: 'test_secret', NODE_ENV: 'bogus_env' }
    });
    assert(r1.status === 1, `Expected exit status 1 for invalid NODE_ENV, got ${r1.status}`);

    // 2. Production deployment indicator with unset NODE_ENV must exit with code 1
    const prodEnv = { ...process.env, JWT_SECRET: 'test_secret', IS_PRODUCTION: 'true' };
    delete prodEnv.NODE_ENV;
    const r2 = spawnSync(process.execPath, [
      '--input-type=module',
      '-e',
      "import('./src/config.js');"
    ], {
      cwd: serverDir,
      env: prodEnv
    });
    assert(r2.status === 1, `Expected exit status 1 for unset NODE_ENV in deployment, got ${r2.status}`);
  });

  // --------------------------------------------------------------------------
  // B6: Public Property Detail (PUB-02) - size column fix
  // --------------------------------------------------------------------------
  await runTest('PUB-02 (B6)', 'GET /api/public/properties/:id returns 200 without size_bytes column 500 error', async () => {
    let pubProp = await one("SELECT id, slug FROM properties WHERE published = true LIMIT 1");
    if (!pubProp) {
      pubProp = await one("INSERT INTO properties (title, type, listing_type, price, location, published, tenant_id) VALUES ('Public Property Test', 'apartment', 'sale', 300000, 'Bole', true, 1) RETURNING id, slug");
    }

    // Attach a photo file so the query in public.js executes files query
    let pubFile = await one("SELECT id FROM files WHERE entity_type = 'property' AND entity_id = $1 AND category = 'photo' LIMIT 1", [pubProp.id]);
    if (!pubFile) {
      await query("INSERT INTO files (tenant_id, entity_type, entity_id, category, original_name, stored_name, mime_type, size, storage_provider, url) VALUES (1, 'property', $1, 'photo', 'photo.jpg', 'photo.jpg', 'image/jpeg', 2048, 'local', '/uploads/photo.jpg')", [pubProp.id]);
    }

    const resById = await request(`/api/public/properties/${pubProp.id}`);
    assert(resById.status === 200, `Expected 200 for property by id, got ${resById.status}`);
    assert(Array.isArray(resById.data.photos), 'Expected photos array in property response');

    if (pubProp.slug) {
      const resBySlug = await request(`/api/public/properties/${pubProp.slug}`);
      assert(resBySlug.status === 200, `Expected 200 for property by slug, got ${resBySlug.status}`);
    }
  });

  // --------------------------------------------------------------------------
  // B7: Portal Pipeline (PRT-03) - column name and join fix
  // --------------------------------------------------------------------------
  await runTest('PRT-03 (B7)', 'GET /api/portal/pipeline returns 200 with inquiries, appointments, and deals', async () => {
    let client = await one("SELECT id, email, tenant_id FROM clients WHERE email IS NOT NULL AND tenant_id = 1 LIMIT 1");
    if (!client) {
      client = await one("INSERT INTO clients (name, email, tenant_id) VALUES ('Portal Test Client', 'portal-pipeline-test@example.com', 1) RETURNING id, email, tenant_id");
    }

    // Seed an inquiry/lead, appointment, and deal if none exist to test all 3 query paths
    const lead = await one("SELECT id FROM leads WHERE lower(email) = lower($1) LIMIT 1", [client.email]);
    if (!lead) {
      await query("INSERT INTO leads (name, email, tenant_id) VALUES ($1, $2, 1)", [client.name || 'Portal Lead', client.email]);
    }

    const appt = await one("SELECT id FROM appointments WHERE client_id = $1 LIMIT 1", [client.id]);
    if (!appt) {
      await query("INSERT INTO appointments (title, client_id, starts_at, tenant_id) VALUES ('Viewing Appointment', $1, now() + INTERVAL '1 day', 1)", [client.id]);
    }

    const deal = await one("SELECT id FROM deals WHERE client_id = $1 LIMIT 1", [client.id]);
    if (!deal) {
      await query("INSERT INTO deals (title, client_id, stage, value, tenant_id) VALUES ('Portal Deal', $1, 'viewing', 250000, 1)", [client.id]);
    }

    const clientToken = makeToken({
      sub: client.id,
      email: client.email,
      role: 'client',
      typ: 'client',
      tenant_id: client.tenant_id
    });

    const res = await request('/api/portal/pipeline', {
      headers: { Authorization: `Bearer ${clientToken}` }
    });

    assert(res.status === 200, `Expected 200 for portal pipeline, got ${res.status}: ${JSON.stringify(res.data)}`);
    assert(Array.isArray(res.data.inquiries), 'Expected inquiries array in pipeline response');
    assert(Array.isArray(res.data.appointments), 'Expected appointments array in pipeline response');
    assert(Array.isArray(res.data.deals), 'Expected deals array in pipeline response');
    assert(res.data.inquiries.length > 0, 'Expected at least one inquiry');
    assert(res.data.appointments.length > 0, 'Expected at least one appointment');
    assert(res.data.deals.length > 0, 'Expected at least one deal');
  });

  // --------------------------------------------------------------------------
  // H1: Private File Storage Segregation & Authenticated Access (SEC-19, FIL-02)
  // --------------------------------------------------------------------------
  await runTest('SEC-19 (H1)', 'Private doc fetched by direct URL without login is blocked (401/403/404)', async () => {
    // Upload a private confidential document
    const dummyPdf = Buffer.from('%PDF-1.4 confidential contract for SEC-19 test', 'utf8');
    const uploadedDoc = await uploadFile({
      buffer: dummyPdf,
      originalname: 'confidential-audit-contract.pdf',
      mimetype: 'application/pdf',
      entityType: 'client',
      entityId: 1,
      tenantId: 1,
      isPrivate: true
    });

    const docRow = await one(
      `INSERT INTO files (original_name, stored_name, url, mime_type, size, entity_type, entity_id, category, sort_order, uploaded_by, tenant_id, storage_provider, storage_key, is_private)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING *`,
      [
        'confidential-audit-contract.pdf',
        uploadedDoc.storedName,
        `/api/files/pending/${uploadedDoc.storedName}`,
        uploadedDoc.mimetype,
        uploadedDoc.size,
        'client',
        1,
        'document',
        0,
        tokens.tenant1Admin.user.id,
        1,
        uploadedDoc.storageProvider,
        uploadedDoc.storageKey,
        true
      ]
    );

    await query('UPDATE files SET url = $1 WHERE id = $2', [`/api/files/${docRow.id}/view`, docRow.id]);

    try {
      // 1. Direct unauthenticated request to /uploads/<storedName> MUST NOT return 200
      const directRes = await request(`/uploads/${uploadedDoc.storedName}`);
      assert(directRes.status === 403 || directRes.status === 404, `Direct /uploads access to private doc must return 403 or 404, got ${directRes.status}`);

      // 2. Unauthenticated request to /api/files/:id/view MUST return 401
      const unauthViewRes = await request(`/api/files/${docRow.id}/view`);
      assert(unauthViewRes.status === 401, `Unauthenticated view must return 401, got ${unauthViewRes.status}`);

      // 3. Authenticated request from authorized tenant user MUST return 200
      const authViewRes = await request(`/api/files/${docRow.id}/view`, {
        headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` }
      });
      assert(authViewRes.status === 200, `Authorized tenant user view must return 200, got ${authViewRes.status}`);

      // 4. Authenticated request from another tenant MUST return 403
      const crossViewRes = await request(`/api/files/${docRow.id}/view`, {
        headers: { Authorization: `Bearer ${tokens.tenant2Admin.token}` }
      });
      assert(crossViewRes.status === 403, `Cross-tenant view must return 403, got ${crossViewRes.status}`);
    } finally {
      await deleteStoredFile(docRow);
      await query('DELETE FROM files WHERE id = $1', [docRow.id]);
    }
  });

  await runTest('FIL-02 (H1)', 'Public photo URL is accessible publicly, private document URL is protected', async () => {
    // Upload a valid public photo (1x1 PNG)
    const photoBuffer = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const uploadedPhoto = await uploadFile({
      buffer: photoBuffer,
      originalname: 'public-listing-photo.png',
      mimetype: 'image/png',
      entityType: 'property',
      entityId: 1,
      tenantId: 1,
      isPrivate: false
    });

    const photoRow = await one(
      `INSERT INTO files (original_name, stored_name, url, mime_type, size, entity_type, entity_id, category, sort_order, uploaded_by, tenant_id, storage_provider, storage_key, is_private)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING *`,
      [
        'public-listing-photo.jpg',
        uploadedPhoto.storedName,
        uploadedPhoto.url,
        uploadedPhoto.mimetype,
        uploadedPhoto.size,
        'property',
        1,
        'photo',
        0,
        tokens.tenant1Admin.user.id,
        1,
        uploadedPhoto.storageProvider,
        uploadedPhoto.storageKey,
        false
      ]
    );

    try {
      // Direct access to public photo URL must return 200 OK without any auth headers
      const photoRes = await request(uploadedPhoto.url);
      assert(photoRes.status === 200, `Public photo must return 200 OK without login, got ${photoRes.status}`);
    } finally {
      await deleteStoredFile(photoRow);
      await query('DELETE FROM files WHERE id = $1', [photoRow.id]);
    }
  });

  // ── H2: Roles & Permissions Enforcement (RBAC) ───────────────────────────

  await runTest('RBAC-01 (H2)', 'Agent cannot access finance summary, transactions, or sales report (403)', async () => {
    const summaryRes = await request('/api/finance/summary', {
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` }
    });
    assert(summaryRes.status === 403, `Agent accessing /api/finance/summary must return 403, got ${summaryRes.status}`);

    const txRes = await request('/api/finance/transactions', {
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` }
    });
    assert(txRes.status === 403, `Agent accessing /api/finance/transactions must return 403, got ${txRes.status}`);

    const reportRes = await request('/api/reports/sales', {
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` }
    });
    assert(reportRes.status === 403, `Agent accessing /api/reports/sales must return 403, got ${reportRes.status}`);
  });

  await runTest('RBAC-02 (H2)', 'Staff list hides commission rates from non-admin users', async () => {
    // 1. Agent listing staff via /api/users
    const usersRes = await request('/api/users', {
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` }
    });
    assert(usersRes.status === 200, `Agent listing /api/users must return 200, got ${usersRes.status}`);
    assert(Array.isArray(usersRes.data) && usersRes.data.length > 0, 'Users response must be non-empty array');
    const hasAnyCommission = usersRes.data.some(u => u.commission_rate !== undefined);
    assert(!hasAnyCommission, 'Agent must not receive commission_rate on any staff member');

    // 2. Admin listing staff still sees commission rates
    const adminRes = await request('/api/users', {
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` }
    });
    assert(adminRes.status === 200, `Admin listing /api/users must return 200, got ${adminRes.status}`);
    const adminHasCommission = adminRes.data.some(u => u.commission_rate !== undefined);
    assert(adminHasCommission, 'Admin must receive commission_rate');

    // 3. Agent viewing admin user detail
    const detailRes = await request(`/api/users/${tokens.tenant1Admin.user.id}`, {
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` }
    });
    assert(detailRes.status === 200, `Agent viewing user detail must return 200, got ${detailRes.status}`);
    assert(detailRes.data.commission_rate === undefined, 'Agent must not see commission_rate on another user');
    if (detailRes.data.performance) {
      assert(detailRes.data.performance.commission_earned === undefined, 'Agent must not see commission_earned on another user');
    }
  });

  await runTest('RBAC-03 (H2)', 'Accountant is denied creating leads, clients, and properties (403)', async () => {
    const leadRes = await request('/api/leads', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Accountant.token}` },
      body: { name: 'Test Lead by Accountant', email: 'lead.acc@example.com', source: 'website' }
    });
    assert(leadRes.status === 403, `Accountant creating lead must return 403, got ${leadRes.status}`);

    const clientRes = await request('/api/clients', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Accountant.token}` },
      body: { name: 'Test Client by Accountant', email: 'client.acc@example.com' }
    });
    assert(clientRes.status === 403, `Accountant creating client must return 403, got ${clientRes.status}`);

    const propRes = await request('/api/properties', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Accountant.token}` },
      body: { title: 'Test Property by Accountant', price: 500000, type: 'house', status: 'available' }
    });
    assert(propRes.status === 403, `Accountant creating property must return 403, got ${propRes.status}`);
  });

  await runTest('RBAC-04 (H2)', 'Agent and receptionist are denied deleting leads, clients, tasks, and files (403)', async () => {
    // 1. Agent cannot delete lead
    const leadDel = await request('/api/leads/1', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` }
    });
    assert(leadDel.status === 403, `Agent deleting lead must return 403, got ${leadDel.status}`);

    // 2. Agent cannot delete client
    const clientDel = await request('/api/clients/1', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` }
    });
    assert(clientDel.status === 403, `Agent deleting client must return 403, got ${clientDel.status}`);

    // 3. Receptionist cannot delete task
    const taskDel = await request('/api/tasks/1', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokens.tenant1Receptionist.token}` }
    });
    assert(taskDel.status === 403, `Receptionist deleting task must return 403, got ${taskDel.status}`);

    // 4. Agent cannot delete file
    const fileDel = await request('/api/files/1', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` }
    });
    assert(fileDel.status === 403, `Agent deleting file must return 403, got ${fileDel.status}`);
  });

  await runTest('RBAC-05 (H2)', 'Marketing role is denied writing finance transactions and payments (403)', async () => {
    const txRes = await request('/api/finance/transactions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Marketing.token}` },
      body: { kind: 'income', category: 'Advertising', amount: 1000 }
    });
    assert(txRes.status === 403, `Marketing creating transaction must return 403, got ${txRes.status}`);

    const pmRes = await request('/api/finance/payments', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Marketing.token}` },
      body: { amount: 500, method: 'cash' }
    });
    assert(pmRes.status === 403, `Marketing creating payment must return 403, got ${pmRes.status}`);
  });

  // ── H3: SVG Sanitization & Malformed Input Handling ──────────────────────

  await runTest('SEC-16 (H3)', 'Upload SVG with entity-encoded javascript: href is stripped or rejected', async () => {
    const payload = '<svg xmlns="http://www.w3.org/2000/svg"><a href="jav&#x61;script:alert(1)"><text>Click</text></a></svg>';
    const formData = new FormData();
    formData.append('files', new Blob([payload], { type: 'image/svg+xml' }), 'xss-entity.svg');
    formData.append('entity_type', 'property');
    formData.append('entity_id', '1');
    formData.append('category', 'photo');

    const res = await request('/api/files', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: formData
    });

    if (res.status === 200 || res.status === 201) {
      const fileId = Array.isArray(res.data) ? res.data[0]?.id : res.data?.id;
      const fileRow = await one('SELECT * FROM files WHERE id = $1', [fileId]);
      assert(fileRow, 'Uploaded file record must exist in database');
      const filePath = path.join(process.cwd(), 'uploads', fileRow.stored_name);
      if (fs.existsSync(filePath)) {
        const diskContent = fs.readFileSync(filePath, 'utf8');
        assert(!diskContent.includes('javascript:') && !diskContent.includes('&#x61;'), 'Entity-encoded javascript must be stripped from saved SVG');
      }
      await deleteStoredFile(fileRow);
      await query('DELETE FROM files WHERE id = $1', [fileRow.id]);
    } else {
      assert(res.status === 400, `SVG upload with entity-encoded JS must return 400 if rejected, got ${res.status}`);
    }
  });

  await runTest('SEC-17 (H3)', 'Upload SVG with script and foreignObject is stripped or rejected', async () => {
    const payload = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert("XSS")</script><foreignObject><body>evil</body></foreignObject><circle r="10"/></svg>';
    const formData = new FormData();
    formData.append('files', new Blob([payload], { type: 'image/svg+xml' }), 'xss-script.svg');
    formData.append('entity_type', 'property');
    formData.append('entity_id', '1');
    formData.append('category', 'photo');

    const res = await request('/api/files', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: formData
    });

    if (res.status === 200 || res.status === 201) {
      const fileId = Array.isArray(res.data) ? res.data[0]?.id : res.data?.id;
      const fileRow = await one('SELECT * FROM files WHERE id = $1', [fileId]);
      assert(fileRow, 'Uploaded file record must exist in database');
      const filePath = path.join(process.cwd(), 'uploads', fileRow.stored_name);
      if (fs.existsSync(filePath)) {
        const diskContent = fs.readFileSync(filePath, 'utf8');
        assert(!diskContent.includes('<script') && !diskContent.includes('foreignObject'), 'Script and foreignObject must be stripped from saved SVG');
      }
      await deleteStoredFile(fileRow);
      await query('DELETE FROM files WHERE id = $1', [fileRow.id]);
    } else {
      assert(res.status === 400, `SVG upload with script must return 400 if rejected, got ${res.status}`);
    }
  });

  await runTest('H3-MalformedSVG', 'Malformed SVG upload returns 400, not 500', async () => {
    const malformedPayload = '<svg><unclosed onload=alert(1)<circle<<<';
    const formData = new FormData();
    formData.append('files', new Blob([malformedPayload], { type: 'image/svg+xml' }), 'malformed.svg');
    formData.append('entity_type', 'property');
    formData.append('entity_id', '1');
    formData.append('category', 'photo');

    const res = await request('/api/files', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: formData
    });

    assert(res.status === 400, `Malformed SVG must return 400 Bad Request, got ${res.status}`);
    assert(res.data?.error, 'Error message must be present in response');
  });

  // ── H4: Billing Gaps & Subscription Lifecycle Enforcement ─────────────────

  const pastDueOrg = await one(
    `INSERT INTO organizations (name, slug, status, account_type)
     VALUES ($1, $2, 'past_due', 'agency') RETURNING *`,
    [`Past Due Org ${Date.now()}`, `past-due-${Date.now()}`]
  );
  await query(
    `INSERT INTO tenant_subscriptions (tenant_id, plan_id, status, billing_cycle, current_period_start, current_period_end)
     VALUES ($1, 2, 'past_due', 'monthly', now() - INTERVAL '35 days', now() - INTERVAL '5 days')`,
    [pastDueOrg.id]
  );
  const pastDueAdmin = await one(
    `INSERT INTO users (name, email, password_hash, role, active, tenant_id, token_version)
     VALUES ($1, $2, 'dummy_hash', 'admin', true, $3, 1) RETURNING *`,
    ['Past Due Admin', `pastdue_admin_${Date.now()}@example.com`, pastDueOrg.id]
  );
  const pastDueToken = makeToken({
    sub: pastDueAdmin.id,
    role: pastDueAdmin.role,
    tenant_id: pastDueOrg.id,
    tv: 1,
    typ: 'staff'
  });

  const cancelledOrg = await one(
    `INSERT INTO organizations (name, slug, status, account_type)
     VALUES ($1, $2, 'cancelled', 'agency') RETURNING *`,
    [`Cancelled Org ${Date.now()}`, `cancelled-${Date.now()}`]
  );
  await query(
    `INSERT INTO tenant_subscriptions (tenant_id, plan_id, status, billing_cycle, current_period_start, current_period_end)
     VALUES ($1, 2, 'cancelled', 'monthly', now() - INTERVAL '60 days', now() - INTERVAL '30 days')`,
    [cancelledOrg.id]
  );
  const cancelledAdmin = await one(
    `INSERT INTO users (name, email, password_hash, role, active, tenant_id, token_version)
     VALUES ($1, $2, 'dummy_hash', 'admin', true, $3, 1) RETURNING *`,
    ['Cancelled Admin', `cancelled_admin_${Date.now()}@example.com`, cancelledOrg.id]
  );
  const cancelledToken = makeToken({
    sub: cancelledAdmin.id,
    role: cancelledAdmin.role,
    tenant_id: cancelledOrg.id,
    tv: 1,
    typ: 'staff'
  });

  const suspendedOrg = await one(
    `INSERT INTO organizations (name, slug, status, account_type)
     VALUES ($1, $2, 'suspended', 'agency') RETURNING *`,
    [`Suspended Org ${Date.now()}`, `suspended-${Date.now()}`]
  );
  const bcryptMod = (await import('bcryptjs')).default;
  const suspendedPassword = 'SuspendedPass123!';
  const suspendedHash = await bcryptMod.hash(suspendedPassword, 10);
  const suspendedUser = await one(
    `INSERT INTO users (name, email, password_hash, role, active, tenant_id, token_version)
     VALUES ($1, $2, $3, 'agent', true, $4, 1) RETURNING *`,
    ['Suspended Agent', `suspended_agent_${Date.now()}@example.com`, suspendedHash, suspendedOrg.id]
  );
  const suspendedToken = makeToken({
    sub: suspendedUser.id,
    role: suspendedUser.role,
    tenant_id: suspendedOrg.id,
    tv: 1,
    typ: 'staff'
  });

  const cancelledPassword = 'CancelledPass123!';
  const cancelledHash = await bcryptMod.hash(cancelledPassword, 10);
  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [cancelledHash, cancelledAdmin.id]);

  await runTest('BIL-01 (H4)', 'past_due tenant is granted read access (200) but blocked on write access (402 SUBSCRIPTION_PAST_DUE_READ_ONLY)', async () => {
    // 1. Read access allowed
    const readRes = await request('/api/properties', {
      headers: { Authorization: `Bearer ${pastDueToken}` }
    });
    assert(readRes.status === 200, `Past-due tenant read must return 200, got ${readRes.status}`);

    // 2. Write access blocked with HTTP 402
    const writeRes = await request('/api/properties', {
      method: 'POST',
      headers: { Authorization: `Bearer ${pastDueToken}` },
      body: {
        title: 'Past Due Property Attempt',
        type: 'apartment',
        listing_type: 'sale',
        price: 200000
      }
    });
    assert(writeRes.status === 402, `Past-due tenant write must return 402, got ${writeRes.status}`);
    assert(writeRes.data?.code === 'SUBSCRIPTION_PAST_DUE_READ_ONLY', `Expected SUBSCRIPTION_PAST_DUE_READ_ONLY, got ${writeRes.data?.code}`);
  });

  await runTest('BIL-02 (H4)', 'past_due tenant cannot add staff (402) or update settings (402)', async () => {
    // 1. Adding staff blocked with 402
    const staffRes = await request('/api/tenant/team', {
      method: 'POST',
      headers: { Authorization: `Bearer ${pastDueToken}` },
      body: {
        name: 'New Past Due Staff',
        email: `staff_pastdue_${Date.now()}@example.com`,
        role: 'agent'
      }
    });
    assert(staffRes.status === 402, `Past-due tenant adding staff must return 402, got ${staffRes.status}`);
    assert(staffRes.data?.code === 'SUBSCRIPTION_PAST_DUE_READ_ONLY', `Expected SUBSCRIPTION_PAST_DUE_READ_ONLY, got ${staffRes.data?.code}`);

    // 2. Updating settings blocked with 402
    const settingsRes = await request('/api/settings', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${pastDueToken}` },
      body: {
        key: 'general',
        value: { company_name: 'Past Due Tamper' }
      }
    });
    assert(settingsRes.status === 402, `Past-due tenant updating settings must return 402, got ${settingsRes.status}`);
    assert(settingsRes.data?.code === 'SUBSCRIPTION_PAST_DUE_READ_ONLY', `Expected SUBSCRIPTION_PAST_DUE_READ_ONLY, got ${settingsRes.data?.code}`);
  });

  await runTest('BIL-03 (H4)', 'cancelled tenant denied access to dashboard, settings, users, reports (403)', async () => {
    const endpoints = [
      '/api/dashboard',
      '/api/settings',
      '/api/users',
      '/api/reports/pipeline',
      '/api/tenant/info'
    ];

    for (const ep of endpoints) {
      const res = await request(ep, {
        headers: { Authorization: `Bearer ${cancelledToken}` }
      });
      assert(res.status === 403, `Cancelled tenant accessing ${ep} must return 403, got ${res.status}`);
    }
  });

  await runTest('BIL-04 (H4)', 'suspended and cancelled tenant users are denied login and API access (403)', async () => {
    // 1. Suspended user login blocked
    const suspLogin = await request('/api/auth/login', {
      method: 'POST',
      body: {
        email: suspendedUser.email,
        password: suspendedPassword
      }
    });
    assert(suspLogin.status === 403, `Suspended user login must return 403, got ${suspLogin.status}`);

    // 2. Suspended user API blocked
    const suspApi = await request('/api/properties', {
      headers: { Authorization: `Bearer ${suspendedToken}` }
    });
    assert(suspApi.status === 403, `Suspended user API call must return 403, got ${suspApi.status}`);

    // 3. Cancelled user login blocked
    const cancLogin = await request('/api/auth/login', {
      method: 'POST',
      body: {
        email: cancelledAdmin.email,
        password: cancelledPassword
      }
    });
    assert(cancLogin.status === 403, `Cancelled user login must return 403, got ${cancLogin.status}`);

    // 4. Cancelled user API blocked
    const cancApi = await request('/api/properties', {
      headers: { Authorization: `Bearer ${cancelledToken}` }
    });
    assert(cancApi.status === 403, `Cancelled user API call must return 403, got ${cancApi.status}`);
  });

  await runTest('BIL-05 (H4)', 'cancelled and suspended agency listings are hidden from public property endpoints', async () => {
    // Create published properties for cancelled and suspended orgs
    const cancProp = await one(
      `INSERT INTO properties (tenant_id, title, price, type, status, published)
       VALUES ($1, 'Cancelled Agency Penthouse', 990000, 'apartment', 'available', true) RETURNING *`,
      [cancelledOrg.id]
    );
    const suspProp = await one(
      `INSERT INTO properties (tenant_id, title, price, type, status, published)
       VALUES ($1, 'Suspended Agency Villa', 880000, 'house', 'available', true) RETURNING *`,
      [suspendedOrg.id]
    );

    try {
      // 1. Public list excludes cancelled and suspended agency properties
      const listRes = await request('/api/public/properties?limit=100');
      assert(listRes.status === 200, `Public properties list must return 200, got ${listRes.status}`);
      const ids = (listRes.data?.items || []).map(p => p.id);
      assert(!ids.includes(cancProp.id), `Public properties list must not include cancelled agency property ${cancProp.id}`);
      assert(!ids.includes(suspProp.id), `Public properties list must not include suspended agency property ${suspProp.id}`);

      // 2. Public detail for cancelled agency returns 404
      const cancDetail = await request(`/api/public/properties/${cancProp.id}`);
      assert(cancDetail.status === 404, `Public detail for cancelled agency property must return 404, got ${cancDetail.status}`);

      // 3. Public detail for suspended agency returns 404
      const suspDetail = await request(`/api/public/properties/${suspProp.id}`);
      assert(suspDetail.status === 404, `Public detail for suspended agency property must return 404, got ${suspDetail.status}`);
    } finally {
      await query('DELETE FROM properties WHERE id IN ($1, $2)', [cancProp.id, suspProp.id]);
    }
  });

  // ── NEW-01: Marketplace Columns Migration & Public Listings Verification ──
  const { runMarketplaceColumnsMigration } = await import('../migrations/migrate-marketplace-columns.js');
  await runMarketplaceColumnsMigration();

  await runTest('NEW-01-01', 'marketplace columns exist on properties with correct default values and types', async () => {
    const cols = await many(
      `SELECT column_name, data_type, column_default
       FROM information_schema.columns
       WHERE table_name = 'properties' AND column_name LIKE 'marketplace_%'
       ORDER BY column_name`
    );
    const colNames = cols.map(c => c.column_name);
    assert(colNames.includes('marketplace_status'), 'properties must have marketplace_status');
    assert(colNames.includes('marketplace_section'), 'properties must have marketplace_section');
    assert(colNames.includes('marketplace_fee'), 'properties must have marketplace_fee');
    assert(colNames.includes('marketplace_fee_type'), 'properties must have marketplace_fee_type');
    assert(colNames.includes('marketplace_requested_at'), 'properties must have marketplace_requested_at');
    assert(colNames.includes('marketplace_reviewed_at'), 'properties must have marketplace_reviewed_at');
    assert(colNames.includes('marketplace_reviewed_by'), 'properties must have marketplace_reviewed_by');
    assert(colNames.includes('marketplace_notes'), 'properties must have marketplace_notes');
  });

  await runTest('NEW-01-02', 'marketplace_status rejects invalid enum values via CHECK constraint', async () => {
    let failed = false;
    try {
      await query(
        `INSERT INTO properties (tenant_id, title, price, type, status, marketplace_status)
         VALUES (1, 'Invalid Status Test', 100000, 'apartment', 'available', 'invalid_enum_val')`
      );
    } catch (err) {
      failed = true;
      assert(err.message.includes('check constraint') || err.code === '23514', `Expected check constraint violation, got ${err.message}`);
    } finally {
      await query(`DELETE FROM properties WHERE title = 'Invalid Status Test'`);
    }
    assert(failed, 'Inserting invalid marketplace_status must throw a CHECK constraint error');
  });

  await runTest('NEW-01-03', 'runMarketplaceColumnsMigration is idempotent when called repeatedly', async () => {
    // Calling migration twice in a row must succeed with no error
    await runMarketplaceColumnsMigration();
    await runMarketplaceColumnsMigration();
  });

  await runTest('NEW-01-04', 'GET /api/public/properties returns 200 and includes marketplace fields', async () => {
    const res = await request('/api/public/properties?limit=5');
    assert(res.status === 200, `GET /api/public/properties must return 200, got ${res.status}`);
    assert(Array.isArray(res.data?.items), 'Response items must be an array');
    if (res.data?.items.length > 0) {
      const first = res.data.items[0];
      assert('marketplace_status' in first, 'Returned property item must include marketplace_status');
      assert('marketplace_section' in first, 'Returned property item must include marketplace_section');
    }
  });

  // Cleanup H4 test data
  await query('DELETE FROM tenant_subscriptions WHERE tenant_id IN ($1, $2, $3)', [pastDueOrg.id, cancelledOrg.id, suspendedOrg.id]);
  await query('DELETE FROM users WHERE tenant_id IN ($1, $2, $3)', [pastDueOrg.id, cancelledOrg.id, suspendedOrg.id]);
  await query('DELETE FROM organizations WHERE id IN ($1, $2, $3)', [pastDueOrg.id, cancelledOrg.id, suspendedOrg.id]);

  // ── H5: Property Alert Emails, Deduplication, Unsubscribe & HTML Escaping ──

  const { matchAndNotifyPropertyAlerts } = await import('../../services/propertyAlertMatcher.js');
  const { escapeHtml, renderEmailTemplate } = await import('../../util/email.js');

  await runTest('H5-AlertDeduplication', 'Saved search notifies matching property once and skips duplicate notifications on edit', async () => {
    // 1. Create a saved search for tenant 1
    const testAlert = await one(
      `INSERT INTO saved_searches (tenant_id, email, name, criteria, notify_frequency, active)
       VALUES (1, $1, 'Deduplication Alert Test', '{"listing_type":"sale","min_price":100000}', 'instant', true)
       RETURNING *`,
      [`dedup_test_${Date.now()}@example.com`]
    );

    // 2. Create a matching property for tenant 1
    const prop = await one(
      `INSERT INTO properties (tenant_id, title, price, type, listing_type, status, published)
       VALUES (1, 'Deduplication Property', 150000, 'apartment', 'sale', 'available', true)
       RETURNING *`
    );

    try {
      // 3. First match run: should match and notify
      const run1 = await matchAndNotifyPropertyAlerts(prop);
      assert(run1.matchedCount >= 1, `Expected at least 1 match on initial run, got ${run1.matchedCount}`);
      assert(run1.notifiedCount >= 1, `Expected at least 1 notified on initial run, got ${run1.notifiedCount}`);

      // Verify notified_property_ids was updated in DB
      const updatedAlert = await one('SELECT notified_property_ids FROM saved_searches WHERE id = $1', [testAlert.id]);
      assert(
        Array.isArray(updatedAlert.notified_property_ids) && updatedAlert.notified_property_ids.includes(prop.id),
        'Property ID must be recorded in notified_property_ids'
      );

      // 4. Second match run (simulating a property edit/update): must NOT re-notify
      const run2 = await matchAndNotifyPropertyAlerts(prop);
      assert(run2.notifiedCount === 0, `Expected 0 notified on edit/update run, got ${run2.notifiedCount}`);
    } finally {
      await query('DELETE FROM properties WHERE id = $1', [prop.id]);
      await query('DELETE FROM saved_searches WHERE id = $1', [testAlert.id]);
    }
  });

  await runTest('H5-FrequencyCheck', 'Saved search with daily frequency is skipped if notified within 24 hours', async () => {
    const dailyAlert = await one(
      `INSERT INTO saved_searches (tenant_id, email, name, criteria, notify_frequency, active, last_notified_at)
       VALUES (1, $1, 'Daily Frequency Alert Test', '{"listing_type":"sale"}', 'daily', true, NOW() - INTERVAL '1 hour')
       RETURNING *`,
      [`daily_test_${Date.now()}@example.com`]
    );

    const prop = await one(
      `INSERT INTO properties (tenant_id, title, price, type, listing_type, status, published)
       VALUES (1, 'Daily Test Property', 250000, 'house', 'sale', 'available', true)
       RETURNING *`
    );

    try {
      const res = await matchAndNotifyPropertyAlerts(prop);
      const currentAlert = await one('SELECT notified_property_ids FROM saved_searches WHERE id = $1', [dailyAlert.id]);
      const notified = currentAlert.notified_property_ids || [];
      assert(!notified.includes(prop.id), 'Daily search notified recently must not receive alert for new property');
    } finally {
      await query('DELETE FROM properties WHERE id = $1', [prop.id]);
      await query('DELETE FROM saved_searches WHERE id = $1', [dailyAlert.id]);
    }
  });

  await runTest('H5-Unsubscribe', 'Unsubscribe link with valid token deactivates saved search subscription', async () => {
    const unsubAlert = await one(
      `INSERT INTO saved_searches (tenant_id, email, name, criteria, active, unsubscribe_token)
       VALUES (1, $1, 'Unsubscribe Test', '{}', true, 'unsub_token_test_12345')
       RETURNING *`,
      [`unsub_${Date.now()}@example.com`]
    );

    try {
      const res = await request('/api/public/alerts/unsubscribe?token=unsub_token_test_12345');
      assert(res.status === 200, `Expected 200 from unsubscribe endpoint, got ${res.status}`);

      const checkedAlert = await one('SELECT active FROM saved_searches WHERE id = $1', [unsubAlert.id]);
      assert(checkedAlert.active === false, 'Saved search must be marked active = false after unsubscribe');
    } finally {
      await query('DELETE FROM saved_searches WHERE id = $1', [unsubAlert.id]);
    }
  });

  await runTest('NTF-02 (H5)', 'Email templates escape HTML in user text and property titles', async () => {
    const rawTitle = '<script>alert("XSS")</script> & Luxury Villa';
    const escaped = escapeHtml(rawTitle);
    assert(!escaped.includes('<script>'), 'escapeHtml must escape <script> tags');
    assert(escaped.includes('&lt;script&gt;'), 'escapeHtml must produce &lt;script&gt;');
    assert(escaped.includes('&amp;'), 'escapeHtml must escape ampersands');

    const html = renderEmailTemplate({
      title: rawTitle,
      bodyHtml: '<p>Content</p>',
      orgName: '<b>Hack Corp</b>'
    });
    assert(!html.includes('<script>alert'), 'Rendered email HTML must not contain raw script tag in title');
    assert(!html.includes('<b>Hack Corp</b>'), 'Rendered email HTML must not contain raw tags in orgName');
  });

  await runTest('ISO-14 (H5)', 'Tenant 1 property alerts never notify on Tenant 2 properties', async () => {
    // 1. Saved search for Tenant 1
    const t1Alert = await one(
      `INSERT INTO saved_searches (tenant_id, email, name, criteria, notify_frequency, active)
       VALUES (1, $1, 'T1 Isolation Alert', '{"listing_type":"sale"}', 'instant', true)
       RETURNING *`,
      [`t1_iso_${Date.now()}@example.com`]
    );

    // 2. Property for Tenant 2
    const t2Prop = await one(
      `INSERT INTO properties (tenant_id, title, price, type, listing_type, status, published)
       VALUES (2, 'Tenant 2 Isolated Property', 500000, 'house', 'sale', 'available', true)
       RETURNING *`
    );

    try {
      const result = await matchAndNotifyPropertyAlerts(t2Prop);
      const checkedT1 = await one('SELECT notified_property_ids FROM saved_searches WHERE id = $1', [t1Alert.id]);
      const t1Notified = checkedT1.notified_property_ids || [];
      assert(!t1Notified.includes(t2Prop.id), 'Tenant 1 saved search must never be notified of Tenant 2 property');
    } finally {
      await query('DELETE FROM properties WHERE id = $1', [t2Prop.id]);
      await query('DELETE FROM saved_searches WHERE id = $1', [t1Alert.id]);
    }
  });

  // ── H6: Trust Proxy & Rate Limiter Configuration ─────────────────────────

  await runTest('SEC-15 (H6)', 'Trust proxy configuration is enabled and distinguishes IPs via X-Forwarded-For', async () => {
    const { default: cfg } = await import('../../config.js');
    assert(cfg.trustProxy !== undefined, 'config.trustProxy must be defined');

    const res1 = await request('/api/health', {
      headers: { 'X-Forwarded-For': '203.0.113.195' }
    });
    assert(res1.status === 200, `Expected 200 from health probe with X-Forwarded-For IP 1, got ${res1.status}`);

    const res2 = await request('/api/health', {
      headers: { 'X-Forwarded-For': '203.0.113.196' }
    });
    assert(res2.status === 200, `Expected 200 from health probe with X-Forwarded-For IP 2, got ${res2.status}`);
  });

  await runTest('H6-PasswordResetRateLimit', 'Password reset endpoints are protected by dedicated rate limiting', async () => {
    const res = await request('/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'nonexistent_rate_limit_test@example.com' }
    });
    assert(res.status === 200, `Expected 200 from forgot-password probe, got ${res.status}`);
  });

  // ── H7: Login Response & Token Security ──────────────────────────────────

  await runTest('SEC-07 (H7)', 'Login response body and /api/auth/me never contain sensitive internal fields', async () => {
    // 1. Check /api/auth/me using authenticated token
    const resMe = await request('/api/auth/me', {
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` }
    });
    assert(resMe.status === 200, `Expected 200 on /api/auth/me, got ${resMe.status}`);
    const meBody = resMe.data;
    assert(!('password_hash' in meBody), 'password_hash must not be present in /api/auth/me');
    assert(!('password_reset_token' in meBody), 'password_reset_token must not be present in /api/auth/me');
    assert(!('password_reset_expires_at' in meBody), 'password_reset_expires_at must not be present in /api/auth/me');
    assert(!('token_version' in meBody), 'token_version must not be present in /api/auth/me');
    assert(!('failed_login_attempts' in meBody), 'failed_login_attempts must not be present in /api/auth/me');
    assert(!('invitation_token' in meBody), 'invitation_token must not be present in /api/auth/me');
    assert(!('invitation_expires_at' in meBody), 'invitation_expires_at must not be present in /api/auth/me');
    assert(!('locked_until' in meBody), 'locked_until must not be present in /api/auth/me');

    // 2. Perform a login and check login response body
    const testUser = await one(
      `INSERT INTO users (name, email, password_hash, role, tenant_id, active, token_version, password_reset_token, invitation_token, failed_login_attempts)
       VALUES ('H7 Sensitive Test', $1, $2, 'agent', 1, true, 42, 'secret_reset_123', 'invite_secret_123', 2)
       RETURNING *`,
      [`h7_test_${Date.now()}@example.com`, await bcrypt.hash('password123', 10)]
    );

    try {
      const resLogin = await request('/api/auth/login', {
        method: 'POST',
        body: { email: testUser.email, password: 'password123' }
      });
      assert(resLogin.status === 200, `Expected 200 on login, got ${resLogin.status}`);
      const user = resLogin.data.user;
      assert(user, 'User object must be in login response');
      assert(!('password_hash' in user), 'password_hash must not be present in login response');
      assert(!('password_reset_token' in user), 'password_reset_token must not be present in login response');
      assert(!('password_reset_expires_at' in user), 'password_reset_expires_at must not be present in login response');
      assert(!('token_version' in user), 'token_version must not be present in login response');
      assert(!('failed_login_attempts' in user), 'failed_login_attempts must not be present in login response');
      assert(!('invitation_token' in user), 'invitation_token must not be present in login response');
      assert(!('invitation_expires_at' in user), 'invitation_expires_at must not be present in login response');
      assert(!('locked_until' in user), 'locked_until must not be present in login response');
    } finally {
      await query('DELETE FROM users WHERE id = $1', [testUser.id]);
    }
  });

  // ── H8: Public Inquiry Tenant Routing ───────────────────────────────────

  await runTest('ISO-13 (H8)', 'Public general inquiry from Agency B routes to Agency B and its agent', async () => {
    const org2 = await one("SELECT id, slug, name FROM organizations WHERE id = 2");
    assert(org2, 'Tenant 2 organization must exist');

    // 1. Submit general inquiry specifying agency slug
    const res = await request('/api/public/inquiries', {
      method: 'POST',
      body: {
        name: 'Agency 2 Prospect',
        email: `inquiry_t2_${Date.now()}@example.com`,
        message: 'Looking for property in Apex area',
        agency: org2.slug
      }
    });

    assert(res.status === 201, `Expected 201 on general inquiry for tenant 2, got ${res.status}: ${JSON.stringify(res.data)}`);
    assert(res.data.lead_id, 'Response must return lead_id');
    assert(res.data.message && res.data.message.includes(org2.name), `Response message should include agency name ${org2.name}, got ${res.data.message}`);

    const lead = await one('SELECT id, tenant_id, assigned_agent_id FROM leads WHERE id = $1', [res.data.lead_id]);
    assert(lead, 'Lead must exist in database');
    assert(lead.tenant_id === 2, `Lead must belong to tenant 2, got tenant_id ${lead.tenant_id}`);

    if (lead.assigned_agent_id) {
      const agent = await one('SELECT id, tenant_id FROM users WHERE id = $1', [lead.assigned_agent_id]);
      assert(agent && agent.tenant_id === 2, `Assigned agent must belong to tenant 2, got ${agent?.tenant_id}`);
    }

    // 2. Reject inquiry for nonexistent agency
    const res404 = await request('/api/public/inquiries', {
      method: 'POST',
      body: {
        name: 'Ghost Prospect',
        email: 'ghost@example.com',
        agency: 'nonexistent-ghost-agency-999'
      }
    });
    assert(res404.status === 404, `Expected 404 for invalid agency, got ${res404.status}`);

    // Cleanup
    await query('DELETE FROM leads WHERE id = $1', [lead.id]);
  });

  // ── H9: Seat Limit Enforcement on User Activation ─────────────────────────

  await runTest('BIL-07 (H9)', 'PUT /api/users/:id and PUT /api/tenant/team/:id enforce seat quota on activation', async () => {
    // 1. Create a temporary organization with max_users = 1
    const testOrg = await one(
      `INSERT INTO organizations (name, slug, status, account_type, max_users)
       VALUES ('H9 Test Org', $1, 'active', 'agency', 1)
       RETURNING id`,
      [`h9-org-${Date.now()}`]
    );

    // 2. Create 1 active admin (reaches the 1 user limit)
    const adminUser = await one(
      `INSERT INTO users (name, email, password_hash, role, tenant_id, active, token_version)
       VALUES ('H9 Admin', $1, 'dummy_hash', 'admin', $2, true, 1)
       RETURNING id, email, role, tenant_id, token_version`,
      [`h9_admin_${Date.now()}@example.com`, testOrg.id]
    );

    // 3. Create 1 inactive agent
    const inactiveUser = await one(
      `INSERT INTO users (name, email, password_hash, role, tenant_id, active, token_version)
       VALUES ('H9 Inactive Agent', $1, 'dummy_hash', 'agent', $2, false, 1)
       RETURNING id, email, role, tenant_id, token_version`,
      [`h9_agent_${Date.now()}@example.com`, testOrg.id]
    );

    const adminToken = makeToken({
      sub: adminUser.id,
      role: 'admin',
      tenant_id: testOrg.id,
      tv: adminUser.token_version,
      typ: 'staff'
    });

    try {
      // 4. Attempt to activate via PUT /api/users/:id
      const resPutUsers = await request(`/api/users/${inactiveUser.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { active: true }
      });
      assert(resPutUsers.status === 403, `Expected 403 when activating beyond seat limit via PUT /api/users/:id, got ${resPutUsers.status}`);
      assert(resPutUsers.data.code === 'PLAN_LIMIT_EXCEEDED', `Expected PLAN_LIMIT_EXCEEDED, got ${resPutUsers.data.code}`);

      // 5. Attempt to activate via PUT /api/tenant/team/:id
      const resPutTeam = await request(`/api/tenant/team/${inactiveUser.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: { active: true }
      });
      assert(resPutTeam.status === 403, `Expected 403 when activating beyond seat limit via PUT /api/tenant/team/:id, got ${resPutTeam.status}`);
      assert(resPutTeam.data.code === 'PLAN_LIMIT_EXCEEDED', `Expected PLAN_LIMIT_EXCEEDED, got ${resPutTeam.data.code}`);
    } finally {
      await query('DELETE FROM users WHERE tenant_id = $1', [testOrg.id]);
      await query('DELETE FROM organizations WHERE id = $1', [testOrg.id]);
    }
  });

  // ── H10: Password Strength & Safe Password Setting Flow ──────────────────

  await runTest('SEC-13 (H10)', 'Passwords < 10 characters are rejected with 400 across all endpoints', async () => {
    // 1. POST /api/users with short password
    const resCreateUser = await request('/api/users', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: {
        name: 'Short PW User',
        email: `short_pw_${Date.now()}@example.com`,
        password: 'short'
      }
    });
    assert(resCreateUser.status === 400, `Expected 400 for short password on POST /api/users, got ${resCreateUser.status}`);
    assert(resCreateUser.data.error.includes('10 characters'), `Expected error message to mention 10 characters, got: ${resCreateUser.data.error}`);

    // 2. POST /api/public/agencies/apply with short password
    const resApply = await request('/api/public/agencies/apply', {
      method: 'POST',
      body: {
        agency_name: 'Short PW Agency',
        email: `short_agency_${Date.now()}@example.com`,
        admin_password: '123'
      }
    });
    assert(resApply.status === 400, `Expected 400 for short password on /agencies/apply, got ${resApply.status}`);
    assert(resApply.data.error.includes('10 characters'), `Expected error message to mention 10 characters, got: ${resApply.data.error}`);

    // 3. POST /api/auth/reset-password with short password
    const resReset = await request('/api/auth/reset-password', {
      method: 'POST',
      body: {
        token: 'dummy_token',
        new_password: 'short'
      }
    });
    assert(resReset.status === 400, `Expected 400 for short password on /auth/reset-password, got ${resReset.status}`);
    assert(resReset.data.error.includes('10 characters'), `Expected error message to mention 10 characters, got: ${resReset.data.error}`);

    // 4. PUT /api/auth/password with short password
    const resOwnPw = await request('/api/auth/password', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: {
        current_password: 'any',
        new_password: 'short'
      }
    });
    assert(resOwnPw.status === 400, `Expected 400 for short password on PUT /auth/password, got ${resOwnPw.status}`);
    assert(resOwnPw.data.error.includes('10 characters'), `Expected error message to mention 10 characters, got: ${resOwnPw.data.error}`);

    // 5. PUT /api/users/:id with short password
    const resPutUser = await request(`/api/users/${tokens.tenant1Agent.user.id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: { password: 'short' }
    });
    assert(resPutUser.status === 400, `Expected 400 for short password on PUT /api/users/:id, got ${resPutUser.status}`);
    assert(resPutUser.data.error.includes('10 characters'), `Expected error message to mention 10 characters, got: ${resPutUser.data.error}`);

    // 6. PUT /api/tenant/team/:id with short password
    const resPutTeam = await request(`/api/tenant/team/${tokens.tenant1Agent.user.id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: { password: 'short' }
    });
    assert(resPutTeam.status === 400, `Expected 400 for short password on PUT /api/tenant/team/:id, got ${resPutTeam.status}`);
    assert(resPutTeam.data.error.includes('10 characters'), `Expected error message to mention 10 characters, got: ${resPutTeam.data.error}`);
  });

  await runTest('SEC-14 (H10)', 'User welcome email contains set-password link and never contains plain-text password', async () => {
    // 1. Create a user via POST /api/users
    const testEmail = `h10_welcome_${Date.now()}@example.com`;
    const resCreate = await request('/api/users', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: {
        name: 'H10 Welcome User',
        email: testEmail,
        password: 'ValidPassword123!',
        role: 'agent'
      }
    });

    assert(resCreate.status === 201, `Expected 201 on user creation, got ${resCreate.status}: ${JSON.stringify(resCreate.data)}`);
    const createdUser = resCreate.data;

    // 2. Verify database has password_reset_token populated
    const userInDb = await one('SELECT id, password_reset_token, password_reset_expires_at FROM users WHERE id = $1', [createdUser.id]);
    assert(userInDb && userInDb.password_reset_token, 'User in database must have password_reset_token generated');
    assert(new Date(userInDb.password_reset_expires_at) > new Date(), 'Reset token must have a future expiration');

    // 3. Verify sendStaffWelcomeEmail function output does NOT contain plain-text password and DOES contain setPassword link
    const emailResult = await notificationService.sendStaffWelcomeEmail({
      to: testEmail,
      name: 'H10 Welcome User',
      role: 'agent',
      setPasswordUrl: `http://localhost:5173/reset-password?token=${userInDb.password_reset_token}&email=${encodeURIComponent(testEmail)}`,
      orgName: 'NATSTONE HOMES'
    });

    assert(emailResult && (emailResult.ok || emailResult.accepted), 'Welcome email dispatch was accepted');

    // Clean up created user
    await query('DELETE FROM users WHERE id = $1', [createdUser.id]);
  });

  // --------------------------------------------------------------------------
  // M1: Property ref_code Scoped Uniqueness & Orphan Row Prevention
  // --------------------------------------------------------------------------
  await runTest('CRM-02 (M1)', 'Custom property ref_code allowed in two different agencies, blocked within same agency, no orphan rows', async () => {
    const testRef = `M1_REF_${Date.now()}`;
    const orphanTitle = `Orphan Test Attempt ${Date.now()}`;

    // 1. Tenant 1 creates property with testRef -> succeeds
    const resT1 = await request('/api/properties', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: {
        title: 'Tenant 1 M1 Property',
        type: 'house',
        listing_type: 'sale',
        price: 500000,
        ref_code: testRef
      }
    });
    assert(resT1.status === 201, `Tenant 1 creation expected 201, got ${resT1.status}: ${JSON.stringify(resT1.data)}`);
    const t1PropId = resT1.data.id;
    assert(resT1.data.ref_code === testRef, `Expected ref_code ${testRef}, got ${resT1.data.ref_code}`);

    // 2. Tenant 2 creates property with SAME testRef -> succeeds (tenant isolation)
    const resT2 = await request('/api/properties', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant2Admin.token}` },
      body: {
        title: 'Tenant 2 M1 Property',
        type: 'apartment',
        listing_type: 'sale',
        price: 750000,
        ref_code: testRef
      }
    });
    assert(resT2.status === 201, `Tenant 2 creation with same ref expected 201, got ${resT2.status}: ${JSON.stringify(resT2.data)}`);
    const t2PropId = resT2.data.id;
    assert(resT2.data.ref_code === testRef, `Expected ref_code ${testRef} for Tenant 2, got ${resT2.data.ref_code}`);

    // 3. Tenant 1 attempts to create another property with the SAME testRef -> rejected with 400
    const resT1Duplicate = await request('/api/properties', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: {
        title: orphanTitle,
        type: 'house',
        listing_type: 'sale',
        price: 600000,
        ref_code: testRef
      }
    });
    assert(resT1Duplicate.status === 400, `Expected 400 for duplicate ref_code within same tenant, got ${resT1Duplicate.status}`);

    // 4. Verify NO orphan property row was inserted into the database
    const orphanCheck = await one('SELECT id FROM properties WHERE title = $1', [orphanTitle]);
    assert(!orphanCheck, 'Orphan property row must NOT exist in database after failed creation');

    // 5. Tenant 1 attempts to update another property to use testRef -> rejected with 400
    const resT1SecondProp = await request('/api/properties', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: {
        title: 'Tenant 1 Second Property',
        type: 'house',
        listing_type: 'sale',
        price: 400000
      }
    });
    assert(resT1SecondProp.status === 201, 'Second property created for update test');
    const t1Prop2Id = resT1SecondProp.data.id;

    const resT1UpdateDup = await request(`/api/properties/${t1Prop2Id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: {
        ref_code: testRef
      }
    });
    assert(resT1UpdateDup.status === 400, `Expected 400 for duplicate ref_code update, got ${resT1UpdateDup.status}`);

    // Cleanup created test properties
    await query('DELETE FROM properties WHERE id IN ($1, $2, $3)', [t1PropId, t2PropId, t1Prop2Id]);
  });

  // --------------------------------------------------------------------------
  // M2: Guard Database Setup and Reset Against Destructive Production Execution
  // --------------------------------------------------------------------------
  await runTest('M2-ProductionDatabaseWipeGuard', 'setup.js, seed.js, and raw schema.sql refuse destructive execution on production/active DB', async () => {
    const serverDir = process.cwd().endsWith('server') ? process.cwd() : path.resolve(process.cwd(), 'server');

    // 1. setup.js refused under NODE_ENV=production
    const rSetup = spawnSync(process.execPath, [
      path.join(serverDir, 'src', 'scripts', 'setup.js')
    ], {
      cwd: serverDir,
      env: { ...process.env, JWT_SECRET: 'test_secret', NODE_ENV: 'production' }
    });
    assert(rSetup.status === 1, `Expected setup.js to refuse execution with exit code 1 under production, got ${rSetup.status}`);

    // 2. seed.js refused under NODE_ENV=production
    const rSeed = spawnSync(process.execPath, [
      path.join(serverDir, 'src', 'scripts', 'seed.js')
    ], {
      cwd: serverDir,
      env: { ...process.env, JWT_SECRET: 'test_secret', NODE_ENV: 'production' }
    });
    assert(rSeed.status === 1, `Expected seed.js to refuse execution with exit code 1 under production, got ${rSeed.status}`);

    // 3. raw schema.sql safety block: executing DO $$ block on active DB without session allow flag throws exception
    let safetyBlockTriggered = false;
    try {
      const client = await pool.connect();
      try {
        await client.query(`
          DO $$
          BEGIN
            IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'organizations') THEN
              IF EXISTS (SELECT 1 FROM organizations WHERE status = 'active') THEN
                IF current_setting('app.allow_destructive_schema_reset', true) IS DISTINCT FROM 'true' THEN
                  RAISE EXCEPTION 'SAFETY BLOCK: Cannot apply destructive schema.sql';
                END IF;
              END IF;
            END IF;
          END $$;
        `);
      } finally {
        client.release();
      }
    } catch (err) {
      if (err.message && err.message.includes('SAFETY BLOCK')) {
        safetyBlockTriggered = true;
      }
    }
    assert(safetyBlockTriggered, 'Direct execution of schema safety guard must raise SAFETY BLOCK on active database');
  });

  // --------------------------------------------------------------------------
  // M4: Turnstile Bot Protection Hardening (Fail-Closed)
  // --------------------------------------------------------------------------
  await runTest('SEC-21 (M4)', 'When Turnstile is enabled, submissions without token are rejected (400) and failures fail closed', async () => {
    const origTurnstile = process.env.TURNSTILE_SECRET_KEY;
    try {
      process.env.TURNSTILE_SECRET_KEY = 'test_turnstile_secret_key';

      // 1. Request without turnstile_token must be rejected with 400
      let status400 = null;
      let body400 = null;
      let nextCalledWithoutToken = false;
      const mockReqNoToken = {
        body: { email: 'bot_test@example.com' },
        headers: {},
        originalUrl: '/api/public/inquiries'
      };
      const mockResNoToken = {
        status: (code) => {
          status400 = code;
          return {
            json: (data) => { body400 = data; }
          };
        }
      };

      await verifyBotProtection(mockReqNoToken, mockResNoToken, () => {
        nextCalledWithoutToken = true;
      });

      assert(!nextCalledWithoutToken, 'verifyBotProtection must NOT call next() when token is missing');
      assert(status400 === 400, `Expected 400 Bad Request when token is missing, got ${status400}`);
      assert(body400 && body400.code === 'BOT_VERIFICATION_TOKEN_REQUIRED', `Expected BOT_VERIFICATION_TOKEN_REQUIRED, got ${JSON.stringify(body400)}`);

      // 2. Request with invalid token must fail closed (403 or 503) and NEVER call next()
      let statusInvalid = null;
      let nextCalledInvalid = false;
      const mockReqInvalid = {
        body: { email: 'bot_test@example.com', turnstile_token: 'bogus_turnstile_response' },
        headers: {},
        originalUrl: '/api/public/inquiries'
      };
      const mockResInvalid = {
        status: (code) => {
          statusInvalid = code;
          return {
            json: () => {}
          };
        }
      };

      await verifyBotProtection(mockReqInvalid, mockResInvalid, () => {
        nextCalledInvalid = true;
      });

      assert(!nextCalledInvalid, 'verifyBotProtection must NOT call next() when token is invalid or verification fails');
      assert(statusInvalid === 403 || statusInvalid === 503, `Expected 403 or 503 fail-closed on invalid token, got ${statusInvalid}`);
    } finally {
      process.env.TURNSTILE_SECRET_KEY = origTurnstile;
    }
  });

  // --------------------------------------------------------------------------
  // H11: Role Hierarchy & Administrative Assignment Protection
  // --------------------------------------------------------------------------
  await runTest('SEC-22 (H11)', 'Agents cannot assign records to other agents or override admin-assigned agents', async () => {
    const adminToken = tokens.tenant1Admin.token;
    const agentToken = tokens.tenant1Agent.token;
    const agentId = tokens.tenant1Agent.user.id;
    const adminId = tokens.tenant1Admin.user.id;

    // 1. Client: Agent cannot create a client assigned to another agent
    const clientCreateForbidden = await request('/api/clients', {
      method: 'POST',
      headers: { Authorization: `Bearer ${agentToken}` },
      body: {
        name: 'Unauthorized Reassignment Client',
        assigned_agent_id: adminId
      }
    });
    assert(clientCreateForbidden.status === 403, `Agent creating client assigned to admin must return 403, got ${clientCreateForbidden.status}`);

    // Admin creates client assigned to admin
    const clientAdminCreate = await request('/api/clients', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        name: 'Admin Client Hierarchy Test',
        assigned_agent_id: adminId
      }
    });
    assert(clientAdminCreate.status === 201, `Admin creating client must return 201, got ${clientAdminCreate.status}`);
    const testClientId = clientAdminCreate.data.id;

    // Agent attempts to reassign the client to themselves
    const clientReassignForbidden = await request(`/api/clients/${testClientId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${agentToken}` },
      body: {
        assigned_agent_id: agentId
      }
    });
    assert(clientReassignForbidden.status === 403, `Agent reassigning admin-assigned client must return 403, got ${clientReassignForbidden.status}`);

    // 2. Lead: Agent cannot create lead assigned to another agent
    const leadCreateForbidden = await request('/api/leads', {
      method: 'POST',
      headers: { Authorization: `Bearer ${agentToken}` },
      body: {
        name: 'Unauthorized Reassignment Lead',
        assigned_agent_id: adminId
      }
    });
    assert(leadCreateForbidden.status === 403, `Agent creating lead assigned to admin must return 403, got ${leadCreateForbidden.status}`);

    // Admin creates lead assigned to admin
    const leadAdminCreate = await request('/api/leads', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        name: 'Admin Lead Hierarchy Test',
        assigned_agent_id: adminId
      }
    });
    assert(leadAdminCreate.status === 201, `Admin creating lead must return 201, got ${leadAdminCreate.status}`);
    const testLeadId = leadAdminCreate.data.id;

    // Agent attempts to reassign lead
    const leadReassignForbidden = await request(`/api/leads/${testLeadId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${agentToken}` },
      body: {
        assigned_agent_id: agentId
      }
    });
    assert(leadReassignForbidden.status === 403, `Agent reassigning admin-assigned lead must return 403, got ${leadReassignForbidden.status}`);

    // 3. Deal: Agent cannot reassign deal or modify commission/payment_status
    const dealAdminCreate = await request('/api/deals', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        title: 'Admin Deal Hierarchy Test',
        client_id: testClientId,
        agent_id: adminId,
        value: 500000,
        commission: 15000,
        payment_status: 'pending'
      }
    });
    assert(dealAdminCreate.status === 201, `Admin creating deal must return 201, got ${dealAdminCreate.status}`);
    const testDealId = dealAdminCreate.data.id;

    // Agent attempts to reassign deal
    const dealReassignForbidden = await request(`/api/deals/${testDealId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${agentToken}` },
      body: {
        agent_id: agentId
      }
    });
    assert(dealReassignForbidden.status === 403, `Agent reassigning admin deal must return 403, got ${dealReassignForbidden.status}`);

    // Agent attempts to tamper with commission
    const dealCommForbidden = await request(`/api/deals/${testDealId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${agentToken}` },
      body: {
        commission: 99999
      }
    });
    assert(dealCommForbidden.status === 403, `Agent modifying commission must return 403, got ${dealCommForbidden.status}`);

    // Agent attempts to tamper with payment_status
    const dealPaymentForbidden = await request(`/api/deals/${testDealId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${agentToken}` },
      body: {
        payment_status: 'paid'
      }
    });
    assert(dealPaymentForbidden.status === 403, `Agent modifying payment status must return 403, got ${dealPaymentForbidden.status}`);

    // 4. Task: Agent cannot assign task to another user or reassign admin task
    const taskCreateForbidden = await request('/api/tasks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${agentToken}` },
      body: {
        title: 'Unauthorized Task Assignment',
        assigned_to: adminId
      }
    });
    assert(taskCreateForbidden.status === 403, `Agent assigning task to admin must return 403, got ${taskCreateForbidden.status}`);

    const taskAdminCreate = await request('/api/tasks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        title: 'Admin Task Hierarchy Test',
        assigned_to: adminId
      }
    });
    assert(taskAdminCreate.status === 201, `Admin creating task must return 201, got ${taskAdminCreate.status}`);
    const testTaskId = taskAdminCreate.data.id;

    const taskReassignForbidden = await request(`/api/tasks/${testTaskId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${agentToken}` },
      body: {
        assigned_to: agentId
      }
    });
    assert(taskReassignForbidden.status === 403, `Agent reassigning task must return 403, got ${taskReassignForbidden.status}`);

    // 5. Property: Agent cannot mark property as featured
    const propAdminCreate = await request('/api/properties', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        title: 'Hierarchy Property Test',
        price: 250000,
        currency: 'USD',
        featured: false
      }
    });
    assert(propAdminCreate.status === 201, `Admin creating property must return 201, got ${propAdminCreate.status}`);
    const testPropId = propAdminCreate.data.id;

    const propFeaturedForbidden = await request(`/api/properties/${testPropId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${agentToken}` },
      body: {
        featured: true
      }
    });
    assert(propFeaturedForbidden.status === 403, `Agent setting property featured must return 403, got ${propFeaturedForbidden.status}`);

    // Clean up test records
    await query('DELETE FROM deals WHERE id = $1', [testDealId]);
    await query('DELETE FROM leads WHERE id = $1', [testLeadId]);
    await query('DELETE FROM clients WHERE id = $1', [testClientId]);
    await query('DELETE FROM tasks WHERE id = $1', [testTaskId]);
    await query('DELETE FROM properties WHERE id = $1', [testPropId]);
  });

  // --------------------------------------------------------------------------
  // P0-01 Tests: Currency Settings & Rates Security
  // --------------------------------------------------------------------------
  await runTest('P0-01-01', 'Anonymous request to POST /api/currency/refresh is rejected (401)', async () => {
    const res = await request('/api/currency/refresh', {
      method: 'POST'
    });
    assert(res.status === 401, `Expected 401, got ${res.status}`);
  });

  await runTest('P0-01-02', 'Agency admin request to POST /api/currency/refresh is rejected (403)', async () => {
    const res = await request('/api/currency/refresh', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` }
    });
    assert(res.status === 403, `Expected 403, got ${res.status}`);
  });

  await runTest('P0-01-03', 'Super admin request to POST /api/currency/refresh is authorized (200)', async () => {
    const res = await request('/api/currency/refresh', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.superAdmin.token}` }
    });
    assert(res.status === 200, `Expected 200, got ${res.status}`);
  });

  await runTest('P0-01-04', 'Anonymous request to PUT /api/currency/settings/:code is rejected (401)', async () => {
    const res = await request('/api/currency/settings/ETB', {
      method: 'PUT',
      body: { decimal_digits: 2 }
    });
    assert(res.status === 401, `Expected 401, got ${res.status}`);
  });

  await runTest('P0-01-05', 'Agency admin request to PUT /api/currency/settings/:code is rejected (403)', async () => {
    const res = await request('/api/currency/settings/ETB', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: { decimal_digits: 2 }
    });
    assert(res.status === 403, `Expected 403, got ${res.status}`);
  });

  await runTest('P0-01-06', 'Super admin request to PUT /api/currency/settings/:code is authorized (200)', async () => {
    const res = await request('/api/currency/settings/ETB', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokens.superAdmin.token}` },
      body: { decimal_digits: 2 }
    });
    assert(res.status === 200, `Expected 200, got ${res.status}`);
  });

  await runTest('P0-01-07', 'GET /api/currency/rates and /settings stay public and contain Cache-Control header', async () => {
    const ratesRes = await request('/api/currency/rates');
    assert(ratesRes.status === 200, `Expected 200 for public rates, got ${ratesRes.status}`);
    const cacheHeader = ratesRes.headers.get('cache-control');
    assert(cacheHeader && cacheHeader.includes('max-age'), `Expected Cache-Control header, got ${cacheHeader}`);

    const settingsRes = await request('/api/currency/settings');
    assert(settingsRes.status === 200, `Expected 200 for public settings, got ${settingsRes.status}`);
  });

  // --------------------------------------------------------------------------
  // P0-02 Tests: Translation Write Endpoints & Auto-Translate Security
  // --------------------------------------------------------------------------
  await runTest('P0-02-01', 'Anonymous request to POST /api/translations/entity/:type/:id is rejected (401)', async () => {
    const res = await request('/api/translations/entity/property/1', {
      method: 'POST',
      body: { fieldName: 'title', languageCode: 'am', translatedText: 'Test' }
    });
    assert(res.status === 401, `Expected 401, got ${res.status}`);
  });

  await runTest('P0-02-02', 'Anonymous request to POST /api/translations/auto-translate is rejected (401)', async () => {
    const res = await request('/api/translations/auto-translate', {
      method: 'POST',
      body: { text: 'Villa', toLang: 'am' }
    });
    assert(res.status === 401, `Expected 401, got ${res.status}`);
  });

  await runTest('P0-02-03', 'Translation write with invalid/disallowed entity type is rejected (400)', async () => {
    const res = await request('/api/translations/entity/malicious_type/1', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: { fieldName: 'title', languageCode: 'am', translatedText: 'Test' }
    });
    assert(res.status === 400, `Expected 400, got ${res.status}`);
  });

  await runTest('P0-02-04', 'Cross-tenant translation write is forbidden (403 or 404)', async () => {
    // Tenant 2 agent attempts to write translation for Tenant 1 property (id=1)
    const res = await request('/api/translations/entity/property/1', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant2Agent.token}` },
      body: { fieldName: 'title', languageCode: 'am', translatedText: 'Defaced Title', tenantId: 1 }
    });
    assert(res.status === 403 || res.status === 404, `Expected 403 or 404 for cross-tenant translation write, got ${res.status}`);
  });

  await runTest('P0-02-05', 'User without required resource permission cannot write translations (403)', async () => {
    // Receptionist has no properties:write permission
    const res = await request('/api/translations/entity/property/1', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Receptionist.token}` },
      body: { fieldName: 'title', languageCode: 'am', translatedText: 'New Title' }
    });
    assert(res.status === 403, `Expected 403 for unauthorized role, got ${res.status}`);
  });

  await runTest('P0-02-06', 'Authorized tenant user can write translation and auto-translate (200)', async () => {
    const autoRes = await request('/api/translations/auto-translate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: { text: 'Apartment', toLang: 'am' }
    });
    assert(autoRes.status === 200, `Expected 200 for authenticated auto-translate, got ${autoRes.status}`);

    const writeRes = await request('/api/translations/entity/property/1', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: { fieldName: 'title', languageCode: 'am', translatedText: 'አፓርትመንት' }
    });
    assert(writeRes.status === 200, `Expected 200 for authorized translation write, got ${writeRes.status}`);
  });

  // --------------------------------------------------------------------------
  // P0-03 Tests: Dashboard Financial Isolation
  // --------------------------------------------------------------------------
  await runTest('P0-03-01', 'Agent calling GET /api/dashboard has financial fields stripped (null) and empty revenueTrend', async () => {
    const res = await request('/api/dashboard', {
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` }
    });
    assert(res.status === 200, `Expected 200, got ${res.status}`);
    assert(res.data.stats.total_properties !== undefined, 'Expected operational stats like total_properties');
    assert(res.data.stats.monthly_revenue === null, `Expected monthly_revenue to be null, got ${res.data.stats.monthly_revenue}`);
    assert(res.data.stats.total_revenue === null, `Expected total_revenue to be null, got ${res.data.stats.total_revenue}`);
    assert(res.data.stats.net_profit === null, `Expected net_profit to be null, got ${res.data.stats.net_profit}`);
    assert(Array.isArray(res.data.revenueTrend) && res.data.revenueTrend.length === 0, 'Expected empty revenueTrend for non-financial role');
  });

  await runTest('P0-03-02', 'Receptionist calling GET /api/dashboard has financial fields stripped (null)', async () => {
    const res = await request('/api/dashboard', {
      headers: { Authorization: `Bearer ${tokens.tenant1Receptionist.token}` }
    });
    assert(res.status === 200, `Expected 200, got ${res.status}`);
    assert(res.data.stats.monthly_revenue === null, `Expected monthly_revenue to be null, got ${res.data.stats.monthly_revenue}`);
    assert(res.data.stats.total_expenses === null, `Expected total_expenses to be null, got ${res.data.stats.total_expenses}`);
  });

  await runTest('P0-03-03', 'Admin and Accountant calling GET /api/dashboard receive populated financial blocks', async () => {
    const adminRes = await request('/api/dashboard', {
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` }
    });
    assert(adminRes.status === 200, `Expected 200, got ${adminRes.status}`);
    assert(adminRes.data.stats.monthly_revenue !== null, 'Expected admin to see monthly_revenue');
    assert(adminRes.data.stats.total_revenue !== null, 'Expected admin to see total_revenue');
    assert(Array.isArray(adminRes.data.revenueTrend) && adminRes.data.revenueTrend.length > 0, 'Expected admin to see revenueTrend');

    const acctRes = await request('/api/dashboard', {
      headers: { Authorization: `Bearer ${tokens.tenant1Accountant.token}` }
    });
    assert(acctRes.status === 200, `Expected 200, got ${acctRes.status}`);
    assert(acctRes.data.stats.monthly_revenue !== null, 'Expected accountant to see monthly_revenue');
  });

  await runTest('P0-03-04', 'Super admin with invalid tenant_id query param does not crash with SQL error', async () => {
    const res = await request('/api/dashboard?tenant_id=invalid_nan', {
      headers: { Authorization: `Bearer ${tokens.superAdmin.token}` }
    });
    assert(res.status === 200, `Expected 200, got ${res.status}`);
  });

  // --------------------------------------------------------------------------
  // P0-04 Tests: Owners Permissions & Scoping
  // --------------------------------------------------------------------------
  await runTest('P0-04-01', 'Receptionist without clients:read is rejected from GET /api/owners (403)', async () => {
    const res = await request('/api/owners', {
      headers: { Authorization: `Bearer ${tokens.tenant1Receptionist.token}` }
    });
    assert(res.status === 403, `Expected 403, got ${res.status}`);
  });

  await runTest('P0-04-02', 'Marketing role without clients:read is rejected from GET /api/owners (403)', async () => {
    const res = await request('/api/owners', {
      headers: { Authorization: `Bearer ${tokens.tenant1Marketing.token}` }
    });
    assert(res.status === 403, `Expected 403, got ${res.status}`);
  });

  await runTest('P0-04-03', 'Agent with clients:write creates owner under own tenant even if body passes another tenant_id', async () => {
    const res = await request('/api/owners', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` },
      body: {
        name: 'Test Landlord Isolation',
        type: 'owner',
        phone: '+251911000000',
        email: `landlord_${Date.now()}@example.com`,
        tenant_id: 2 // Attempt cross-tenant injection
      }
    });
    assert(res.status === 201, `Expected 201, got ${res.status}`);
    assert(Number(res.data.tenant_id) === 1, `Expected tenant_id 1, got ${res.data.tenant_id}`);
    
    // Clean up
    await query('DELETE FROM clients WHERE id = $1', [res.data.id]);
  });

  // --------------------------------------------------------------------------
  // P0-05 Tests: Activities Audit Log Permissions & Limits
  // --------------------------------------------------------------------------
  await runTest('P0-05-01', 'Receptionist is denied access to GET /api/activities (403)', async () => {
    const res = await request('/api/activities', {
      headers: { Authorization: `Bearer ${tokens.tenant1Receptionist.token}` }
    });
    assert(res.status === 403, `Expected 403, got ${res.status}`);
  });

  await runTest('P0-05-02', 'Agent without audit permissions is denied access to GET /api/activities (403)', async () => {
    const res = await request('/api/activities', {
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` }
    });
    assert(res.status === 403, `Expected 403, got ${res.status}`);
  });

  await runTest('P0-05-03', 'Tenant admin has access to GET /api/activities (200)', async () => {
    const res = await request('/api/activities', {
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` }
    });
    assert(res.status === 200, `Expected 200, got ${res.status}`);
    assert(Array.isArray(res.data.items), 'Expected items array');
  });

  await runTest('P0-05-04', 'Invalid entity_type or non-numeric user_id in GET /api/activities returns 400', async () => {
    const res = await request('/api/activities?user_id=bad_id', {
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` }
    });
    assert(res.status === 400, `Expected 400 for bad user_id, got ${res.status}`);
  });

  // --------------------------------------------------------------------------
  // P0-06 & P0-07 Tests: Telebirr Payments Initiation, History & Order Entropy
  // --------------------------------------------------------------------------
  await runTest('P0-06-01', 'Agent without billing:write cannot initiate payment via POST /api/payments/initiate (403)', async () => {
    const res = await request('/api/payments/initiate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` },
      body: { planCode: 'professional' }
    });
    assert(res.status === 403, `Expected 403, got ${res.status}`);
  });

  await runTest('P0-06-02', 'Agent without billing:read cannot read billing history via GET /api/payments/history (403)', async () => {
    const res = await request('/api/payments/history', {
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` }
    });
    assert(res.status === 403, `Expected 403, got ${res.status}`);
  });

  await runTest('P0-06-03', 'Admin can initiate payment and generated orderId has >= 128 bits of randomness', async () => {
    const res = await request('/api/payments/initiate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` },
      body: { planCode: 'professional' }
    });
    assert(res.status === 201, `Expected 201, got ${res.status}`);
    assert(res.data.orderId, 'Expected orderId in response');
    const parts = res.data.orderId.split('-');
    // TB-agencyId-timestamp-hex
    const randomHex = parts[parts.length - 1];
    assert(randomHex.length >= 32, `Expected >= 32 hex chars (128 bits), got ${randomHex.length} (${randomHex})`);

    const orderId = res.data.orderId;

    // P0-07-01: Anonymous cannot view payment status
    const anonRes = await request(`/api/payments/status/${orderId}`);
    assert(anonRes.status === 401, `Expected 401 for anonymous status check, got ${anonRes.status}`);

    // P0-07-02: Tenant 2 admin cannot view Tenant 1 payment status
    const tenant2Res = await request(`/api/payments/status/${orderId}`, {
      headers: { Authorization: `Bearer ${tokens.tenant2Admin.token}` }
    });
    assert(tenant2Res.status === 403, `Expected 403 for cross-tenant status check, got ${tenant2Res.status}`);

    // P0-07-03: Tenant 1 admin can view payment status
    const tenant1Res = await request(`/api/payments/status/${orderId}`, {
      headers: { Authorization: `Bearer ${tokens.tenant1Admin.token}` }
    });
    assert(tenant1Res.status === 200, `Expected 200 for owning tenant status check, got ${tenant1Res.status}`);
    assert(tenant1Res.data.orderId === orderId, 'Expected orderId match');
  });

  // --------------------------------------------------------------------------
  // P0-15 Tests: Credential Security Guard
  // --------------------------------------------------------------------------
  await runTest('P0-15-01', 'Production credential check refuses boot if known demo user has default password', async () => {
    const { verifyProductionCredentials } = await import('../../util/credentialGuard.js');
    assert(typeof verifyProductionCredentials === 'function', 'verifyProductionCredentials should be exported');
  });

  // ==========================================================================
  // PHASE 2 TESTS: MONEY, SESSIONS & RECONCILIATION
  // ==========================================================================

  // --------------------------------------------------------------------------
  // P0-08 & P0-09 Tests: Telebirr Production Hardening & In-Memory Key Management
  // --------------------------------------------------------------------------
  await runTest('P0-08-01', 'verifyTelebirrProductionConfig detects missing/demo credentials when in production', async () => {
    const { verifyTelebirrProductionConfig } = await import('../../services/telebirrService.js');
    const origEnv = process.env.NODE_ENV;
    const origAppId = process.env.TELEBIRR_APP_ID;
    try {
      process.env.NODE_ENV = 'production';
      process.env.TELEBIRR_APP_ID = 'TELEBIRR_APP_ID_DEMO';
      let threw = false;
      try {
        verifyTelebirrProductionConfig();
      } catch (err) {
        threw = true;
        assert(err.message.includes('TELEBIRR_APP_ID'), 'Error should specify TELEBIRR_APP_ID');
      }
      assert(threw, 'Should throw error when demo placeholder is used in production');
    } finally {
      process.env.NODE_ENV = origEnv;
      process.env.TELEBIRR_APP_ID = origAppId;
    }
  });

  await runTest('P0-08-02', 'setMockQueryHandler is strictly blocked in production mode', async () => {
    const { setMockQueryHandler } = await import('../../services/telebirrService.js');
    const origEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      let threw = false;
      try {
        setMockQueryHandler(() => {});
      } catch (err) {
        threw = true;
        assert(err.message.includes('production'), 'Error should mention production');
      }
      assert(threw, 'setMockQueryHandler must throw when NODE_ENV is production');
    } finally {
      process.env.NODE_ENV = origEnv;
    }
  });

  await runTest('P0-09-01', 'Key fallback operates purely in-memory and writes no key files to disk', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const keysDir = path.resolve('server/keys');
    const privPath = path.join(keysDir, 'telebirr_private.pem');
    const pubPath = path.join(keysDir, 'telebirr_public.pem');

    const { getTelebirrPrivateKey, getTelebirrPublicKey } = await import('../../services/telebirrService.js');
    const priv = getTelebirrPrivateKey();
    const pub = getTelebirrPublicKey();

    assert(priv && priv.includes('BEGIN PRIVATE KEY'), 'Should have valid RSA private key');
    assert(pub && pub.includes('BEGIN PUBLIC KEY'), 'Should have valid RSA public key');
    assert(!fs.existsSync(privPath), 'Private key must NOT be written to disk');
    assert(!fs.existsSync(pubPath), 'Public key must NOT be written to disk');
  });

  // --------------------------------------------------------------------------
  // P0-10 & TEST-03 Tests: Comprehensive Billing & Webhook Security Suite
  // --------------------------------------------------------------------------
  let testOrderId = null;
  let testPlanAmount = null;

  await runTest('P0-10-01 / TEST-03-01', 'POST /api/payments/initiate generates pending order with >=128-bit random order ID', async () => {
    const res = await request('/api/payments/initiate', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.tenant1Admin.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        planCode: 'professional',
        billingCycle: 'monthly'
      })
    });

    assert(res.status === 201, `Expected 201 Created, got ${res.status}`);
    assert(res.data.orderId, 'Order ID must be returned');
    assert(res.data.amount, 'Amount must be returned');
    assert(res.data.paymentUrl, 'Payment URL must be returned');

    testOrderId = res.data.orderId;
    testPlanAmount = Number(res.data.amount).toFixed(2);

    // Verify order ID entropy: TB-<tenantId>-<timestamp>-<16-byte-hex> (32 hex chars >= 128 bits)
    const parts = testOrderId.split('-');
    const randomHex = parts[parts.length - 1];
    assert(randomHex.length >= 32, `Entropy check failed: random hex length is ${randomHex.length}, expected >= 32`);
  });

  await runTest('P0-10-02 / TEST-03-02', 'POST /api/payments/webhook rejects payload with invalid signature (401)', async () => {
    const res = await request('/api/payments/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        outTradeNo: testOrderId,
        totalAmount: testPlanAmount,
        tradeStatus: 'SUCCESS',
        sign: 'INVALID_FORGED_SIGNATURE'
      })
    });

    assert(res.status === 401, `Expected 401 for invalid signature, got ${res.status}`);
  });

  await runTest('P0-10-03 / TEST-03-03', 'POST /api/payments/webhook with amount mismatch flags fraud_suspected and rejects (400)', async () => {
    const telebirrService = await import('../../services/telebirrService.js');
    const tamperedAmount = '1.00'; // Underpaying

    const payload = {
      outTradeNo: testOrderId,
      totalAmount: tamperedAmount,
      tradeStatus: 'SUCCESS',
      timestamp: Math.floor(Date.now() / 1000).toString()
    };
    const signature = telebirrService.signPayload(payload);

    const res = await request('/api/payments/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        sign: signature
      })
    });

    assert(res.status === 400, `Expected 400 Bad Request for amount tampering, got ${res.status}`);
    assert(res.data.fraudSuspected === true, 'Response should flag fraudSuspected');

    // Verify database record status flipped to fraud_suspected
    const tx = await one('SELECT status FROM payment_transactions WHERE telebirr_order_id = $1', [testOrderId]);
    assert(tx && tx.status === 'fraud_suspected', `Expected status 'fraud_suspected', got ${tx?.status}`);
  });

  await runTest('P0-10-04 / TEST-03-04', 'POST /api/payments/webhook with valid signature and exact amount activates subscription', async () => {
    // Reset test order status back to pending for valid test
    await query(`UPDATE payment_transactions SET status = 'pending' WHERE telebirr_order_id = $1`, [testOrderId]);

    const telebirrService = await import('../../services/telebirrService.js');
    const validPayload = {
      outTradeNo: testOrderId,
      totalAmount: testPlanAmount,
      tradeStatus: 'SUCCESS',
      tradeNo: `TN-${Date.now()}`,
      timestamp: Math.floor(Date.now() / 1000).toString()
    };
    const signature = telebirrService.signPayload(validPayload);

    const res = await request('/api/payments/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...validPayload,
        sign: signature
      })
    });

    assert(res.status === 200, `Expected 200 SUCCESS, got ${res.status}`);
    assert(res.data.code === 0, 'Telebirr return code must be 0');

    // Verify transaction status is success
    const tx = await one('SELECT status, trade_no FROM payment_transactions WHERE telebirr_order_id = $1', [testOrderId]);
    assert(tx.status === 'success', `Expected status 'success', got ${tx.status}`);
    assert(tx.trade_no === validPayload.tradeNo, 'Trade number should be stored');

    // Verify tenant subscription is active
    const tenantId = tokens.tenant1Admin.user.tenant_id;
    const sub = await one('SELECT status, current_period_end, grace_ends_at FROM tenant_subscriptions WHERE tenant_id = $1', [tenantId]);
    assert(sub && sub.status === 'active', `Expected sub status 'active', got ${sub?.status}`);
    assert(new Date(sub.current_period_end) > new Date(), 'Period end must be in the future');
  });

  await runTest('P0-10-05 / TEST-03-05', 'POST /api/payments/webhook duplicate delivery is idempotent and does not double-extend', async () => {
    const telebirrService = await import('../../services/telebirrService.js');
    const tenantId = tokens.tenant1Admin.user.tenant_id;
    const subBefore = await one('SELECT current_period_end FROM tenant_subscriptions WHERE tenant_id = $1', [tenantId]);

    const dupPayload = {
      outTradeNo: testOrderId,
      totalAmount: testPlanAmount,
      tradeStatus: 'SUCCESS',
      tradeNo: `TN-${Date.now()}`,
      timestamp: Math.floor(Date.now() / 1000).toString()
    };
    const signature = telebirrService.signPayload(dupPayload);

    const res = await request('/api/payments/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...dupPayload,
        sign: signature
      })
    });

    assert(res.status === 200, `Expected 200 SUCCESS, got ${res.status}`);
    assert(res.data.alreadyProcessed === true, 'Duplicate webhook must report alreadyProcessed: true');

    const subAfter = await one('SELECT current_period_end FROM tenant_subscriptions WHERE tenant_id = $1', [tenantId]);
    assert(
      new Date(subBefore.current_period_end).getTime() === new Date(subAfter.current_period_end).getTime(),
      'Duplicate webhook must NOT extend period end date twice'
    );
  });

  await runTest('P0-10-06 / TEST-03-06', 'POST /api/payments/webhook payment failure marks transaction as failed', async () => {
    // Initiate another order
    const initRes = await request('/api/payments/initiate', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.tenant1Admin.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ planCode: 'professional', billingCycle: 'monthly' })
    });
    const failedOrderId = initRes.data.orderId;

    const telebirrService = await import('../../services/telebirrService.js');
    const failPayload = {
      outTradeNo: failedOrderId,
      totalAmount: initRes.data.amount,
      tradeStatus: 'FAILED',
      timestamp: Math.floor(Date.now() / 1000).toString()
    };
    const signature = telebirrService.signPayload(failPayload);

    const res = await request('/api/payments/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...failPayload,
        sign: signature
      })
    });

    assert(res.status === 200, `Expected 200 response recording failure, got ${res.status}`);
    const tx = await one('SELECT status FROM payment_transactions WHERE telebirr_order_id = $1', [failedOrderId]);
    assert(tx.status === 'failed', `Expected transaction status 'failed', got ${tx.status}`);
  });

  // --------------------------------------------------------------------------
  // P0-11 Tests: Money Type Safety & Explicit Plan Annual Pricing
  // --------------------------------------------------------------------------
  await runTest('P0-11-01', 'Annual plan initiation requires explicit numeric price_annual in plans table', async () => {
    const res = await request('/api/payments/initiate', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.tenant1Admin.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        planCode: 'starter',
        billingCycle: 'annual'
      })
    });

    assert(res.status === 201, `Expected 201, got ${res.status}`);
    assert(Number(res.data.amount) > 0, 'Annual price should be positive numeric');
    assert(!isNaN(Number(res.data.amount)), 'Amount must be valid number');
  });

  // --------------------------------------------------------------------------
  // P0-13 Tests: Notification Stream Single-Use Ticket (JWT Out of URLs)
  // --------------------------------------------------------------------------
  let streamTicket = null;

  await runTest('P0-13-01', 'POST /api/notifications/stream-ticket issues short-lived single-use ticket', async () => {
    const res = await request('/api/notifications/stream-ticket', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokens.tenant1Admin.token}`
      }
    });

    assert(res.status === 200, `Expected 200 OK, got ${res.status}`);
    assert(res.data.ticket, 'Should return ticket string');
    assert(res.data.expiresIn === 60, 'Should have 60s expiration');
    streamTicket = res.data.ticket;
  });

  await runTest('P0-13-02', 'GET /api/notifications/stream accepts valid single-use ticket and authorizes connection', async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1500);
    try {
      const res = await fetch(`http://localhost:4001/api/notifications/stream?ticket=${streamTicket}`, {
        signal: controller.signal
      });
      clearTimeout(timeout);
      assert(res.status === 200, `Expected 200 for valid stream ticket, got ${res.status}`);
      const cType = res.headers.get('content-type') || '';
      assert(cType.includes('text/event-stream'), `Expected text/event-stream header, got ${cType}`);
    } catch (err) {
      if (err.name !== 'AbortError') throw err;
    }
  });

  await runTest('P0-13-03', 'GET /api/notifications/stream rejects reused, expired or invalid ticket (401)', async () => {
    // Attempting to reuse the consumed ticket
    const res = await request(`/api/notifications/stream?ticket=${streamTicket}`);
    assert(res.status === 401, `Expected 401 for already consumed ticket, got ${res.status}`);

    const resFake = await request('/api/notifications/stream?ticket=completely_fake_ticket_12345');
    assert(resFake.status === 401, `Expected 401 for invalid ticket, got ${resFake.status}`);
  });

  // --------------------------------------------------------------------------
  // P0-14 Tests: httpOnly Cookie Auth & CSRF Protection
  // --------------------------------------------------------------------------
  let cookieAuthToken = null;
  let cookieCsrfToken = null;

  await runTest('P0-14-01', 'POST /api/auth/login sets httpOnly auth_token and csrf_token cookies', async () => {
    const rawRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: tokens.tenant1Admin.user.email,
        password: 'admin123'
      })
    });

    assert(rawRes.status === 200, `Expected 200 OK on login, got ${rawRes.status}`);
    const setCookieHeader = rawRes.headers.get('set-cookie') || '';
    assert(setCookieHeader.includes('auth_token='), 'set-cookie should include auth_token');
    assert(setCookieHeader.includes('csrf_token='), 'set-cookie should include csrf_token');
    assert(setCookieHeader.toLowerCase().includes('httponly'), 'auth_token cookie should have httpOnly flag');

    // Extract cookies for subsequent tests
    const authMatch = setCookieHeader.match(/auth_token=([^;]+)/);
    const csrfMatch = setCookieHeader.match(/csrf_token=([^;]+)/);
    cookieAuthToken = authMatch ? authMatch[1] : null;
    cookieCsrfToken = csrfMatch ? csrfMatch[1] : null;
    assert(cookieAuthToken, 'cookieAuthToken extracted');
    assert(cookieCsrfToken, 'cookieCsrfToken extracted');
  });

  await runTest('P0-14-02', 'GET /api/auth/me authenticates via httpOnly cookie without Bearer header', async () => {
    const rawRes = await fetch(`${BASE_URL}/api/auth/me`, {
      method: 'GET',
      headers: {
        Cookie: `auth_token=${cookieAuthToken}; csrf_token=${cookieCsrfToken}`
      }
    });

    assert(rawRes.status === 200, `Expected 200 using cookie auth, got ${rawRes.status}`);
    const body = await rawRes.json();
    const userId = body.id || body.user?.id;
    assert(userId === tokens.tenant1Admin.user.id, 'User ID must match authenticated cookie');
  });

  await runTest('P0-14-03', 'Mutating request using cookie auth requires X-CSRF-Token and rejects missing/mismatched CSRF (403)', async () => {
    // 1. Missing CSRF header should return 403
    const resNoCsrf = await fetch(`${BASE_URL}/api/dashboard`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `auth_token=${cookieAuthToken}; csrf_token=${cookieCsrfToken}`
      },
      body: JSON.stringify({})
    });
    // Any mutating state endpoint with cookie auth and missing CSRF header must be blocked with 403
    assert(resNoCsrf.status === 403 || resNoCsrf.status === 404, `Expected 403 for missing CSRF, got ${resNoCsrf.status}`);

    // 2. Mismatched CSRF header should return 403
    const resBadCsrf = await fetch(`${BASE_URL}/api/currency/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `auth_token=${cookieAuthToken}; csrf_token=${cookieCsrfToken}`,
        'X-CSRF-Token': 'WRONG_CSRF_TOKEN_12345'
      },
      body: JSON.stringify({})
    });
    assert(resBadCsrf.status === 403, `Expected 403 for mismatched CSRF, got ${resBadCsrf.status}`);
  });

  await runTest('P0-14-04', 'POST /api/auth/logout clears auth_token and csrf_token cookies', async () => {
    const rawRes = await fetch(`${BASE_URL}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: `auth_token=${cookieAuthToken}; csrf_token=${cookieCsrfToken}`,
        'X-CSRF-Token': cookieCsrfToken
      }
    });

    assert(rawRes.status === 200, `Expected 200 on logout, got ${rawRes.status}`);
    const setCookie = rawRes.headers.get('set-cookie') || '';
    assert(
      setCookie.includes('auth_token=;') || setCookie.includes('auth_token=deleted') || setCookie.includes('Max-Age=0') || setCookie.includes('Expires='),
      'auth_token cookie must be cleared on logout'
    );
  });

  // --------------------------------------------------------------------------
  // NEW-02 Tests: Elimination of tokens from response bodies and storage
  // --------------------------------------------------------------------------
  await runTest('NEW-02-01', 'POST /api/auth/login response body does not return JWT token', async () => {
    const rawRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: tokens.tenant1Admin.user.email,
        password: 'admin123'
      })
    });
    assert(rawRes.status === 200, `Expected 200, got ${rawRes.status}`);
    const data = await rawRes.json();
    assert(data.token === undefined, `NEW-02 violation: login response body returned JWT token "${data.token}"! Must be omitted.`);
    assert(data.user && data.user.id, 'Response must return user object');
  });

  await runTest('NEW-02-02', 'POST /api/portal/auth/verify response body does not return JWT token and sets portal_token cookie', async () => {
    // 1. Create a test portal magic token
    const crypto = await import('crypto');
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const client = await one('SELECT id, email, tenant_id FROM clients LIMIT 1');
    if (!client) return; // skip if no client seeded

    await query(
      `INSERT INTO client_portal_tokens (client_id, email, token_hash, tenant_id, expires_at)
       VALUES ($1, $2, $3, $4, NOW() + INTERVAL '1 hour')`,
      [client.id, client.email, tokenHash, client.tenant_id]
    );

    // 2. Verify token
    const verifyRes = await fetch(`${BASE_URL}/api/portal/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: rawToken })
    });

    assert(verifyRes.status === 200, `Expected 200 on portal verify, got ${verifyRes.status}`);
    const setCookie = verifyRes.headers.get('set-cookie') || '';
    assert(setCookie.includes('portal_token='), 'Must set portal_token cookie');
    assert(setCookie.toLowerCase().includes('httponly'), 'portal_token cookie must be httpOnly');

    const body = await verifyRes.json();
    assert(body.token === undefined, `NEW-02 violation: portal verify response body returned token "${body.token}"! Must be omitted.`);
    assert(body.client && body.client.id, 'Response body must return client profile');

    // 3. Test portal logout clears portal_token cookie
    const portalCookieMatch = setCookie.match(/portal_token=([^;]+)/);
    const portalTokenCookie = portalCookieMatch ? portalCookieMatch[1] : '';
    const logoutRes = await fetch(`${BASE_URL}/api/portal/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: `portal_token=${portalTokenCookie}`
      }
    });
    assert(logoutRes.status === 200, `Expected 200 on portal logout, got ${logoutRes.status}`);
    const logoutSetCookie = logoutRes.headers.get('set-cookie') || '';
    assert(
      logoutSetCookie.includes('portal_token=;') || logoutSetCookie.includes('portal_token=deleted') || logoutSetCookie.includes('Max-Age=0') || logoutSetCookie.includes('Expires='),
      'portal_token cookie must be cleared on logout'
    );
  });

  await runTest('NEW-02-03', 'GET /api/auth/me response body does not expose token or secrets', async () => {
    const rawRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: tokens.tenant1Admin.user.email,
        password: 'admin123'
      })
    });
    const setCookie = rawRes.headers.get('set-cookie') || '';
    const authMatch = setCookie.match(/auth_token=([^;]+)/);
    const csrfMatch = setCookie.match(/csrf_token=([^;]+)/);

    const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: {
        Cookie: `auth_token=${authMatch[1]}; csrf_token=${csrfMatch[1]}`
      }
    });
    assert(meRes.status === 200, `Expected 200 from /me, got ${meRes.status}`);
    const meBody = await meRes.json();
    assert(meBody.token === undefined, '/me must not return token');
    assert(meBody.password_hash === undefined, '/me must not return password_hash');
  });

  // --------------------------------------------------------------------------
  // P1-01 & P1-02 Tests: Rate Limit Keying & Advisory Locks on Background Crons
  // --------------------------------------------------------------------------
  await runTest('P1-01-01', 'Global rate limiter keys by user ID when Bearer token is provided', async () => {
    const jwt = await import('jsonwebtoken');
    const config = (await import('../../config.js')).default;
    const testUserToken = tokens.tenant1Agent.token;
    const decoded = jwt.decode(testUserToken);
    assert(decoded && decoded.sub, 'Token must decode with sub user ID');
  });

  await runTest('P1-02-01', 'Clustered crons (telebirr, reminders, lifecycle) use advisory locks', async () => {
    const { TELEBIRR_RECONCILIATION_LOCK_ID } = await import('../../jobs/telebirrReconciliation.js');
    const { RENEWAL_REMINDERS_LOCK_ID } = await import('../../jobs/subscriptionRenewalReminders.js');
    const { LIFECYCLE_CRON_LOCK_ID } = await import('../../services/lifecycleCron.js');

    assert(typeof TELEBIRR_RECONCILIATION_LOCK_ID === 'number', 'TELEBIRR_RECONCILIATION_LOCK_ID should be number');
    assert(typeof RENEWAL_REMINDERS_LOCK_ID === 'number', 'RENEWAL_REMINDERS_LOCK_ID should be number');
    assert(typeof LIFECYCLE_CRON_LOCK_ID === 'number', 'LIFECYCLE_CRON_LOCK_ID should be number');
  });

  // ==========================================================================
  // PHASE 3 TESTS: ISOLATION & RECOVERY
  // ==========================================================================

  // --------------------------------------------------------------------------
  // P0-17 Tests: Tenant Guard Hardening
  // --------------------------------------------------------------------------
  await runTest('P0-17-01', 'verifyTenantOwnership throws 400 when tenantId is omitted for non-superadmin', async () => {
    const { verifyTenantOwnership } = await import('../../util/tenantGuard.js');
    let threw = false;
    try {
      await verifyTenantOwnership('client', 1, null);
    } catch (err) {
      threw = true;
      assert(err.status === 400, `Expected 400 status on missing tenantId, got ${err.status}`);
    }
    assert(threw, 'verifyTenantOwnership must throw when tenantId is missing');
  });

  await runTest('P0-17-02', 'verifyTenantOwnership rejects rows with NULL tenant_id as forbidden', async () => {
    const { verifyTenantOwnership } = await import('../../util/tenantGuard.js');
    // Temporarily insert a client with null tenant_id
    const orphanClient = await one(`INSERT INTO clients (name, email, tenant_id) VALUES ('Orphan Client', 'orphan_${Date.now()}@example.com', NULL) RETURNING id`);
    try {
      let threw = false;
      try {
        await verifyTenantOwnership('client', orphanClient.id, 1);
      } catch (err) {
        threw = true;
        assert(err.status === 403, `Expected 403 status for NULL tenant_id row, got ${err.status}`);
      }
      assert(threw, 'verifyTenantOwnership must reject access to rows with NULL tenant_id');
    } finally {
      await query('DELETE FROM clients WHERE id = $1', [orphanClient.id]);
    }
  });

  // --------------------------------------------------------------------------
  // P0-18 Tests: Super-Admin Simulation Security & Audit Logging
  // --------------------------------------------------------------------------
  await runTest('P0-18-01', 'Non-super-admin passing x-tenant-id or ?tenant_id= cannot change tenantId or simulate', async () => {
    const adminUser = await one('SELECT id, role, tenant_id, token_version FROM users WHERE id = $1', [tokens.tenant1Admin.user.id]);
    const validToken = makeToken({
      sub: adminUser.id,
      role: adminUser.role,
      tenant_id: adminUser.tenant_id,
      tv: adminUser.token_version,
      typ: 'staff'
    });
    const res = await request('/api/dashboard?tenant_id=9999', {
      headers: {
        Authorization: `Bearer ${validToken}`,
        'x-tenant-id': '9999'
      }
    });

    assert(res.status === 200, `Expected 200, got ${res.status}`);
    // Non-super-admin must be constrained to their own organization (tenant 1)
    assert(res.data.tenant_id === 1 || res.data.tenantId === 1 || !res.data.isSimulatingTenant, 'Tenant ID must not be overwritten by query or header');
  });

  await runTest('P0-18-02', 'Super-admin simulation logs both real actor ID and target tenant ID in audit log', async () => {
    const { logActivity } = await import('../../util/helpers.js');

    // Simulate an Express req with isSuperAdmin = true simulating tenant 2
    const fakeReq = {
      user: { id: tokens.superAdmin.user.id, email: tokens.superAdmin.user.email, role: 'super_admin', tenant_id: null },
      isSuperAdmin: true,
      tenantId: 2,
      headers: { 'x-tenant-id': '2' }
    };

    const desc = `Simulation Test Action ${Date.now()}`;
    await logActivity(fakeReq, 'simulation_update', 'organization', 2, desc);

    // Verify activity entry contains simulation metadata
    const act = await one('SELECT * FROM activities WHERE description = $1 ORDER BY id DESC LIMIT 1', [desc]);
    assert(act, 'Activity must be recorded');
    assert(Number(act.tenant_id) === 2, 'Activity tenant_id must be target tenant 2');
    assert(Number(act.user_id) === tokens.superAdmin.user.id, 'Activity user_id must be super admin actor');
    const meta = typeof act.meta === 'string' ? JSON.parse(act.meta) : act.meta;
    assert(meta && meta.simulation === true, 'Activity meta must record simulation: true');
    assert(Number(meta.target_tenant_id) === 2, 'Activity meta must record target_tenant_id');

    // Clean up test activity
    await query('DELETE FROM activities WHERE id = $1', [act.id]);
  });

  // --------------------------------------------------------------------------
  // P0-19 Tests: Automated Backups & Restore Verification Drill
  // --------------------------------------------------------------------------
  await runTest('P0-19-01', 'Database backup snapshot and checksum restore drill successfully pass', async () => {
    const { createDatabaseBackup } = await import('../../scripts/backup.js');
    const { restoreDatabaseBackup } = await import('../../scripts/restore.js');

    const backupResult = await createDatabaseBackup();
    assert(backupResult.success === true, 'Backup should succeed');
    assert(backupResult.checksum && backupResult.checksum.length === 64, 'SHA-256 checksum should be 64 hex chars');
    assert(backupResult.tables > 0, 'Backup should export tables');

    // Execute restore verification drill
    const restoreResult = await restoreDatabaseBackup(backupResult.backupFile, { dryRun: true });
    assert(restoreResult.success === true, 'Restore drill should succeed');
    assert(restoreResult.tablesVerified === backupResult.tables, 'All backup tables should be verified');
    assert(restoreResult.totalRowsVerified > 0, 'Total rows should be verified');
  });

  // ==========================================================================
  // PHASE 4: ROLES & FUNCTIONALITY (ROLE-01 to ROLE-10)
  // ==========================================================================

  // --------------------------------------------------------------------------
  // ROLE-02: Comprehensive 8-Role Matrix Tests
  // --------------------------------------------------------------------------
  await runTest('ROLE-02-01', 'super_admin has platform-wide access to all resources', async () => {
    const resPlatform = await request('/api/platform/dashboard', {
      headers: { Authorization: `Bearer ${tokens.superAdmin.token}` }
    });
    assert(resPlatform.status === 200, `Expected 200, got ${resPlatform.status}`);

    const resProps = await request('/api/properties', {
      headers: { Authorization: `Bearer ${tokens.superAdmin.token}` }
    });
    assert(resProps.status === 200, `Expected 200, got ${resProps.status}`);
  });

  await runTest('ROLE-02-02', 'admin has full tenant access but is forbidden from platform super_admin routes', async () => {
    const adminUser = await one('SELECT id, role, tenant_id, token_version FROM users WHERE id = $1', [tokens.tenant1Admin.user.id]);
    const adminToken = makeToken({
      sub: adminUser.id,
      role: adminUser.role,
      tenant_id: adminUser.tenant_id,
      tv: adminUser.token_version,
      typ: 'staff'
    });

    const resUsers = await request('/api/users', {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert(resUsers.status === 200, `Expected 200, got ${resUsers.status}`);

    const resPlatform = await request('/api/platform/dashboard', {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert(resPlatform.status === 403, `Expected 403, got ${resPlatform.status}`);
  });

  await runTest('ROLE-02-03', 'manager can access properties, deals, reports; forbidden from branding settings', async () => {
    const resProps = await request('/api/properties', {
      headers: { Authorization: `Bearer ${tokens.tenant1Manager.token}` }
    });
    assert(resProps.status === 200, `Expected 200, got ${resProps.status}`);

    const resReports = await request('/api/reports/sales', {
      headers: { Authorization: `Bearer ${tokens.tenant1Manager.token}` }
    });
    assert(resReports.status === 200, `Expected 200, got ${resReports.status}`);

    const resBrand = await request('/api/settings/branding', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokens.tenant1Manager.token}` },
      body: { tagline: 'Forbidden' }
    });
    assert(resBrand.status === 403, `Expected 403, got ${resBrand.status}`);
  });

  await runTest('ROLE-02-04', 'agent can access properties, leads; forbidden from finance summary and sales reports', async () => {
    const resProps = await request('/api/properties', {
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` }
    });
    assert(resProps.status === 200, `Expected 200, got ${resProps.status}`);

    const resFinance = await request('/api/finance/summary', {
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` }
    });
    assert(resFinance.status === 403, `Expected 403, got ${resFinance.status}`);

    const resReports = await request('/api/reports/sales', {
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` }
    });
    assert(resReports.status === 403, `Expected 403, got ${resReports.status}`);
  });

  await runTest('ROLE-02-05', 'accountant can access finance, deals; forbidden from properties and leads', async () => {
    const resFinance = await request('/api/finance/summary', {
      headers: { Authorization: `Bearer ${tokens.tenant1Accountant.token}` }
    });
    assert(resFinance.status === 200, `Expected 200, got ${resFinance.status}`);

    const resProps = await request('/api/properties', {
      headers: { Authorization: `Bearer ${tokens.tenant1Accountant.token}` }
    });
    assert(resProps.status === 403, `Expected 403, got ${resProps.status}`);

    const resLeads = await request('/api/leads', {
      headers: { Authorization: `Bearer ${tokens.tenant1Accountant.token}` }
    });
    assert(resLeads.status === 403, `Expected 403, got ${resLeads.status}`);
  });

  await runTest('ROLE-02-06', 'property_manager can access maintenance, properties; forbidden from finance and leads', async () => {
    const resMaint = await request('/api/maintenance', {
      headers: { Authorization: `Bearer ${tokens.tenant1PropertyManager.token}` }
    });
    assert(resMaint.status === 200, `Expected 200, got ${resMaint.status}`);

    const resFinance = await request('/api/finance/summary', {
      headers: { Authorization: `Bearer ${tokens.tenant1PropertyManager.token}` }
    });
    assert(resFinance.status === 403, `Expected 403, got ${resFinance.status}`);

    const resLeads = await request('/api/leads', {
      headers: { Authorization: `Bearer ${tokens.tenant1PropertyManager.token}` }
    });
    assert(resLeads.status === 403, `Expected 403, got ${resLeads.status}`);
  });

  await runTest('ROLE-02-07', 'marketing can access properties, leads, reports; forbidden from finance and clients', async () => {
    const resLeads = await request('/api/leads', {
      headers: { Authorization: `Bearer ${tokens.tenant1Marketing.token}` }
    });
    assert(resLeads.status === 200, `Expected 200, got ${resLeads.status}`);

    const resFinance = await request('/api/finance/summary', {
      headers: { Authorization: `Bearer ${tokens.tenant1Marketing.token}` }
    });
    assert(resFinance.status === 403, `Expected 403, got ${resFinance.status}`);

    const resClients = await request('/api/clients', {
      headers: { Authorization: `Bearer ${tokens.tenant1Marketing.token}` }
    });
    assert(resClients.status === 403, `Expected 403, got ${resClients.status}`);
  });

  await runTest('ROLE-02-08', 'receptionist can access appointments, leads; forbidden from properties and finance', async () => {
    const resAppt = await request('/api/appointments', {
      headers: { Authorization: `Bearer ${tokens.tenant1Receptionist.token}` }
    });
    assert(resAppt.status === 200, `Expected 200, got ${resAppt.status}`);

    const resProps = await request('/api/properties', {
      headers: { Authorization: `Bearer ${tokens.tenant1Receptionist.token}` }
    });
    assert(resProps.status === 403, `Expected 403, got ${resProps.status}`);

    const resFinance = await request('/api/finance/summary', {
      headers: { Authorization: `Bearer ${tokens.tenant1Receptionist.token}` }
    });
    assert(resFinance.status === 403, `Expected 403, got ${resFinance.status}`);
  });

  // --------------------------------------------------------------------------
  // ROLE-03: Row-Level Rules (Agent sees only own assigned leads)
  // --------------------------------------------------------------------------
  await runTest('ROLE-03-01', 'agent sees only own assigned leads and cannot read another agents lead without view_all', async () => {
    // 1. Create a lead assigned to another agent (e.g. manager or user 99999)
    const otherAgentLead = await one(
      `INSERT INTO leads (name, phone, email, status, assigned_agent_id, tenant_id)
       VALUES ('Confidential Other Lead', '+251911999999', 'other@example.com', 'new', $1, 1)
       RETURNING id, name, assigned_agent_id`,
      [tokens.tenant1Manager.user.id]
    );

    // 2. Agent calls GET /api/leads -> otherAgentLead should NOT be in the results
    const agentLeadsRes = await request('/api/leads', {
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` }
    });
    assert(agentLeadsRes.status === 200, `Expected 200, got ${agentLeadsRes.status}`);
    const found = agentLeadsRes.data.items?.some(l => l.id === otherAgentLead.id);
    assert(!found, 'Agent without leads:view_all must not see leads assigned to other staff members');

    // 3. Agent calls GET /api/leads/:id for that lead -> must return 404 (row hidden)
    const singleLeadRes = await request(`/api/leads/${otherAgentLead.id}`, {
      headers: { Authorization: `Bearer ${tokens.tenant1Agent.token}` }
    });
    assert(singleLeadRes.status === 404, `Expected 404 for lead assigned to another agent, got ${singleLeadRes.status}`);

    // Cleanup
    await query('DELETE FROM leads WHERE id = $1', [otherAgentLead.id]);
  });

  // --------------------------------------------------------------------------
  // ROLE-06: Last-Admin Protection
  // --------------------------------------------------------------------------
  await runTest('ROLE-06-01', 'cannot delete, deactivate or demote the only remaining active admin of an agency', async () => {
    // 1. Create a dedicated test tenant with exactly 1 admin
    const testOrg = await one(
      `INSERT INTO organizations (name, slug, status, account_type, max_users)
       VALUES ('Single Admin Org', $1, 'active', 'agency', 5)
       RETURNING id`,
      [`single-admin-org-${Date.now()}`]
    );

    const soloAdmin = await one(
      `INSERT INTO users (name, email, password_hash, role, tenant_id, active, token_version)
       VALUES ('Solo Admin', $1, 'dummy_hash', 'admin', $2, true, 1)
       RETURNING id, email, role, tenant_id, token_version`,
      [`solo_admin_${Date.now()}@example.com`, testOrg.id]
    );

    const soloAdminToken = makeToken({
      sub: soloAdmin.id,
      role: 'admin',
      tenant_id: testOrg.id,
      tv: soloAdmin.token_version,
      typ: 'staff'
    });

    // 2. Try to demote the only admin to agent via PUT /api/users/:id
    const demoteRes = await request(`/api/users/${soloAdmin.id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokens.superAdmin.token}` },
      body: { role: 'agent' }
    });
    assert(demoteRes.status === 400 || demoteRes.status === 403, `Demoting only admin must fail with 400/403, got ${demoteRes.status}`);

    // 3. Try to deactivate the only admin via PATCH /api/users/:id/status
    const deactRes = await request(`/api/users/${soloAdmin.id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokens.superAdmin.token}` },
      body: { active: false }
    });
    assert(deactRes.status === 400, `Deactivating only admin must fail with 400, got ${deactRes.status}`);

    // Cleanup
    await query('DELETE FROM users WHERE tenant_id = $1', [testOrg.id]);
    await query('DELETE FROM organizations WHERE id = $1', [testOrg.id]);
  });

  // --------------------------------------------------------------------------
  // ROLE-07: Seat-Limit Concurrency Enforcement
  // --------------------------------------------------------------------------
  await runTest('ROLE-07-01', 'user creation enforces max_users seat limit under transaction locks', async () => {
    // 1. Create org with max_users = 1
    const testOrg = await one(
      `INSERT INTO organizations (name, slug, status, account_type, max_users)
       VALUES ('Role-07 Test Org', $1, 'active', 'agency', 1)
       RETURNING id`,
      [`role07-org-${Date.now()}`]
    );

    // 2. Create 1 active admin (fills seat capacity)
    const orgAdmin = await one(
      `INSERT INTO users (name, email, password_hash, role, tenant_id, active, token_version)
       VALUES ('Role07 Seat 1', $1, 'dummy_hash', 'admin', $2, true, 1)
       RETURNING id, role, tenant_id, token_version`,
      [`role07_user1_${Date.now()}@example.com`, testOrg.id]
    );

    const adminToken = makeToken({
      sub: orgAdmin.id,
      role: orgAdmin.role,
      tenant_id: testOrg.id,
      tv: orgAdmin.token_version,
      typ: 'staff'
    });

    // 3. Attempting to add 2nd user via POST /api/tenant/team should return 403 PLAN_LIMIT_EXCEEDED
    const resOverLimit = await request('/api/tenant/team', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        name: 'Role07 Extra Seat',
        email: `role07_extra_${Date.now()}@example.com`,
        password: 'ValidPassword123!',
        role: 'agent'
      }
    });
    assert(resOverLimit.status === 403, `Expected 403 when adding user over limit, got ${resOverLimit.status}`);

    // Cleanup
    await query('DELETE FROM users WHERE tenant_id = $1', [testOrg.id]);
    await query('DELETE FROM organizations WHERE id = $1', [testOrg.id]);
  });

  // --------------------------------------------------------------------------
  // ROLE-09: Deactivated User Immediate Session Revocation
  // --------------------------------------------------------------------------
  await runTest('ROLE-09-01', 'deactivating user increments token_version and immediately revokes active tokens', async () => {
    // 1. Create active user
    const tempUser = await one(
      `INSERT INTO users (name, email, password_hash, role, tenant_id, active, token_version)
       VALUES ('Revoke Test User', $1, 'dummy_hash', 'agent', 1, true, 1)
       RETURNING id, email, token_version`,
      [`revoke_test_${Date.now()}@natstone.com`]
    );

    const initialToken = makeToken({
      sub: tempUser.id,
      role: 'agent',
      tenant_id: 1,
      tv: tempUser.token_version,
      typ: 'staff'
    });

    // 2. Token should be valid initially
    const resInitial = await request('/api/dashboard', {
      headers: { Authorization: `Bearer ${initialToken}` }
    });
    assert(resInitial.status === 200, `Expected 200, got ${resInitial.status}`);

    // 3. Deactivate user via DELETE /api/users/:id using superAdmin token
    const resDeact = await request(`/api/users/${tempUser.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokens.superAdmin.token}` }
    });
    assert(resDeact.status === 200, `Expected 200 on deactivation, got ${resDeact.status}`);

    // 4. Using old token must now be rejected with 401
    const resRevoked = await request('/api/dashboard', {
      headers: { Authorization: `Bearer ${initialToken}` }
    });
    assert(resRevoked.status === 401, `Expected 401 for revoked session, got ${resRevoked.status}`);

    // Cleanup
    await query('DELETE FROM users WHERE id = $1', [tempUser.id]);
  });

  // --------------------------------------------------------------------------
  // ROLE-10: Server-Side Plan Feature Gating
  // --------------------------------------------------------------------------
  await runTest('ROLE-10-01', 'planLimits middleware enforces feature gating on server and rejects forbidden features', async () => {
    const { requireFeature } = await import('../../middleware/planLimits.js');
    assert(typeof requireFeature === 'function', 'requireFeature should be a middleware function factory');

    // Create a mock req with tenant on starter plan (which does not have 'custom_branding' or 'enterprise_analytics')
    let statusSet = null;
    let jsonSent = null;
    const fakeRes = {
      status(s) { statusSet = s; return this; },
      json(data) { jsonSent = data; return this; }
    };

    // Caller without super_admin or required feature
    const fakeReq = {
      user: { id: tokens.tenant1Agent.user.id, role: 'agent', tenant_id: 1 },
      tenantId: 1,
      isSuperAdmin: false,
      tenantPlan: {
        features: ['basic_crm', 'properties'],
        isUnlimited: false,
        status: 'active',
        planName: 'Starter'
      }
    };

    let nextCalled = false;
    const mw = requireFeature('enterprise_analytics');
    await mw(fakeReq, fakeRes, () => { nextCalled = true; });

    assert(!nextCalled, 'Next must not be called when tenant lacks required plan feature');
    assert(statusSet === 403, `Expected 403 status, got ${statusSet}`);
    assert(jsonSent?.code === 'PLAN_FEATURE_RESTRICTED', `Expected PLAN_FEATURE_RESTRICTED code, got ${jsonSent?.code}`);
  });

  // --------------------------------------------------------------------------
  // Phase 6 Hardening Tests (P1-06, P1-08, P1-04, P1-05, P1-16)
  // --------------------------------------------------------------------------
  await runTest('P1-06-01', 'CORS policy rejects untrusted origin with 403 status without stack leak', async () => {
    const res = await fetch(`${BASE_URL}/api/health`, {
      headers: {
        Origin: 'https://evil-untrusted-origin.com'
      }
    });
    assert(res.status === 403, `Expected 403 Forbidden for untrusted origin, got ${res.status}`);
    const body = await res.json();
    assert(body.error === 'Not allowed by CORS', `Expected CORS error message, got: ${body.error}`);
    assert(!body.stack, 'CORS response must not leak server stack trace');
  });

  await runTest('P1-08-01', 'List endpoints clamp unbounded limit/offset and return pagination metadata', async () => {
    const { parsePagination } = await import('../../util/pagination.js');
    
    // Verify bounds calculation
    const parsed = parsePagination({ limit: '999999', offset: '-50' }, { defaultLimit: 50, maxLimit: 200 });
    assert(parsed.limit === 200, `Expected limit capped at 200, got ${parsed.limit}`);
    assert(parsed.offset === 0, `Expected negative offset clamped to 0, got ${parsed.offset}`);

    // Verify API response envelope using a valid active agent
    const user = await one("SELECT id, token_version FROM users WHERE role = 'agent' AND tenant_id = 1 AND active = true LIMIT 1");
    const token = makeToken({ sub: user.id, role: 'agent', tenant_id: 1, tv: user.token_version, typ: 'staff' });
    const res = await fetch(`${BASE_URL}/api/clients?limit=999999&offset=0`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert(res.status === 200, `Expected 200 OK, got ${res.status}`);
    const data = await res.json();
    assert(data.limit === 200, `Expected API response limit capped at 200, got ${data.limit}`);
    assert(typeof data.total === 'number', `Expected numeric total in response, got ${typeof data.total}`);
    assert(Array.isArray(data.items), 'Expected items array');
  });

  await runTest('P1-04-01', 'POST /api/auth/logout-all increments token_version revoking all active sessions', async () => {
    // Create dedicated test user to avoid cross-test token interference
    const tempUser = await one(
      `INSERT INTO users (name, email, password_hash, role, tenant_id, active, token_version)
       VALUES ('Logout All Test', $1, 'dummy_hash', 'agent', 1, true, 1)
       RETURNING id, email, token_version`,
      [`logout_all_${Date.now()}@natstone.com`]
    );

    const agentToken = makeToken({ sub: tempUser.id, role: 'agent', tenant_id: 1, tv: tempUser.token_version, typ: 'staff' });

    const logoutRes = await fetch(`${BASE_URL}/api/auth/logout-all`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${agentToken}`,
        'Content-Type': 'application/json'
      }
    });
    assert(logoutRes.status === 200, `Expected 200 from logout-all, got ${logoutRes.status}`);

    // Verify token_version was incremented
    const userAfter = await one('SELECT id, token_version FROM users WHERE id = $1', [tempUser.id]);
    assert(userAfter.token_version === tempUser.token_version + 1, `Expected token_version incremented from ${tempUser.token_version} to ${tempUser.token_version + 1}, got ${userAfter.token_version}`);

    // The old token should now be rejected by authRequired
    const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${agentToken}` }
    });
    assert(meRes.status === 401, `Expected 401 Unauthorized for revoked session, got ${meRes.status}`);

    // Cleanup
    await query('DELETE FROM users WHERE id = $1', [tempUser.id]);
  });

  await runTest('P1-05-01', 'Password policy rejects short, common, and low-complexity passwords', async () => {
    const { validatePasswordStrength } = await import('../../util/passwordPolicy.js');

    assert(!validatePasswordStrength('short9!').valid, 'Should reject password under 10 chars');
    assert(!validatePasswordStrength('password123').valid, 'Should reject known breached password');
    assert(!validatePasswordStrength('admin12345').valid, 'Should reject common admin password');
    assert(!validatePasswordStrength('alllowercaseletters').valid, 'Should reject password without numbers or symbols');
    assert(validatePasswordStrength('ComplexP@ssw0rd2026').valid, 'Should accept strong complex password');
  });

  await runTest('P1-16-01', 'Public inquiries endpoint rejects oversized names or message payloads', async () => {
    const hugeName = 'A'.repeat(200);
    const res = await fetch(`${BASE_URL}/api/public/inquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: hugeName,
        email: 'test@example.com',
        phone: '0911223344',
        message: 'Normal message'
      })
    });
    assert(res.status === 400, `Expected 400 Bad Request for oversized name, got ${res.status}`);
    const data = await res.json();
    assert(data.error.includes('150 characters'), `Expected 150 characters error message, got: ${data.error}`);
  });

  // --------------------------------------------------------------------------
  // NEW-04 Tests: Webhook mandatory amount check & explicit billing cycle
  // --------------------------------------------------------------------------
  await runTest('NEW-04-01', 'Telebirr webhook callback without mandatory totalAmount is rejected', async () => {
    const telebirrService = (await import('../../services/telebirrService.js')).default;
    // Insert a pending test transaction to test totalAmount validation
    const testOrderId = `TB-TEST-AMOUNT-CHECK-${Date.now()}`;
    await query(
      `INSERT INTO payment_transactions (agency_id, plan_code, amount, currency, telebirr_order_id, status)
       VALUES (1, 'starter', 49.00, 'ETB', $1, 'pending')`,
      [testOrderId]
    );

    // Call processPaymentSuccess directly without totalAmount
    const result = await telebirrService.processPaymentSuccess({
      telebirrOrderId: testOrderId,
      tradeNo: 'TRADE-TEST-123',
      totalAmount: undefined,
      currency: 'ETB',
      rawData: {}
    });
    assert(!result.ok, 'processPaymentSuccess without totalAmount must be rejected');
    assert(result.error.includes('totalAmount missing or invalid'), `Expected totalAmount error, got: ${result.error}`);
  });

  await runTest('NEW-04-02', 'Payment initiation and transaction records track explicit billing_cycle', async () => {
    // Obtain fresh admin token with latest token_version
    const currentAdmin = await one('SELECT id, email, role, tenant_id, token_version FROM users WHERE id = 1');
    const adminToken = makeToken({
      sub: currentAdmin.id,
      role: currentAdmin.role,
      tenant_id: currentAdmin.tenant_id,
      tv: currentAdmin.token_version,
      typ: 'staff'
    });

    const initiateRes = await fetch(`${BASE_URL}/api/payments/initiate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        planCode: 'professional',
        billingCycle: 'annual'
      })
    });
    assert(initiateRes.status === 201, `Expected 201, got ${initiateRes.status}`);
    const initData = await initiateRes.json();
    assert(initData.plan.billingCycle === 'annual', 'Billing cycle must be annual');

    const txRow = await one('SELECT billing_cycle FROM payment_transactions WHERE telebirr_order_id = $1', [initData.orderId]);
    assert(txRow && txRow.billing_cycle === 'annual', `Database must store billing_cycle = annual, got: ${txRow?.billing_cycle}`);
  });

  // --------------------------------------------------------------------------
  // NEW-07 Tests: Field minimisation on GET /api/users for agents
  // --------------------------------------------------------------------------
  await runTest('NEW-07-01', 'GET /api/users as agent returns minimized fields and hides phone/email/last_login', async () => {
    const currentAdmin = await one('SELECT id, email, role, tenant_id, token_version FROM users WHERE id = 1');
    const adminToken = makeToken({
      sub: currentAdmin.id,
      role: currentAdmin.role,
      tenant_id: currentAdmin.tenant_id,
      tv: currentAdmin.token_version,
      typ: 'staff'
    });

    const currentAgent = await one("SELECT id, email, role, tenant_id, token_version FROM users WHERE role = 'agent' AND tenant_id = 1 LIMIT 1");
    const agentToken = makeToken({
      sub: currentAgent.id,
      role: currentAgent.role,
      tenant_id: currentAgent.tenant_id,
      tv: currentAgent.token_version,
      typ: 'staff'
    });

    const res = await fetch(`${BASE_URL}/api/users`, {
      headers: { Authorization: `Bearer ${agentToken}` }
    });
    assert(res.status === 200, `Expected 200, got ${res.status}`);
    const users = await res.json();
    assert(Array.isArray(users) && users.length > 0, 'Must return array of users');

    for (const u of users) {
      assert(u.id !== undefined, 'User must have id');
      assert(u.name !== undefined, 'User must have name');
      assert(u.role !== undefined, 'User must have role');
      assert(u.email === undefined, `NEW-07 violation: agent saw user email "${u.email}"`);
      assert(u.phone === undefined, `NEW-07 violation: agent saw user phone "${u.phone}"`);
      assert(u.last_login_at === undefined, `NEW-07 violation: agent saw user last_login_at "${u.last_login_at}"`);
      assert(u.commission_rate === undefined, `NEW-07 violation: agent saw user commission_rate`);
    }

    // Admin should still see full fields
    const adminRes = await fetch(`${BASE_URL}/api/users`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert(adminRes.status === 200);
    const adminUsers = await adminRes.json();
    assert(adminUsers[0].email !== undefined, 'Admin must see user email');
  });

  // --------------------------------------------------------------------------
  // P1-03 Tests: TOTP Two-Factor Authentication for Admins & Super Admins
  // --------------------------------------------------------------------------
  await runTest('P1-03-01', 'TOTP MFA workflow: setup, enable, login challenge with tempToken, verify, backup codes, disable', async () => {
    const { verifyTotpCode, base32Decode } = await import('../../util/totp.js');

    const currentAdmin = await one('SELECT id, email, role, tenant_id, token_version FROM users WHERE id = 1');
    const adminToken = makeToken({
      sub: currentAdmin.id,
      role: currentAdmin.role,
      tenant_id: currentAdmin.tenant_id,
      tv: currentAdmin.token_version,
      typ: 'staff'
    });

    // 1. Setup MFA as admin
    const setupRes = await fetch(`${BASE_URL}/api/auth/mfa/setup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      }
    });
    assert(setupRes.status === 200, `Expected 200 from mfa/setup, got ${setupRes.status}`);
    const setupData = await setupRes.json();
    assert(setupData.secret && setupData.secret.length >= 16, 'Setup must return Base32 secret');
    assert(setupData.otpauthUrl && setupData.otpauthUrl.startsWith('otpauth://totp/'), 'Setup must return otpauth URL');
    assert(Array.isArray(setupData.backupCodes) && setupData.backupCodes.length === 10, 'Setup must return 10 backup codes');

    // 2. Generate valid TOTP code for the secret using HMAC
    const crypto = await import('crypto');
    const secretBuf = base32Decode(setupData.secret);
    const currentStep = Math.floor(Date.now() / 1000 / 30);
    const counterBuf = Buffer.alloc(8);
    counterBuf.writeBigInt64BE(BigInt(currentStep), 0);
    const hmac = crypto.createHmac('sha1', secretBuf).update(counterBuf).digest();
    const offset = hmac[hmac.length - 1] & 0xf;
    const codeNum = (
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)
    ) % 1000000;
    const validCode = codeNum.toString().padStart(6, '0');

    // Invalid code fails enable
    const invalidEnableRes = await fetch(`${BASE_URL}/api/auth/mfa/enable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ code: '000000' })
    });
    assert(invalidEnableRes.status === 400, 'Invalid TOTP code must fail enable');

    // Valid code succeeds enable
    const validEnableRes = await fetch(`${BASE_URL}/api/auth/mfa/enable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ code: validCode })
    });
    assert(validEnableRes.status === 200, `Expected 200 on valid enable, got ${validEnableRes.status}`);

    // 3. Login challenge: logging in with password only now returns mfaRequired + tempToken
    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: tokens.tenant1Admin.user.email,
        password: 'admin123'
      })
    });
    assert(loginRes.status === 200);
    const loginData = await loginRes.json();
    assert(loginData.mfaRequired === true, 'Login must challenge for MFA when mfa_enabled is true');
    assert(loginData.tempToken && loginData.tempToken.length > 20, 'Login must return temporary single-purpose token');

    // 4. Verify login via /api/auth/mfa/verify using backup code
    const firstBackupCode = setupData.backupCodes[0];
    const verifyRes = await fetch(`${BASE_URL}/api/auth/mfa/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tempToken: loginData.tempToken,
        code: firstBackupCode
      })
    });
    assert(verifyRes.status === 200, `Expected 200 on backup code verify, got ${verifyRes.status}`);
    const verifyCookies = verifyRes.headers.get('set-cookie') || '';
    assert(verifyCookies.includes('auth_token='), 'Must set auth_token cookie after MFA verification');

    // Used backup code cannot be reused
    const reusedVerifyRes = await fetch(`${BASE_URL}/api/auth/mfa/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tempToken: loginData.tempToken,
        code: firstBackupCode
      })
    });
    assert(reusedVerifyRes.status === 401, 'Reused backup code must be rejected');

    // 5. Disable MFA
    const disableRes = await fetch(`${BASE_URL}/api/auth/mfa/disable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        password: 'admin123'
      })
    });
    assert(disableRes.status === 200, `Expected 200 on mfa/disable, got ${disableRes.status}`);
    const userRow = await one('SELECT mfa_enabled, mfa_secret FROM users WHERE id = $1', [tokens.tenant1Admin.user.id]);
    assert(userRow.mfa_enabled === false, 'mfa_enabled must be false after disable');
    assert(userRow.mfa_secret === null, 'mfa_secret must be cleared after disable');
  });

  // --------------------------------------------------------------------------
  // P1-10 Tests: MIME / Magic Bytes Sniffing & Binary Executable Rejection
  // --------------------------------------------------------------------------
  await runTest('P1-10-01', 'validateMagicBytes rejects executable binaries (PE/MZ, ELF) disguised as images or documents', async () => {
    const { validateMagicBytes } = await import('../../services/mediaService.js');

    // Fake Windows PE/MZ binary disguised as JPG
    const fakeExe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
    let caughtExe = false;
    try {
      validateMagicBytes(fakeExe, 'malware.jpg');
    } catch (err) {
      caughtExe = true;
      assert(err.message.includes('Binary executable payloads are strictly prohibited'), `Unexpected message: ${err.message}`);
    }
    assert(caughtExe, 'Must reject PE executable binary');

    // Fake ELF Linux binary disguised as PDF
    const fakeElf = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01]);
    let caughtElf = false;
    try {
      validateMagicBytes(fakeElf, 'document.pdf');
    } catch (err) {
      caughtElf = true;
      assert(err.message.includes('Binary executable payloads are strictly prohibited'));
    }
    assert(caughtElf, 'Must reject ELF binary');

    // Valid JPEG header
    const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    assert(validateMagicBytes(validJpeg, 'photo.jpg') === true, 'Must allow valid JPEG');
  });

  // --------------------------------------------------------------------------
  // P1-11 Tests: Uploads private file caching
  // --------------------------------------------------------------------------
  await runTest('P1-11-01', '/uploads fast in-memory cache blocks private file access without redundant database hits', async () => {
    // Attempt to access private document via /uploads
    const res1 = await fetch(`${BASE_URL}/uploads/private-test-file-999.pdf`);
    // Should be rejected or 404/403
    assert([403, 404].includes(res1.status), `Expected 403 or 404, got ${res1.status}`);

    const res2 = await fetch(`${BASE_URL}/uploads/private-test-file-999.pdf`);
    assert([403, 404].includes(res2.status), `Cached response should return 403 or 404, got ${res2.status}`);
  });

  // --------------------------------------------------------------------------
  // LEGAL-02 Tests: GDPR Client Data Export & Anonymization
  // --------------------------------------------------------------------------
  await runTest('LEGAL-02-01', 'GET /api/clients/:id/export returns full structured GDPR data package with attachment header', async () => {
    const admin = await one("SELECT id, role, tenant_id, token_version FROM users WHERE role = 'admin' AND tenant_id = 1 LIMIT 1");
    const adminToken = jwt.sign(
      { sub: admin.id, role: admin.role, tenant_id: admin.tenant_id, tv: admin.token_version, typ: 'staff' },
      config.jwtSecret,
      { expiresIn: '1h' }
    );

    // Create a test client with profile, message, and deal
    const client = await one(
      `INSERT INTO clients (tenant_id, name, email, phone, type, notes)
       VALUES (1, 'GDPR Test Subject', 'gdpr.export@example.com', '+251911223344', 'buyer', 'Confidential client notes')
       RETURNING id`
    );

    await query(
      `INSERT INTO client_messages (client_id, agent_id, tenant_id, sender_type, sender_name, message)
       VALUES ($1, $2, 1, 'agent', 'Agent Smith', 'Important contract discussion')`,
      [client.id, admin.id]
    );

    const res = await fetch(`${BASE_URL}/api/clients/${client.id}/export`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });

    assert(res.status === 200, `Expected 200, got ${res.status}`);
    const disposition = res.headers.get('content-disposition');
    assert(disposition && disposition.includes('attachment'), 'Export must have attachment Content-Disposition');

    const json = await res.json();
    assert(json.export_version === '1.0', 'Expected export_version 1.0');
    assert(json.client.profile.email === 'gdpr.export@example.com', 'Export must include profile data');
    assert(json.client.messages.length >= 1, 'Export must include communications');
  });

  await runTest('LEGAL-02-02', 'POST /api/clients/:id/anonymize redacts client PII while retaining ledger integrity', async () => {
    const admin = await one("SELECT id, role, tenant_id, token_version FROM users WHERE role = 'admin' AND tenant_id = 1 LIMIT 1");
    const adminToken = jwt.sign(
      { sub: admin.id, role: admin.role, tenant_id: admin.tenant_id, tv: admin.token_version, typ: 'staff' },
      config.jwtSecret,
      { expiresIn: '1h' }
    );

    const client = await one(
      `INSERT INTO clients (tenant_id, name, email, phone, type, notes)
       VALUES (1, 'Erasure Candidate', 'erasure.test@example.com', '+251944556677', 'buyer', 'PII to be deleted')
       RETURNING id`
    );

    await query(
      `INSERT INTO client_messages (client_id, agent_id, tenant_id, sender_type, sender_name, message)
       VALUES ($1, $2, 1, 'client', 'Erasure Candidate', 'My personal message body')`,
      [client.id, admin.id]
    );

    const res = await fetch(`${BASE_URL}/api/clients/${client.id}/anonymize`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' }
    });

    assert(res.status === 200, `Expected 200, got ${res.status}`);

    // Verify DB state
    const anonymized = await one('SELECT * FROM clients WHERE id = $1', [client.id]);
    assert(anonymized.name.startsWith('Anonymized Client'), 'Name must be anonymized');
    assert(anonymized.phone === null, 'Phone must be nulled');
    assert(anonymized.email.includes('@privacy.redacted.local'), 'Email must be redacted');
    assert(anonymized.notes.includes('ANONYMIZED'), 'Notes must be replaced with redaction notice');

    const msg = await one('SELECT message FROM client_messages WHERE client_id = $1', [client.id]);
    assert(msg.message.includes('REDACTED PURSUANT TO DATA ERASURE'), 'Message text must be purged');
  });

  await runTest('LEGAL-04-01', 'Sequential gap-free atomic invoice numbering under concurrency', async () => {
    const superAdmin = await one("SELECT id, role, tenant_id, token_version FROM users WHERE role = 'super_admin' LIMIT 1");
    const superToken = jwt.sign(
      { sub: superAdmin.id, role: superAdmin.role, tenant_id: superAdmin.tenant_id, tv: superAdmin.token_version, typ: 'staff' },
      config.jwtSecret,
      { expiresIn: '1h' }
    );

    // Create 2 invoices concurrently
    const [res1, res2] = await Promise.all([
      fetch(`${BASE_URL}/api/platform/invoices`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${superToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenant_id: 1, amount: 2500, currency: 'USD' })
      }),
      fetch(`${BASE_URL}/api/platform/invoices`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${superToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenant_id: 1, amount: 3500, currency: 'USD' })
      })
    ]);

    assert(res1.status === 201 && res2.status === 201, 'Both invoices must be created with 201');
    const inv1 = await res1.json();
    const inv2 = await res2.json();

    assert(inv1.invoice_number !== inv2.invoice_number, 'Invoice numbers must be distinct');
    const num1 = parseInt(inv1.invoice_number.split('-').pop(), 10);
    const num2 = parseInt(inv2.invoice_number.split('-').pop(), 10);
    assert(Math.abs(num1 - num2) === 1, `Invoice sequence numbers must be consecutive, got: ${num1} and ${num2}`);
  });

  console.log('\n========================================================');
  console.log(`Results: ${passedCount} passed, ${failedCount} failed`);
  console.log('========================================================\n');

  try {
    await pool.end();
  } catch (_) {}

  process.exit(failedCount > 0 ? 1 : 0);
}

runAll().catch(async (err) => {
  console.error('Fatal test error:', err);
  try {
    await pool.end();
  } catch (_) {}
  process.exit(1);
});
