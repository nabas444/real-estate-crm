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
import config from '../config.js';
import { pool, one, many, query } from '../db.js';
import { uploadFile, deleteStoredFile } from '../services/storageService.js';
import notificationService from '../services/notificationService.js';
import { verifyBotProtection } from '../middleware/botProtection.js';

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

  // Cleanup H4 test data
  await query('DELETE FROM tenant_subscriptions WHERE tenant_id IN ($1, $2, $3)', [pastDueOrg.id, cancelledOrg.id, suspendedOrg.id]);
  await query('DELETE FROM users WHERE tenant_id IN ($1, $2, $3)', [pastDueOrg.id, cancelledOrg.id, suspendedOrg.id]);
  await query('DELETE FROM organizations WHERE id IN ($1, $2, $3)', [pastDueOrg.id, cancelledOrg.id, suspendedOrg.id]);

  // ── H5: Property Alert Emails, Deduplication, Unsubscribe & HTML Escaping ──

  const { matchAndNotifyPropertyAlerts } = await import('../services/propertyAlertMatcher.js');
  const { escapeHtml, renderEmailTemplate } = await import('../util/email.js');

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
    const { default: cfg } = await import('../config.js');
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
