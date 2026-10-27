import http from 'http';
import jwt from 'jsonwebtoken';
import { one, pool } from '../../db.js';
import config from '../../config.js';

async function runTest() {
  console.log('🧪 Starting Phase 3 Real-Time SSE Verification Suite...\n');

  // 1. Get test user
  const user = await one(`SELECT id, email, role, tenant_id FROM users WHERE role = 'super_admin' AND active = true LIMIT 1`);
  if (!user) {
    throw new Error('Superadmin test user not found');
  }
  console.log(`👤 Using test user: ${user.email} (ID: ${user.id})`);

  // 2. Generate token
  const token = jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: '1h' });

  // 3. Connect to SSE stream
  console.log('📡 Connecting to GET /api/notifications/stream?token=...');
  const url = `http://localhost:4001/api/notifications/stream?token=${encodeURIComponent(token)}`;

  let connectedHandshakeReceived = false;
  let notificationEventReceived = false;
  let receivedNotificationData = null;
  let unreadCountEventReceived = false;

  const testTitle = `Phase 3 Test Notification ${Date.now()}`;

  const req = http.request(url, {
    method: 'GET',
    headers: {
      Accept: 'text/event-stream'
    }
  }, (res) => {
    console.log(`🔌 Connected with HTTP status: ${res.statusCode}`);
    console.log(`📋 Content-Type: ${res.headers['content-type']}`);

    if (res.statusCode !== 200) {
      throw new Error(`Expected HTTP 200, got ${res.statusCode}`);
    }

    if (!res.headers['content-type']?.includes('text/event-stream')) {
      throw new Error(`Expected Content-Type text/event-stream, got ${res.headers['content-type']}`);
    }

    let buffer = '';
    res.on('data', (chunk) => {
      buffer += chunk.toString();
      const events = buffer.split('\n\n');
      buffer = events.pop(); // Keep partial chunk

      for (const rawEvent of events) {
        if (!rawEvent.trim() || rawEvent.startsWith(':')) continue; // Ignore heartbeat

        const lines = rawEvent.split('\n');
        let eventName = 'message';
        let dataStr = '';

        for (const line of lines) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataStr = line.slice(5).trim();
          }
        }

        console.log(`📥 Received SSE Event: "${eventName}" | Data length: ${dataStr.length}`);

        if (eventName === 'connected') {
          connectedHandshakeReceived = true;
          const parsed = JSON.parse(dataStr);
          console.log(`   ✅ Handshake verified: clientId=${parsed.clientId}`);
        }

        if (eventName === 'notification') {
          const parsed = JSON.parse(dataStr);
          if (parsed.notification && parsed.notification.title === testTitle) {
            notificationEventReceived = true;
            receivedNotificationData = parsed;
            console.log(`   ✅ Real-time notification received: "${parsed.notification.title}" (Unread: ${parsed.unread})`);
          }
        }

        if (eventName === 'unread_count') {
          const parsed = JSON.parse(dataStr);
          unreadCountEventReceived = true;
          console.log(`   ✅ Real-time unread count update received: count=${parsed.unread}`);
        }
      }
    });
  });

  req.on('error', (err) => {
    console.error('SSE connection error:', err);
  });

  req.end();

  // Wait 1 second for SSE connection to stabilize
  await new Promise((r) => setTimeout(r, 1000));

  if (!connectedHandshakeReceived) {
    throw new Error('SSE connected handshake was not received!');
  }

  // 4. Trigger notification dispatch via HTTP to running server
  console.log('\n🚀 Triggering POST /api/notifications/test-send to test live SSE push...');
  const sendRes = await fetch('http://localhost:4001/api/notifications/test-send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      title: testTitle,
      body: 'Phase 3 live notification push delivery verified',
      type: 'lead.assigned'
    })
  });

  if (!sendRes.ok) {
    throw new Error(`POST /test-send failed with status ${sendRes.status}`);
  }
  const sendData = await sendRes.json();
  console.log(`📨 Notification dispatched by server: ID ${sendData.notification.id}`);

  // Wait 1.5s for event to propagate through SSE
  await new Promise((r) => setTimeout(r, 1500));

  if (!notificationEventReceived) {
    throw new Error('Real-time notification event was not received over SSE stream!');
  }
  console.log('✅ SSE notification push verified successfully!');

  // 5. Trigger live unread count update via PATCH /api/notifications/read-all
  console.log('\n🔄 Testing unread count real-time broadcast via PATCH /api/notifications/read-all...');
  const readRes = await fetch('http://localhost:4001/api/notifications/read-all', {
    method: 'PATCH',
    headers: {
      'Authorization': `Bearer ${token}`
    }
  });

  if (!readRes.ok) {
    throw new Error(`PATCH /read-all failed with status ${readRes.status}`);
  }

  await new Promise((r) => setTimeout(r, 1000));

  if (!unreadCountEventReceived) {
    throw new Error('Real-time unread_count event was not received over SSE stream!');
  }
  console.log('✅ SSE unread_count broadcast verified successfully!');

  // 6. Clean up
  req.destroy();
  await pool.end();

  console.log('\n🎉 ALL PHASE 3 REAL-TIME IN-APP UPDATE TESTS PASSED!\n');
  process.exit(0);
}

runTest().catch((err) => {
  console.error('\n❌ Phase 3 Test Failed:', err);
  process.exit(1);
});
