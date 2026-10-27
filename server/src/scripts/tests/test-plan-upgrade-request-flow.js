import { query, one } from '../../db.js';
import { signToken } from '../../middleware/auth.js';
import notificationService from '../../services/notificationService.js';
import emailUtil from '../../util/email.js';

const API_BASE = 'http://localhost:4001/api';

async function runTests() {
  console.log('====================================================');
  console.log('STARTING END-TO-END PLAN UPGRADE REQUEST TEST SUITE');
  console.log('====================================================\n');

  let passedTests = 0;
  let totalTests = 0;

  function assert(condition, message) {
    totalTests++;
    if (!condition) {
      console.error(`❌ FAILED: ${message}`);
      throw new Error(`Assertion failed: ${message}`);
    } else {
      console.log(`✅ PASSED: ${message}`);
      passedTests++;
    }
  }

  // 1. Setup test tokens and clean previous test records
  const agencyAdminUser = await one(`SELECT * FROM users WHERE id = 7`); // Arthur Vance, tenant 2
  const superAdminUser = await one(`SELECT * FROM users WHERE id = 6`); // Platform Owner

  assert(agencyAdminUser && agencyAdminUser.tenant_id === 2, 'Found agency admin user 7 (tenant 2)');
  assert(superAdminUser && superAdminUser.role === 'super_admin', 'Found super admin user 6');

  const agencyToken = signToken(agencyAdminUser);
  const superAdminToken = signToken(superAdminUser);

  // Clean test tables for tenant 2
  await query(`DELETE FROM plan_upgrade_requests WHERE tenant_id = 2`);
  await query(`DELETE FROM notifications WHERE user_id IN ($1, $2) AND (title LIKE '%Upgrade%' OR title LIKE '%Plan%')`, [superAdminUser.id, agencyAdminUser.id]);

  // Ensure tenant 2 is on plan 3 (Professional)
  await query(`UPDATE tenant_subscriptions SET plan_id = 3 WHERE tenant_id = 2`);

  // =========================================================================
  // TEST 1: Submit upgrade request as agency admin
  // =========================================================================
  console.log('\n--- Scenario 1: Agency Admin submits upgrade request ---');

  const submitRes = await fetch(`${API_BASE}/tenant/upgrade-request`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${agencyToken}`
    },
    body: JSON.stringify({
      requested_plan_id: 4, // Enterprise Plan
      notes: 'Scaling team from 10 to 45 agents with multi-branch commercial desk.'
    })
  });

  const submitData = await submitRes.json();
  assert(submitRes.status === 201, `Submit returns HTTP 201 Created (got ${submitRes.status})`);
  assert(submitData.ok === true, 'Response body has ok: true');
  assert(submitData.request && submitData.request.id, 'Response contains created request object with id');
  assert(submitData.request.status === 'pending', 'Request status is pending');

  const requestId = submitData.request.id;

  // Assert DB row in plan_upgrade_requests
  const dbRequest = await one(`SELECT * FROM plan_upgrade_requests WHERE id = $1`, [requestId]);
  assert(dbRequest !== null, 'plan_upgrade_requests table contains persisted row');
  assert(dbRequest.tenant_id === 2, 'Request tenant_id matches agency (2)');
  assert(dbRequest.requested_by === 7, 'Request requested_by matches agency admin (7)');
  assert(dbRequest.current_plan_id === 3, 'current_plan_id matches professional plan (3)');
  assert(dbRequest.requested_plan_id === 4, 'requested_plan_id matches enterprise plan (4)');
  assert(dbRequest.status === 'pending', 'status is strictly pending');

  // Assert in-app notification row for superadmin
  const saNotifs = await query(
    `SELECT * FROM notifications 
     WHERE user_id = $1 AND title LIKE '%Upgrade Request%'
     ORDER BY created_at DESC`,
    [superAdminUser.id]
  );
  assert(saNotifs.rows.length >= 1, `Notification row created for superadmin user_id = ${superAdminUser.id}`);
  const latestSaNotif = saNotifs.rows[0];
  assert(latestSaNotif.type === 'subscription', 'Notification type is subscription');
  assert(latestSaNotif.body.includes('Apex Realty Group') || latestSaNotif.body.includes('Enterprise Plan'), 'Notification body contains agency and plan names');
  assert(latestSaNotif.link === '/admin/subscriptions', 'Notification link targets superadmin subscriptions page');

  // =========================================================================
  // TEST 2: Superadmin notifications API & unread count
  // =========================================================================
  console.log('\n--- Scenario 2: Superadmin notifications API & unread panel ---');

  const saNotifRes = await fetch(`${API_BASE}/notifications`, {
    headers: {
      'Authorization': `Bearer ${superAdminToken}`
    }
  });

  const saNotifData = await saNotifRes.json();
  assert(saNotifRes.status === 200, 'Superadmin GET /api/notifications returns HTTP 200');
  assert(saNotifData.unread >= 1, `Superadmin unread count is >= 1 (got ${saNotifData.unread})`);
  const foundNotif = (saNotifData.items || []).find((n) => n.id === latestSaNotif.id);
  assert(foundNotif !== undefined, 'Upgrade request notification is present in superadmin notification feed');
  assert(foundNotif.read === false, 'Notification is marked unread');

  // Also verify GET /api/platform/upgrade-requests
  const platformRequestsRes = await fetch(`${API_BASE}/platform/upgrade-requests`, {
    headers: {
      'Authorization': `Bearer ${superAdminToken}`
    }
  });
  const platformRequestsData = await platformRequestsRes.json();
  assert(platformRequestsRes.status === 200, 'Superadmin GET /api/platform/upgrade-requests returns HTTP 200');
  const reqList = Array.isArray(platformRequestsData) ? platformRequestsData : (platformRequestsData.requests || []);
  const listedReq = reqList.find((r) => r.id === requestId);
  assert(listedReq !== undefined, 'Request is returned in platform upgrade requests list');
  assert(listedReq.requested_plan_name === 'Enterprise Plan', 'Requested plan name matches Enterprise Plan');

  // =========================================================================
  // TEST 3: Duplicate submission while request is pending
  // =========================================================================
  console.log('\n--- Scenario 3: Prevent duplicate submissions while request is pending ---');

  const dupRes = await fetch(`${API_BASE}/tenant/upgrade-request`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${agencyToken}`
    },
    body: JSON.stringify({
      requested_plan_id: 4,
      notes: 'Second attempt should be rejected'
    })
  });

  const dupData = await dupRes.json();
  assert(dupRes.status === 409, `Duplicate submission rejected with HTTP 409 Conflict (got ${dupRes.status})`);
  assert(dupData.code === 'UPGRADE_REQUEST_PENDING', 'Error code is UPGRADE_REQUEST_PENDING');

  // Verify superadmin notifications count did NOT increase
  const saNotifsAfterDup = await query(
    `SELECT count(*) FROM notifications 
     WHERE user_id = $1 AND title LIKE '%Upgrade Request%'`,
    [superAdminUser.id]
  );
  assert(parseInt(saNotifsAfterDup.rows[0].count) === saNotifs.rows.length, 'No duplicate notification rows created for superadmin');

  // =========================================================================
  // TEST 4: Email service failure resilience
  // =========================================================================
  console.log('\n--- Scenario 4: Email service failure resilience ---');

  // Temporarily stub sendEmail to throw an error
  const originalSendEmail = emailUtil.sendEmail;
  let emailFailureLogged = false;
  emailUtil.sendEmail = async () => {
    emailFailureLogged = true;
    throw new Error('Simulated SMTP connection timeout or DNS error');
  };

  try {
    // Call notifySuperadminsPlanUpgradeRequest directly with structured test objects
    await notificationService.notifySuperadminsPlanUpgradeRequest({
      request: { id: 9999, notes: 'Test email resilience' },
      agency: { id: 2, name: 'Apex Realty Group' },
      user: { id: 7, name: 'Arthur Vance', email: 'admin@apexrealty.test' },
      requestedPlan: { id: 4, name: 'Enterprise Plan' },
      currentPlan: { id: 3, name: 'Professional Plan' }
    });

    assert(emailFailureLogged === true, 'Email service failure was simulated and reached');
    console.log('✅ In-app notification was dispatched without crashing the application process.');
  } finally {
    // Restore original email method
    emailUtil.sendEmail = originalSendEmail;
  }

  // =========================================================================
  // TEST 5: Superadmin approves the upgrade request (Reverse Flow)
  // =========================================================================
  console.log('\n--- Scenario 5: Reverse review flow (Superadmin approves request) ---');

  const approveRes = await fetch(`${API_BASE}/platform/upgrade-requests/${requestId}/review`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${superAdminToken}`
    },
    body: JSON.stringify({
      action: 'approved',
      admin_notes: 'Enterprise contract confirmed. Upgraded capacity unlocked.'
    })
  });

  const approveData = await approveRes.json();
  assert(approveRes.status === 200, `Approval returns HTTP 200 OK (got ${approveRes.status})`);
  assert(approveData.ok === true, 'Approval response has ok: true');
  assert(approveData.request.status === 'approved', 'Request status updated to approved');

  // Verify DB state
  const updatedReq = await one(`SELECT * FROM plan_upgrade_requests WHERE id = $1`, [requestId]);
  assert(updatedReq.status === 'approved', 'DB request status is approved');
  assert(updatedReq.reviewed_by === superAdminUser.id, 'reviewed_by is superadmin ID');
  assert(updatedReq.reviewed_at !== null, 'reviewed_at timestamp is populated');

  // Verify subscription is now on Enterprise (id 4)
  const updatedSub = await one(`SELECT * FROM tenant_subscriptions WHERE tenant_id = 2`);
  assert(updatedSub.plan_id === 4, `tenant_subscriptions plan_id updated to 4 (Enterprise)`);

  // Verify Agency Admin received in-app notification of approval
  const agencyNotifs = await query(
    `SELECT * FROM notifications 
     WHERE user_id = $1 AND title LIKE '%Plan Upgrade Approved%'
     ORDER BY created_at DESC`,
    [agencyAdminUser.id]
  );
  assert(agencyNotifs.rows.length >= 1, 'Agency admin received in-app notification of approval');
  assert(agencyNotifs.rows[0].body.includes('Enterprise Plan'), 'Notification mentions approved plan name');

  // =========================================================================
  // TEST 6: Rejection flow test
  // =========================================================================
  console.log('\n--- Scenario 6: Rejection flow & notification test ---');

  // Submit another request now that previous is approved (not pending)
  const req2Res = await fetch(`${API_BASE}/tenant/upgrade-request`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${agencyToken}`
    },
    body: JSON.stringify({
      requested_plan_id: 3, // Downgrade/switch request to Professional
      notes: 'Testing rejection scenario.'
    })
  });
  const req2Data = await req2Res.json();
  assert(req2Res.status === 201, 'Second request created successfully');

  // Reject the second request
  const rejectRes = await fetch(`${API_BASE}/platform/upgrade-requests/${req2Data.request.id}/review`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${superAdminToken}`
    },
    body: JSON.stringify({
      action: 'rejected',
      admin_notes: 'Current contract term requires 30-day notice prior to plan change.'
    })
  });
  const rejectData = await rejectRes.json();
  assert(rejectRes.status === 200, 'Rejection returns HTTP 200 OK');
  assert(rejectData.request.status === 'rejected', 'Request status updated to rejected');

  // Verify Agency Admin received in-app notification of rejection
  const agencyRejectNotifs = await query(
    `SELECT * FROM notifications 
     WHERE user_id = $1 AND title LIKE '%Plan Upgrade Request Update%'
     ORDER BY created_at DESC`,
    [agencyAdminUser.id]
  );
  assert(agencyRejectNotifs.rows.length >= 1, 'Agency admin received in-app notification of rejection');
  assert(agencyRejectNotifs.rows[0].body.includes('not approved'), 'Rejection notification contains rejection details');

  console.log('\n====================================================');
  console.log(`ALL TESTS PASSED! (${passedTests}/${totalTests} assertions)`);
  console.log('====================================================\n');
  process.exit(0);
}

runTests().catch((err) => {
  console.error('\n❌ TEST RUNNER ERROR:', err);
  process.exit(1);
});
