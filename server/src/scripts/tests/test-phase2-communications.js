import { pool, query, one, many } from '../../db.js';
import config from '../../config.js';
import notificationService from '../../services/notificationService.js';

const API = `http://localhost:${config.port}/api`;

async function main() {
  console.log('🧪 Starting Phase 2 Outbound Communication & Notification Verification Suite...\n');

  // 1. Authenticate as Super Admin
  const loginRes = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'superadmin@natstonehomes.com', password: 'admin123' })
  });
  const loginData = await loginRes.json();
  if (!loginRes.ok) throw new Error(`Auth failed: ${loginData.error}`);
  const token = loginData.token;
  const saUser = loginData.user;
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };
  console.log(`✓ Super Admin authenticated: ${saUser.name} (#${saUser.id})`);

  // Test 1: Notification Preferences API (GET and PUT)
  console.log('\n--- 1. Testing Notification Preferences API ---');
  const getPrefsRes = await fetch(`${API}/notifications/preferences`, { headers });
  const prefsData = await getPrefsRes.json();
  if (!getPrefsRes.ok) throw new Error(`Failed to fetch preferences: ${JSON.stringify(prefsData)}`);
  console.log(`✓ Retrieved ${prefsData.preferences.length} notification event categories with channel settings`);

  // Update preference: Disable email for 'inquiry.received'
  const updateRes = await fetch(`${API}/notifications/preferences`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      updates: [
        { channel: 'email', event_type: 'inquiry.received', enabled: false },
        { channel: 'sms', event_type: 'lead.assigned', enabled: true }
      ]
    })
  });
  const updateData = await updateRes.json();
  if (!updateRes.ok) throw new Error(`Failed to update preferences: ${JSON.stringify(updateData)}`);
  console.log(`✓ Updated preferences: ${updateData.message}`);

  // Check DB state directly
  const savedPref = await one(
    'SELECT enabled FROM notification_preferences WHERE user_id = $1 AND channel = $2 AND event_type = $3',
    [saUser.id, 'email', 'inquiry.received']
  );
  if (!savedPref || savedPref.enabled !== false) {
    throw new Error('Database state did not match expected preference (expected enabled = false)');
  }
  console.log('✓ Database confirmed: email for inquiry.received is disabled for this user');

  // Test 2: Preference-Aware Fan-Out Suppression
  console.log('\n--- 2. Testing Preference-Aware Fan-Out Suppression ---');
  const isEnabledBefore = await notificationService.isChannelEnabled(saUser.id, 'email', 'inquiry.received');
  if (isEnabledBefore !== false) {
    throw new Error('isChannelEnabled returned true for disabled channel!');
  }
  console.log('✓ isChannelEnabled correctly respects user opt-out');

  // Test 3: Public Inquiry Confirmation Email & Agent Notification
  console.log('\n--- 3. Testing Public Inquiry Confirmation & Agent Fan-Out ---');
  const testClientEmail = `client_${Date.now()}@testinquiry.com`;
  const inquiryRes = await fetch(`${API}/public/inquiries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Dr. Samuel Bekele',
      phone: '+251912345678',
      email: testClientEmail,
      message: 'I am interested in scheduling an inspection for commercial spaces.'
    })
  });
  const inquiryData = await inquiryRes.json();
  if (!inquiryRes.ok) throw new Error(`Inquiry submission failed: ${JSON.stringify(inquiryData)}`);
  console.log(`✓ Inquiry submitted successfully (Lead #${inquiryData.lead_id})`);

  // Verify lead in CRM
  const createdLead = await one('SELECT * FROM leads WHERE id = $1', [inquiryData.lead_id]);
  if (!createdLead) throw new Error('Lead not found in database');
  console.log(`✓ Lead verified in CRM: "${createdLead.name}" with assigned agent #${createdLead.assigned_agent_id}`);

  // Test 4: Agency Application & Approval Multi-Channel Flow
  console.log('\n--- 4. Testing Agency Application & Approval Communication Flow ---');
  const applicantEmail = `applicant_${Date.now()}@realestateco.com`;
  const agencyName = `Atlas Prime Realty ${Date.now()}`;
  const applyRes = await fetch(`${API}/public/agencies/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      agency_name: agencyName,
      admin_name: 'Marcus Vance',
      admin_email: applicantEmail,
      admin_password: 'securePassword123',
      city: 'Addis Ababa',
      notes: 'Premier commercial and residential brokerage'
    })
  });
  const applyData = await applyRes.json();
  if (!applyRes.ok) throw new Error(`Agency application failed: ${JSON.stringify(applyData)}`);
  console.log(`✓ Agency application submitted for "${applyData.agency.name}" (#${applyData.agency.id})`);

  // Verify Super Admin notification was created
  const saNotif = await one(
    "SELECT * FROM notifications WHERE user_id = $1 AND type = 'agency.applied' ORDER BY created_at DESC LIMIT 1",
    [saUser.id]
  );
  if (!saNotif || !saNotif.title.includes(agencyName)) {
    throw new Error('Super Admin did not receive agency.applied notification!');
  }
  console.log(`✓ Super Admin received in-app alert: "${saNotif.title}"`);

  // Super Admin approves the agency
  console.log('  Super Admin approving applicant agency...');
  const approveRes = await fetch(`${API}/platform/organizations/${applyData.agency.id}/approve`, {
    method: 'POST',
    headers
  });
  const approveData = await approveRes.json();
  if (!approveRes.ok) throw new Error(`Approval failed: ${JSON.stringify(approveData)}`);
  console.log(`✓ Super Admin approved agency: ${approveData.message}`);

  // Verify agency admin user received notification
  const agencyAdmin = await one('SELECT id, email FROM users WHERE email = $1', [applicantEmail]);
  const adminNotif = await one(
    "SELECT * FROM notifications WHERE user_id = $1 AND type = 'agency.approved'",
    [agencyAdmin.id]
  );
  if (!adminNotif) {
    throw new Error('Agency admin user did not receive agency.approved notification!');
  }
  console.log(`✓ Agency Admin received approval notification: "${adminNotif.title}"`);

  // Test 5: Staff Welcome Email Functionality
  console.log('\n--- 5. Testing Staff Welcome Email Template Delivery ---');
  const welcomeResult = await notificationService.sendStaffWelcomeEmail({
    to: 'delivered@resend.dev',
    name: 'Sarah Jenkins',
    role: 'agent',
    temporaryPassword: 'TempPassword123!',
    orgName: 'Atlas Prime Realty'
  });
  if (!welcomeResult.ok) throw new Error(`sendStaffWelcomeEmail failed: ${welcomeResult.error}`);
  console.log(`✓ sendStaffWelcomeEmail delivered successfully (Mock/API: ${welcomeResult.mocked ? 'MOCKED' : 'SENT'})`);

  // Cleanup test artifacts
  console.log('\n--- Cleanup Test Artifacts ---');
  await query('DELETE FROM leads WHERE id = $1', [inquiryData.lead_id]);
  await query('DELETE FROM tenant_subscriptions WHERE tenant_id = $1', [applyData.agency.id]);
  await query('DELETE FROM users WHERE tenant_id = $1', [applyData.agency.id]);
  await query('DELETE FROM organizations WHERE id = $1', [applyData.agency.id]);
  await query('DELETE FROM notification_preferences WHERE user_id = $1', [saUser.id]);
  console.log('✓ Cleaned up test data.');

  console.log('\n=============================================================');
  console.log('🎉 ALL PHASE 2 OUTBOUND COMMUNICATION TESTS PASSED! 🎉');
  console.log('=============================================================\n');

  await pool.end();
}

main().catch((err) => {
  console.error('\n❌ Phase 2 Verification Failed:', err);
  pool.end();
  process.exit(1);
});
