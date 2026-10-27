import 'dotenv/config';
import { one, many, query } from '../../db.js';
import config from '../../config.js';
import { signToken } from '../../middleware/auth.js';
import { reconcilePendingUpgradeRequests, applyPlanChangeToTenant } from '../../services/planUpgradeService.js';
import notificationService from '../../services/notificationService.js';

const API_BASE = `http://127.0.0.1:${config.port || 4001}/api`;

function assert(condition, message) {
  if (!condition) {
    console.error(`❌ ASSERTION FAILED: ${message}`);
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
  console.log(`✅ ${message}`);
}

async function runTests() {
  console.log('\n======================================================');
  console.log('STARTING VERIFICATION: BUG 1 & BUG 2 TEST SUITE');
  console.log('======================================================\n');

  // Fetch plans
  const starter = await one("SELECT * FROM plans WHERE code = 'starter'");
  const professional = await one("SELECT * FROM plans WHERE code = 'professional'");
  const enterprise = await one("SELECT * FROM plans WHERE code = 'enterprise'");
  const solo = await one("SELECT * FROM plans WHERE code = 'solo'");

  assert(starter && professional && enterprise && solo, 'All 4 subscription tiers exist in database');

  // Test users
  // Superadmin (user 6)
  const superadmin = await one("SELECT * FROM users WHERE role = 'super_admin' LIMIT 1");
  // Agency Admin (Apex Realty, tenant_id = 2)
  const agencyAdmin = await one("SELECT * FROM users WHERE email = 'admin@apexrealty.test'");
  const testTenantId = agencyAdmin.tenant_id;

  console.log(`Using Superadmin: ${superadmin.email} (ID: ${superadmin.id})`);
  console.log(`Using Agency Admin: ${agencyAdmin.email} (Tenant ID: ${testTenantId})`);

  // Sign tokens directly for Superadmin and Agency Admin
  const saToken = signToken(superadmin);
  const agencyToken = signToken(agencyAdmin);

  // Cleanup any leftover test requests/notifications for clean baseline
  await query('DELETE FROM plan_upgrade_requests WHERE tenant_id = $1', [testTenantId]);
  await query("DELETE FROM notifications WHERE user_id IN ($1, $2) AND (title LIKE '%Upgrade%' OR title LIKE '%Plan%')", [superadmin.id, agencyAdmin.id]);

  // Set agency baseline: Starter plan
  await query("UPDATE organizations SET max_users = $1, max_properties = $2 WHERE id = $3", [starter.max_users, starter.max_properties, testTenantId]);
  await query("UPDATE tenant_subscriptions SET plan_id = $1, status = 'active' WHERE tenant_id = $2", [starter.id, testTenantId]);

  console.log('\n------------------------------------------------------');
  console.log('TEST 1: Agency submits Upgrade Request -> Notifications with Metadata');
  console.log('------------------------------------------------------');
  const submitRes = await fetch(`${API_BASE}/tenant/upgrade-request`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${agencyToken}`
    },
    body: JSON.stringify({
      requested_plan_id: professional.id,
      notes: 'Need 25 staff seats for rapid expansion'
    })
  });
  const submitData = await submitRes.json();
  assert(submitRes.ok, 'Upgrade request submitted successfully');
  assert(submitData.request.status === 'pending', 'Request status is pending');
  assert(submitData.request.requested_plan_id === professional.id, 'Requested plan is Professional');

  // Verify Superadmin received in-app notification with rich metadata and /admin/plans link
  const saNotifs = await many(
    "SELECT * FROM notifications WHERE user_id = $1 AND (title LIKE '%Upgrade%' OR title LIKE '%Plan%') ORDER BY created_at DESC LIMIT 5",
    [superadmin.id]
  );
  assert(saNotifs.length > 0, 'Superadmin received in-app notification for upgrade request');
  const upgradeNotif = saNotifs[0];
  assert(upgradeNotif.link === '/admin/plans', `Superadmin notification link is /admin/plans (got: ${upgradeNotif.link})`);
  assert(upgradeNotif.metadata && typeof upgradeNotif.metadata === 'object', 'Notification contains metadata object');
  assert(upgradeNotif.metadata.requested_plan_name === professional.name, `Metadata requested_plan_name is ${professional.name}`);
  assert(upgradeNotif.metadata.agency_name === 'Apex Realty Group', `Metadata agency_name matches`);
  assert(upgradeNotif.metadata.notes === 'Need 25 staff seats for rapid expansion', 'Metadata contains requester notes');

  console.log('\n------------------------------------------------------');
  console.log('TEST 2 (Bug 2a): Regular Plan Edit Matches Request -> Auto-Approved');
  console.log('------------------------------------------------------');
  // Superadmin changes agency plan to Professional via PUT /api/platform/organizations/:id
  const orgEditRes = await fetch(`${API_BASE}/platform/organizations/${testTenantId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${saToken}`
    },
    body: JSON.stringify({
      plan_id: professional.id
    })
  });
  assert(orgEditRes.ok, 'Superadmin changed tenant plan to Professional via PUT /platform/organizations/:id');

  // Verify pending request was auto-approved
  const reqRowAfterEdit = await one('SELECT * FROM plan_upgrade_requests WHERE id = $1', [submitData.request.id]);
  assert(reqRowAfterEdit.status === 'approved', `Upgrade request auto-resolved to 'approved' (got: ${reqRowAfterEdit.status})`);
  assert(reqRowAfterEdit.reviewed_by === superadmin.id, `Reviewed by superadmin ID ${superadmin.id}`);
  assert(reqRowAfterEdit.reviewed_at !== null, 'Reviewed at timestamp recorded');

  // Verify organizations quotas updated to Professional
  const orgAfterEdit = await one('SELECT max_users, max_properties FROM organizations WHERE id = $1', [testTenantId]);
  assert(orgAfterEdit.max_users === professional.max_users, `organizations.max_users matched Professional (${professional.max_users})`);
  assert(orgAfterEdit.max_properties === professional.max_properties, `organizations.max_properties matched Professional (${professional.max_properties})`);

  // Verify agency admin received approval notification with /billing link and metadata
  const agencyNotifs = await many(
    "SELECT * FROM notifications WHERE user_id = $1 AND (title LIKE '%Upgrade%' OR title LIKE '%Plan%') ORDER BY created_at DESC LIMIT 5",
    [agencyAdmin.id]
  );
  assert(agencyNotifs.length > 0, 'Agency admin received in-app notification');
  const agencyDecisionNotif = agencyNotifs[0];
  assert(agencyDecisionNotif.link === '/billing', `Agency admin notification link is /billing (got: ${agencyDecisionNotif.link})`);
  assert(agencyDecisionNotif.metadata.decision === 'approved', `Notification decision is approved`);
  assert(agencyDecisionNotif.metadata.requested_plan_name === professional.name, `Notification metadata requested_plan_name is ${professional.name}`);

  // Verify agency billing GET /api/tenant/billing shows new plan and quotas
  const billingRes = await fetch(`${API_BASE}/tenant/billing`, {
    headers: { 'Authorization': `Bearer ${agencyToken}` }
  });
  const billingData = await billingRes.json();
  assert(billingData.subscription.plan_id === professional.id, 'Billing subscription reports Professional plan');
  assert(billingData.usage.max_users === professional.max_users, `Billing usage max_users is ${professional.max_users}`);
  assert(billingData.usage.max_properties === professional.max_properties, `Billing usage max_properties is ${professional.max_properties}`);

  console.log('\n------------------------------------------------------');
  console.log('TEST 3 (Bug 2b): Regular Plan Edit to Different Plan -> Superseded');
  console.log('------------------------------------------------------');
  // First, submit a new request for Enterprise
  const req2Res = await fetch(`${API_BASE}/tenant/upgrade-request`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${agencyToken}`
    },
    body: JSON.stringify({
      requested_plan_id: enterprise.id,
      notes: 'Requesting enterprise tier'
    })
  });
  const req2Data = await req2Res.json();
  assert(req2Res.ok, 'Submitted request for Enterprise');
  assert(req2Data.request.status === 'pending', 'Request 2 is pending');

  // Superadmin edits subscription via PUT /api/platform/subscriptions/:id to Starter (downgrade / different)
  const currentSub = await one('SELECT id FROM tenant_subscriptions WHERE tenant_id = $1', [testTenantId]);
  const subEditRes = await fetch(`${API_BASE}/platform/subscriptions/${currentSub.id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${saToken}`
    },
    body: JSON.stringify({
      plan_id: starter.id
    })
  });
  assert(subEditRes.ok, 'Superadmin changed subscription to Starter via PUT /platform/subscriptions/:id');

  // Verify request 2 was marked 'superseded'
  const req2AfterEdit = await one('SELECT * FROM plan_upgrade_requests WHERE id = $1', [req2Data.request.id]);
  assert(req2AfterEdit.status === 'superseded', `Upgrade request marked 'superseded' (got: ${req2AfterEdit.status})`);
  assert(req2AfterEdit.reviewed_by === superadmin.id, 'Reviewed by superadmin');
  assert(req2AfterEdit.reviewed_at !== null, 'Reviewed at recorded');
  assert(req2AfterEdit.admin_notes.toLowerCase().includes('superseded'), `Admin notes indicate supersession: "${req2AfterEdit.admin_notes}"`);

  // Verify quotas synced to Starter
  const orgAfterSubEdit = await one('SELECT max_users, max_properties FROM organizations WHERE id = $1', [testTenantId]);
  assert(orgAfterSubEdit.max_users === starter.max_users, `organizations.max_users synced to Starter (${starter.max_users})`);
  assert(orgAfterSubEdit.max_properties === starter.max_properties, `organizations.max_properties synced to Starter (${starter.max_properties})`);

  // Verify agency admin received superseded notification
  const agencyNotifs2 = await many(
    "SELECT * FROM notifications WHERE user_id = $1 AND (title LIKE '%Upgrade%' OR title LIKE '%Plan%') ORDER BY created_at DESC LIMIT 5",
    [agencyAdmin.id]
  );
  const supersededNotif = agencyNotifs2[0];
  assert(supersededNotif.metadata.decision === 'superseded', `Notification metadata decision is superseded`);
  assert(supersededNotif.link === '/billing', `Notification link is /billing`);

  console.log('\n------------------------------------------------------');
  console.log('TEST 4 (Bug 2c): Review Endpoint Still Works Directly');
  console.log('------------------------------------------------------');
  // Submit request for Enterprise
  const req3Res = await fetch(`${API_BASE}/tenant/upgrade-request`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${agencyToken}`
    },
    body: JSON.stringify({
      requested_plan_id: enterprise.id,
      notes: 'Requesting enterprise via direct review'
    })
  });
  const req3Data = await req3Res.json();
  assert(req3Res.ok, 'Submitted request 3 for Enterprise');

  // Superadmin approves via POST /api/platform/upgrade-requests/:id/review
  const reviewRes = await fetch(`${API_BASE}/platform/upgrade-requests/${req3Data.request.id}/review`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${saToken}`
    },
    body: JSON.stringify({
      action: 'approved',
      admin_notes: 'Approved via review console'
    })
  });
  assert(reviewRes.ok, 'Review endpoint responded 200 OK');

  const req3AfterReview = await one('SELECT * FROM plan_upgrade_requests WHERE id = $1', [req3Data.request.id]);
  assert(req3AfterReview.status === 'approved', 'Request status is approved');
  assert(req3AfterReview.admin_notes === 'Approved via review console', 'Admin notes match');

  // Verify quotas match Enterprise
  const orgAfterReview = await one('SELECT max_users, max_properties FROM organizations WHERE id = $1', [testTenantId]);
  assert(orgAfterReview.max_users === enterprise.max_users, `organizations.max_users is Enterprise (${enterprise.max_users})`);
  assert(orgAfterReview.max_properties === enterprise.max_properties, `organizations.max_properties is Enterprise (${enterprise.max_properties})`);

  console.log('\n------------------------------------------------------');
  console.log('TEST 5: Self-Serve Upgrade Reconciles Pending Requests');
  console.log('------------------------------------------------------');
  // Clean up any leftover test individual records
  await query("DELETE FROM plan_upgrade_requests WHERE tenant_id IN (SELECT id FROM organizations WHERE slug LIKE 'ind-test%')");
  await query("DELETE FROM notifications WHERE tenant_id IN (SELECT id FROM organizations WHERE slug LIKE 'ind-test%')");
  await query("DELETE FROM tenant_subscriptions WHERE tenant_id IN (SELECT id FROM organizations WHERE slug LIKE 'ind-test%')");
  await query("DELETE FROM users WHERE email = 'ind@test.org'");
  await query("DELETE FROM organizations WHERE slug LIKE 'ind-test%'");

  const testSlug = `ind-test-${Date.now()}`;
  const indOrg = await one(
    "INSERT INTO organizations (name, slug, account_type, status, max_users, max_properties) VALUES ('Ind Test Org', $1, 'individual', 'active', 1, 10) RETURNING *",
    [testSlug]
  );
  const indUser = await one(
    "INSERT INTO users (name, email, password_hash, role, tenant_id, active) VALUES ('Ind User', 'ind@test.org', $1, 'admin', $2, true) RETURNING *",
    [agencyAdmin.password_hash, indOrg.id]
  );
  const indSub = await one(
    "INSERT INTO tenant_subscriptions (tenant_id, plan_id, status, billing_cycle, current_period_start, current_period_end) VALUES ($1, $2, 'active', 'monthly', now(), now() + interval '30 days') RETURNING *",
    [indOrg.id, solo.id]
  );

  // Submit pending upgrade request
  const indReq = await one(
    "INSERT INTO plan_upgrade_requests (tenant_id, requested_by, current_plan_id, requested_plan_id, status) VALUES ($1, $2, $3, $4, 'pending') RETURNING *",
    [indOrg.id, indUser.id, solo.id, professional.id]
  );

  // Sign token for individual user
  const indToken = signToken(indUser);

  // Call POST /api/tenant/upgrade-to-agency with Professional plan
  const upgradeToAgencyRes = await fetch(`${API_BASE}/tenant/upgrade-to-agency`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${indToken}`
    },
    body: JSON.stringify({
      plan_id: professional.id
    })
  });
  assert(upgradeToAgencyRes.ok, 'Self-serve upgrade to agency succeeded');

  // Verify pending request was auto-approved
  const indReqAfter = await one('SELECT * FROM plan_upgrade_requests WHERE id = $1', [indReq.id]);
  assert(indReqAfter.status === 'approved', `Self-serve upgrade auto-reconciled pending request to approved (got: ${indReqAfter.status})`);

  // Cleanup test individual
  await query('DELETE FROM plan_upgrade_requests WHERE tenant_id = $1', [indOrg.id]);
  await query('DELETE FROM notifications WHERE tenant_id = $1', [indOrg.id]);
  await query('DELETE FROM tenant_subscriptions WHERE tenant_id = $1', [indOrg.id]);
  await query('DELETE FROM users WHERE id = $1', [indUser.id]);
  await query('DELETE FROM organizations WHERE id = $1', [indOrg.id]);

  console.log('\n======================================================');
  console.log('ALL VERIFICATION CHECKS PASSED SUCCESSFULLY!');
  console.log('======================================================\n');
}

runTests().then(() => process.exit(0)).catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
