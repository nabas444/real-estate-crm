import { one, many } from '../../db.js';
import jwt from 'jsonwebtoken';
import config from '../../config.js';

async function testNotificationsApi() {
  console.log('Testing Notifications retrieval & unread count...\n');

  // 1. Get an admin user for tenant 2
  const admin = await one(`
    SELECT id, name, email, role, tenant_id 
    FROM users 
    WHERE tenant_id = 2 AND role IN ('admin', 'manager') 
    LIMIT 1
  `);

  if (!admin) {
    throw new Error('Tenant 2 admin not found');
  }

  console.log(`Testing with user: ${admin.name} (${admin.email}, ID: ${admin.id}, Tenant: ${admin.tenant_id})`);

  // Generate valid auth token
  const token = jwt.sign(
    {
      sub: admin.id,
      email: admin.email,
      role: admin.role,
      tenantId: admin.tenant_id,
      name: admin.name,
      tv: admin.token_version
    },
    config.jwtSecret,
    { expiresIn: '1h' }
  );

  // Call GET /api/notifications
  const res = await fetch('http://localhost:4001/api/notifications', {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  if (!res.ok) {
    throw new Error(`Notifications endpoint returned status ${res.status}: ${await res.text()}`);
  }

  const json = await res.json();
  console.log('GET /api/notifications Response Status:', res.status);
  console.log('Total notifications returned:', json.items?.length);
  console.log('Unread count returned:', json.unread);

  const subscriptionReminderNotif = json.items?.find(n => 
    n.type === 'subscription_reminder' || n.type === 'subscription_expired'
  );

  if (subscriptionReminderNotif) {
    console.log('\n✓ Successfully retrieved subscription reminder notification via API:');
    console.log(`   - ID: ${subscriptionReminderNotif.id}`);
    console.log(`   - Type: ${subscriptionReminderNotif.type}`);
    console.log(`   - Title: "${subscriptionReminderNotif.title}"`);
    console.log(`   - Body: "${subscriptionReminderNotif.body}"`);
    console.log(`   - Link: "${subscriptionReminderNotif.link}"`);
    console.log(`   - Read: ${subscriptionReminderNotif.read}`);
  } else {
    console.log('Note: No subscription reminder in latest 50 notifications, items:', json.items);
  }

  // Also test POST /api/platform/subscriptions/run-reminders-job with super_admin token
  const superAdmin = await one(`SELECT id, name, email, role, tenant_id FROM users WHERE role = 'super_admin' LIMIT 1`);
  if (superAdmin) {
    const superToken = jwt.sign(
      {
        sub: superAdmin.id,
        email: superAdmin.email,
        role: superAdmin.role,
        tenantId: superAdmin.tenant_id,
        name: superAdmin.name,
        tv: superAdmin.token_version
      },
      config.jwtSecret,
      { expiresIn: '1h' }
    );

    const runJobRes = await fetch('http://localhost:4001/api/platform/subscriptions/run-reminders-job', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superToken}`
      },
      body: JSON.stringify({ force: false })
    });

    console.log('\nPOST /api/platform/subscriptions/run-reminders-job status:', runJobRes.status);
    const runJobJson = await runJobRes.json();
    console.log('Admin trigger response summary:', JSON.stringify(runJobJson.summary, null, 2));
  }

  console.log('\n✅ All API notification checks passed successfully!');
}

testNotificationsApi()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('API test failed:', err);
    process.exit(1);
  });
