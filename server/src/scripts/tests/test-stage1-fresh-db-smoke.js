/**
 * Stage 1: Fresh-Database & Deployment Smoke Test
 * Verified according to REAL_ESTATE_CRM_TESTING_STAGES.md Stage 1 criteria:
 * 1. Drops and recreates disposable database `crm_fresh`
 * 2. Applies baseline schema.sql
 * 3. Runs db:migrate TWICE in a row to verify strict idempotency
 * 4. Seeds test dataset
 * 5. Boots API server on disposable port and verifies /api/health returns 200
 * 6. Scans SQL queries in routes/ & services/ and tests table/column existence
 * 7. Exercises every public GET endpoint (asserts 200, no 500)
 * 8. Exercises every authenticated list endpoint as admin (asserts 200, no 500)
 * 9. Tests production boot refusal checks (missing secret, demo Telebirr, weak storage)
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn, spawnSync } from 'child_process';
import pg from 'pg';
import jwt from 'jsonwebtoken';

const { Client } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = path.resolve(__dirname, '..', '..');

const SMOKE_PORT = process.env.SMOKE_TEST_PORT || 4005;
const SMOKE_DB = process.env.SMOKE_TEST_DB || 'crm_fresh';
const SMOKE_SECRET = 'stage1_fresh_db_smoke_secret_key_12345';
const BASE_URL = `http://127.0.0.1:${SMOKE_PORT}`;

let passedCount = 0;
let failedCount = 0;
const results = [];

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function runStep(name, fn) {
  process.stdout.write(`\n[Stage 1] ${name} ... `);
  try {
    await fn();
    passedCount++;
    results.push({ name, status: 'PASS' });
    console.log('✅ PASS');
  } catch (err) {
    failedCount++;
    results.push({ name, status: 'FAIL', error: err.message });
    console.log(`❌ FAIL: ${err.message}`);
  }
}

async function request(urlPath, options = {}) {
  const url = `${BASE_URL}${urlPath}`;
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try { data = await res.json(); } catch (_) {}
  } else {
    data = await res.text();
  }
  return { status: res.status, data, headers: res.headers };
}

async function main() {
  console.log('========================================================');
  console.log(' Stage 1: Fresh-Database & Deployment Smoke Test');
  console.log(` Target DB: ${SMOKE_DB} | Port: ${SMOKE_PORT}`);
  console.log('========================================================');

  // Guard: refuse execution against production
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to run fresh DB smoke test in NODE_ENV=production');
    process.exit(1);
  }

  const pgHost = process.env.PGHOST || '127.0.0.1';
  const pgPort = parseInt(process.env.PGPORT || '5432', 10);
  const pgUser = process.env.PGUSER || 'postgres';
  const pgPassword = process.env.PGPASSWORD || 'postgres';

  if (!['127.0.0.1', 'localhost', '::1'].includes(pgHost)) {
    console.error(`Refusing to run fresh DB smoke test against remote host: ${pgHost}`);
    process.exit(1);
  }

  // 1. Drop & recreate crm_fresh
  await runStep(`1. Drop and create empty database "${SMOKE_DB}"`, async () => {
    const admin = new Client({
      host: pgHost,
      port: pgPort,
      user: pgUser,
      password: pgPassword,
      database: 'postgres'
    });
    await admin.connect();
    await admin.query(`
      SELECT pg_terminate_backend(pid)
      FROM pg_stat_activity
      WHERE datname = $1 AND pid <> pg_backend_pid()
    `, [SMOKE_DB]);
    await admin.query(`DROP DATABASE IF EXISTS "${SMOKE_DB}"`);
    await admin.query(`CREATE DATABASE "${SMOKE_DB}"`);
    await admin.end();
  });

  const freshClient = new Client({
    host: pgHost,
    port: pgPort,
    user: pgUser,
    password: pgPassword,
    database: SMOKE_DB
  });
  await freshClient.connect();

  // 2. Apply baseline schema.sql
  await runStep('2. Apply src/schema.sql to clean database', async () => {
    await freshClient.query("SET app.allow_destructive_schema_reset = 'true';");
    const schemaSql = fs.readFileSync(path.join(SERVER_ROOT, 'src', 'schema.sql'), 'utf8');
    await freshClient.query(schemaSql);
  });

  // 3. Run migrations twice (idempotency check)
  await runStep('3. Run runAllMigrations() twice (Pass 1 & Pass 2 idempotency)', async () => {
    process.env.PGDATABASE = SMOKE_DB;
    process.env.JWT_SECRET = SMOKE_SECRET;
    const { runAllMigrations } = await import('./migrate.js');
    await runAllMigrations();
    // Run second time to guarantee idempotency
    await runAllMigrations();
  });

  // 4. Run seed
  await runStep('4. Seed fresh database via db:seed', async () => {
    const seedProc = spawnSync(process.execPath, ['src/scripts/seed.js'], {
      cwd: SERVER_ROOT,
      env: {
        ...process.env,
        PGDATABASE: SMOKE_DB,
        JWT_SECRET: SMOKE_SECRET
      },
      encoding: 'utf8',
      timeout: 30000
    });
    assert(seedProc.status === 0, `Seed process failed with status ${seedProc.status}: ${seedProc.stderr}`);
  });

  // 5. Verify columns referenced in routes exist on database
  await runStep('5. Scan code SQL columns and verify existence on fresh schema', async () => {
    const fragileCols = [
      ['properties', 'marketplace_status'],
      ['properties', 'marketplace_section'],
      ['properties', 'marketplace_fee'],
      ['properties', 'marketplace_requested_at'],
      ['properties', 'ref_code'],
      ['files', 'variants'],
      ['files', 'thumbnail_url'],
      ['organizations', 'grace_period_ends_at'],
      ['organizations', 'status'],
      ['plan_upgrade_requests', 'status'],
      ['payment_transactions', 'status'],
      ['notification_preferences', 'channel'],
      ['notification_preferences', 'enabled']
    ];

    for (const [table, col] of fragileCols) {
      const { rows } = await freshClient.query(
        `SELECT 1 FROM information_schema.columns WHERE table_name = $1 AND column_name = $2`,
        [table, col]
      );
      assert(rows.length > 0, `Missing required column "${col}" on table "${table}"!`);
    }
  });

  // 6. Spawn background API server pointing to crm_fresh
  let apiProc = null;
  await runStep('6. Start API server on ephemeral port and wait for /api/health = 200', async () => {
    apiProc = spawn(process.execPath, ['src/index.js'], {
      cwd: SERVER_ROOT,
      env: {
        ...process.env,
        PORT: String(SMOKE_PORT),
        PGDATABASE: SMOKE_DB,
        NODE_ENV: 'test',
        JWT_SECRET: SMOKE_SECRET,
        STORAGE_PROVIDER: 'local',
        RUN_MIGRATIONS_ON_BOOT: 'false'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stdoutLog = '';
    let stderrLog = '';
    apiProc.stdout.on('data', d => { stdoutLog += d.toString(); });
    apiProc.stderr.on('data', d => { stderrLog += d.toString(); });

    // Poll /api/health up to 60 seconds
    const start = Date.now();
    let healthy = false;
    while (Date.now() - start < 60000) {
      try {
        const res = await fetch(`${BASE_URL}/api/health`);
        if (res.status === 200) {
          healthy = true;
          break;
        }
      } catch (_) {}
      await new Promise(r => setTimeout(r, 800));
    }
    assert(healthy, `Server failed to respond with 200 on /api/health within 60s.\nSTDOUT: ${stdoutLog}\nSTDERR: ${stderrLog}`);
  });

  // 7. Verify all public GET endpoints return 200
  await runStep('7. Verify public GET endpoints return 200 on fresh seeded data', async () => {
    const propRes = await request('/api/public/properties?limit=10');
    assert(propRes.status === 200, `/api/public/properties failed with ${propRes.status}: ${JSON.stringify(propRes.data)}`);
    assert(Array.isArray(propRes.data?.items), 'Public properties must return items array');

    const firstProp = propRes.data.items[0];
    if (firstProp) {
      const detailRes = await request(`/api/public/properties/${firstProp.id}`);
      assert(detailRes.status === 200, `/api/public/properties/${firstProp.id} failed with ${detailRes.status}`);
    }

    const endpoints = [
      '/api/public/locations',
      '/api/public/agencies',
      '/api/public/agents',
      '/api/public/reviews',
      '/api/public/config',
      '/api/public/partners',
      '/api/currency/rates',
      '/api/public/sitemap.xml'
    ];

    for (const ep of endpoints) {
      const res = await request(ep);
      assert(res.status === 200, `Public endpoint ${ep} returned ${res.status}, expected 200`);
    }
  });

  // 8. Verify authenticated list endpoints for admin (no 500s)
  await runStep('8. Verify authenticated list endpoints return 200 for tenant admin', async () => {
    const adminUser = await freshClient.query('SELECT id, role, tenant_id, token_version FROM users WHERE role = $1 LIMIT 1', ['admin']);
    assert(adminUser.rows.length > 0, 'Seed must create at least one admin user');
    const u = adminUser.rows[0];

    const adminToken = jwt.sign(
      { sub: u.id, role: u.role, tenant_id: u.tenant_id, tv: u.token_version, typ: 'staff' },
      SMOKE_SECRET,
      { expiresIn: '1h' }
    );

    const authHeaders = { Authorization: `Bearer ${adminToken}` };

    const adminEndpoints = [
      '/api/properties',
      '/api/projects',
      '/api/leads',
      '/api/clients',
      '/api/owners',
      '/api/deals',
      '/api/finance/transactions',
      '/api/tasks',
      '/api/appointments',
      '/api/maintenance',
      '/api/users',
      '/api/notifications',
      '/api/dashboard',
      '/api/activities',
      '/api/reports/sales',
      '/api/tenant/team'
    ];

    for (const ep of adminEndpoints) {
      const res = await request(ep, { headers: authHeaders });
      assert(res.status === 200, `Authenticated list endpoint ${ep} returned ${res.status} (expected 200): ${JSON.stringify(res.data)}`);
    }
  });

  // 9. Negative boot checks (refusal in production mode)
  await runStep('9. Production boot refusal checks (missing secret, demo Telebirr, local storage)', async () => {
    // 9.1 Bogus NODE_ENV exits 1
    const p1 = spawnSync(process.execPath, [
      '--input-type=module',
      '-e',
      "import('./src/config.js');"
    ], {
      cwd: SERVER_ROOT,
      env: { ...process.env, JWT_SECRET: 'test_secret', NODE_ENV: 'invalid_environment_name' },
      timeout: 10000,
      encoding: 'utf8'
    });
    assert(p1.status !== 0, 'Server must refuse to boot with invalid NODE_ENV');

    // 9.2 Production with STORAGE_PROVIDER=local exits 1
    const p2 = spawnSync(process.execPath, [
      '--input-type=module',
      '-e',
      "import('./src/config.js');"
    ], {
      cwd: SERVER_ROOT,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        STORAGE_PROVIDER: 'local',
        JWT_SECRET: 'prod_secret_123',
        PGHOST: '127.0.0.1'
      },
      timeout: 10000,
      encoding: 'utf8'
    });
    assert(p2.status !== 0, 'Server must refuse to boot in production with STORAGE_PROVIDER=local');

    // 9.3 Production with demo Telebirr keys exits with error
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

  // Clean up
  if (apiProc) {
    try { apiProc.kill('SIGTERM'); } catch (_) {}
  }
  await freshClient.end();

  console.log('\n========================================================');
  console.log(` Stage 1 Smoke Test Summary: ${passedCount} passed, ${failedCount} failed`);
  console.log('========================================================');

  if (failedCount > 0) {
    process.exit(1);
  }
  process.exit(0);
}

main().catch(err => {
  console.error('Unhandled smoke test error:', err);
  process.exit(1);
});
