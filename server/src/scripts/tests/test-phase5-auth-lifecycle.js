import assert from 'assert';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { one, query, pool } from '../../db.js';
import config from '../../config.js';
import { evaluateSubscriptionLifecycle } from '../../services/subscriptionLifecycleService.js';

const API = 'http://localhost:4001/api';

async function runTest() {
  console.log('🧪 Starting Phase 5 Auth Completeness & Subscription Lifecycle Verification Suite...\n');

  // =========================================================================
  // 1. Account Lockout & Brute-Force Defense
  // =========================================================================
  console.log('🔒 1. Testing Account Lockout After 5 Failed Login Attempts...');

  const lockoutEmail = `lockout_test_${Date.now()}@example.com`;
  const initialHash = await bcrypt.hash('CorrectPass123', 10);
  const lockUser = await one(
    `INSERT INTO users (name, email, password_hash, role, active, failed_login_attempts, token_version)
     VALUES ($1, $2, $3, 'agent', true, 0, 1) RETURNING *`,
    ['Lockout Test User', lockoutEmail, initialHash]
  );

  // Send 4 failed login attempts -> all 401
  for (let i = 1; i <= 4; i++) {
    const res = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: lockoutEmail, password: 'WrongPassword' })
    });
    assert.strictEqual(res.status, 401, `Attempt ${i} should return 401`);
  }
  console.log('   ✓ 4 consecutive failed attempts recorded (HTTP 401)');

  // 5th failed attempt -> 429 Too Many Requests (Account Locked)
  const lockRes = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: lockoutEmail, password: 'WrongPassword' })
  });
  assert.strictEqual(lockRes.status, 429, '5th failed attempt should trigger account lockout (HTTP 429)');
  const lockData = await lockRes.json();
  assert.ok(lockData.error.includes('Account locked'), 'Lockout error message returned');
  console.log('   ✓ Account successfully locked after 5th attempt (HTTP 429)');

  // Subsequent attempt (even with correct password) should still be rejected while locked
  const lockedTry = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: lockoutEmail, password: 'CorrectPass123' })
  });
  assert.strictEqual(lockedTry.status, 429, 'Locked account must reject logins even with correct credentials');
  console.log('   ✓ Login rejected during active lockout window');

  // Unlock user
  await query(`UPDATE users SET failed_login_attempts = 0, locked_until = null WHERE id = $1`, [lockUser.id]);
  const unlockTry = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: lockoutEmail, password: 'CorrectPass123' })
  });
  assert.strictEqual(unlockTry.status, 200, 'Unlocked user should authenticate successfully');
  console.log('   ✓ Normal login restored upon lockout clearing (HTTP 200)');

  // =========================================================================
  // 2. Session Revocation via token_version
  // =========================================================================
  console.log('\n🎟️ 2. Testing Instant Session Revocation via token_version...');

  const loginData = await unlockTry.json();
  const activeToken = loginData.token;

  // Verify active token works
  const meRes = await fetch(`${API}/auth/me`, {
    headers: { Authorization: `Bearer ${activeToken}` }
  });
  assert.strictEqual(meRes.status, 200, 'Active token should access /api/auth/me');
  console.log('   ✓ Session token verified (HTTP 200)');

  // Call /logout to bump token_version and invalidate active sessions
  const logoutRes = await fetch(`${API}/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${activeToken}` }
  });
  assert.strictEqual(logoutRes.status, 200, 'Logout request should succeed');
  console.log('   ✓ User logged out, token_version incremented');

  // Verify previous token is immediately rejected
  const revokedRes = await fetch(`${API}/auth/me`, {
    headers: { Authorization: `Bearer ${activeToken}` }
  });
  assert.strictEqual(revokedRes.status, 401, 'Revoked token must be rejected with HTTP 401');
  const revokedData = await revokedRes.json();
  assert.ok(revokedData.error.includes('Session has been invalidated'), 'Session invalidation confirmed');
  console.log('   ✓ Revoked token rejected with HTTP 401');

  // =========================================================================
  // 3. Forgot-Password & Reset-Password Flow
  // =========================================================================
  console.log('\n📧 3. Testing Forgot-Password & Cryptographic Reset Flow...');

  // 3a. Forgot password request
  const forgotRes = await fetch(`${API}/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: lockoutEmail })
  });
  assert.strictEqual(forgotRes.status, 200);
  console.log('   ✓ Forgot-password request processed with generic enumeration-safe response');

  // 3b. Read token from database
  const userWithToken = await one(`SELECT password_reset_token, password_reset_expires_at FROM users WHERE id = $1`, [lockUser.id]);
  assert.ok(userWithToken.password_reset_token, 'Reset token hash must be set in database');
  assert.ok(new Date(userWithToken.password_reset_expires_at) > new Date(), 'Expiration must be in future');

  // To simulate the client having the raw token, we directly test with a known token
  const crypto = await import('crypto');
  const rawToken = crypto.randomBytes(32).toString('hex');
  const rawHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  await query(`UPDATE users SET password_reset_token = $1, password_reset_expires_at = now() + INTERVAL '1 hour' WHERE id = $2`, [rawHash, lockUser.id]);

  // 3c. Complete password reset
  const resetRes = await fetch(`${API}/auth/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: rawToken, new_password: 'NewSuperSecurePass456!' })
  });
  assert.strictEqual(resetRes.status, 200);
  console.log('   ✓ Password reset completed successfully');

  // 3d. Verify old password fails and new password succeeds
  const oldLoginRes = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: lockoutEmail, password: 'CorrectPass123' })
  });
  assert.strictEqual(oldLoginRes.status, 401, 'Old password must no longer authenticate');

  const newLoginRes = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: lockoutEmail, password: 'NewSuperSecurePass456!' })
  });
  assert.strictEqual(newLoginRes.status, 200, 'New password authenticates successfully');
  console.log('   ✓ New credentials verified and old credentials deactivated');

  // =========================================================================
  // 4. Honeypot Bot Suppression
  // =========================================================================
  console.log('\n🍯 4. Testing Honeypot Bot Suppression on Public Endpoints...');

  const botInquiryEmail = `bot_spam_${Date.now()}@spambot.net`;
  const botRes = await fetch(`${API}/public/inquiries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Automated Spambot',
      email: botInquiryEmail,
      message: 'Buy cheap watches online',
      _hp: 'http://spam-link.ru' // Honeypot trap filled
    })
  });
  assert.strictEqual(botRes.status, 200, 'Honeypot submission should return silent success to fool bots');

  const leadInDb = await one(`SELECT id FROM leads WHERE email = $1`, [botInquiryEmail]);
  assert.strictEqual(leadInDb, null, 'Spam inquiry with honeypot filled MUST NOT be written to database');
  console.log('   ✓ Bot submission absorbed silently without polluting CRM database');

  // =========================================================================
  // 5. Subscription Lifecycle Automation & Grace Period Access Controls
  // =========================================================================
  console.log('\n⏱️ 5. Testing Subscription Lifecycle & Grace Period Enforcement...');

  // Create a test organization with an expired subscription
  const testOrg = await one(
    `INSERT INTO organizations (name, slug, status, account_type)
     VALUES ($1, $2, 'active', 'agency') RETURNING *`,
    [`Lifecycle Agency ${Date.now()}`, `lifecycle-${Date.now()}`]
  );

  const testSub = await one(
    `INSERT INTO tenant_subscriptions (tenant_id, plan_id, status, billing_cycle, current_period_start, current_period_end)
     VALUES ($1, 2, 'active', 'monthly', now() - INTERVAL '31 days', now() - INTERVAL '1 day') RETURNING *`,
    [testOrg.id]
  );

  const orgAdmin = await one(
    `INSERT INTO users (name, email, password_hash, role, active, tenant_id, token_version)
     VALUES ($1, $2, $3, 'admin', true, $4, 1) RETURNING *`,
    ['Lifecycle Admin', `admin_life_${Date.now()}@example.com`, initialHash, testOrg.id]
  );

  // Run lifecycle check
  const lifecycleSummary = await evaluateSubscriptionLifecycle();
  assert.ok(lifecycleSummary.markedPastDue >= 1, 'At least 1 tenant should transition to past_due');

  // Verify org status in DB is past_due with 7-day grace period
  const updatedOrg = await one(`SELECT status, grace_period_ends_at FROM organizations WHERE id = $1`, [testOrg.id]);
  assert.strictEqual(updatedOrg.status, 'past_due', 'Expired org must be marked past_due');
  assert.ok(updatedOrg.grace_period_ends_at, 'Grace period end date must be populated');
  console.log(`   ✓ Expired subscription automatically transitioned to past_due (Grace period: ${new Date(updatedOrg.grace_period_ends_at).toLocaleDateString()})`);

  // Verify audit trail recorded in subscription_events
  const subEvent = await one(
    `SELECT * FROM subscription_events WHERE tenant_id = $1 AND event_type = 'past_due' ORDER BY created_at DESC LIMIT 1`,
    [testOrg.id]
  );
  assert.ok(subEvent, 'Subscription event audit record must exist');
  console.log('   ✓ Audit event logged in subscription_events table');

  // 5b. Test requireActiveSubscription enforcement on past_due tenant
  const tenantAdminToken = jwt.sign(
    { sub: orgAdmin.id, role: orgAdmin.role, tenant_id: testOrg.id, tv: 1, typ: 'staff' },
    config.jwtSecret,
    { expiresIn: '1h' }
  );

  // Read request (GET /api/properties) -> should SUCCEED in read-only mode
  const readRes = await fetch(`${API}/properties`, {
    headers: { Authorization: `Bearer ${tenantAdminToken}` }
  });
  assert.strictEqual(readRes.status, 200, 'Past-due tenant in grace period must be granted read access');
  console.log('   ✓ Read-only GET /api/properties allowed during grace period (HTTP 200)');

  // Write request (POST /api/properties) -> must be BLOCKED with HTTP 402 Payment Required
  const writeRes = await fetch(`${API}/properties`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tenantAdminToken}`
    },
    body: JSON.stringify({
      title: 'Should Be Blocked Property',
      type: 'apartment',
      listing_type: 'sale',
      price: 150000
    })
  });
  assert.strictEqual(writeRes.status, 402, 'Write attempt during past_due grace period must be blocked with HTTP 402');
  const writeErr = await writeRes.json();
  assert.strictEqual(writeErr.code, 'SUBSCRIPTION_PAST_DUE_READ_ONLY');
  console.log('   ✓ Write POST /api/properties blocked with HTTP 402 SUBSCRIPTION_PAST_DUE_READ_ONLY');

  // 5c. Super Admin Records Payment & Reactivates Workspace
  console.log('\n💳 6. Testing Super Admin Payment Recording & Full Reactivation...');
  const saUser = await one(`SELECT id, role, token_version FROM users WHERE role = 'super_admin' LIMIT 1`);
  const saToken = jwt.sign({ sub: saUser.id, role: 'super_admin', tv: saUser.token_version || 1, typ: 'staff' }, config.jwtSecret, { expiresIn: '1h' });

  const payRes = await fetch(`${API}/platform/organizations/${testOrg.id}/subscription/override`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${saToken}`
    },
    body: JSON.stringify({
      action: 'record_payment',
      amount: '500.00 USD',
      months: 1,
      payment_method: 'bank_transfer',
      notes: 'Monthly renewal confirmed'
    })
  });
  assert.strictEqual(payRes.status, 200, 'Super Admin payment override should succeed');

  const reactivatedOrg = await one(`SELECT status FROM organizations WHERE id = $1`, [testOrg.id]);
  assert.strictEqual(reactivatedOrg.status, 'active', 'Organization should be restored to active');
  console.log('   ✓ Payment recorded, organization status restored to active');

  // Verify write access is restored for the tenant
  const restoredWriteRes = await fetch(`${API}/properties`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tenantAdminToken}`
    },
    body: JSON.stringify({
      title: 'Post-Payment Restored Property',
      type: 'apartment',
      listing_type: 'sale',
      price: 200000
    })
  });
  assert.strictEqual(restoredWriteRes.status, 201, 'Write access must be restored after payment');
  console.log('   ✓ Full write access successfully restored (HTTP 201 Created)');

  // Clean up test data
  await query(`DELETE FROM properties WHERE tenant_id = $1`, [testOrg.id]);
  await query(`DELETE FROM users WHERE id IN ($1, $2)`, [lockUser.id, orgAdmin.id]);
  await query(`DELETE FROM tenant_subscriptions WHERE tenant_id = $1`, [testOrg.id]);
  await query(`DELETE FROM subscription_events WHERE tenant_id = $1`, [testOrg.id]);
  await query(`DELETE FROM organizations WHERE id = $1`, [testOrg.id]);

  console.log('\n🎉 ALL PHASE 5 AUTH & SUBSCRIPTION LIFECYCLE TESTS PASSED!\n');
  await pool.end();
}

runTest().catch((err) => {
  console.error('\n❌ Phase 5 Test Failed:', err);
  process.exit(1);
});
