import { initSubscriptionLifecycleCron } from '../../services/lifecycleCron.js';
import { query, pool } from '../../db.js';

console.log('🧪 Testing Unattended Subscription Lifecycle Cron Execution...');

async function runTest() {
  const beforeCount = await query(
    `SELECT COUNT(*)::int AS count FROM subscription_events WHERE event_type = 'lifecycle_job_run'`
  );
  console.log(`[Test] Pre-cron runs in subscription_events: ${beforeCount.rows[0].count}`);

  console.log('[Test] Starting cron scheduler with 3-second interval (*/3 * * * * *)...');
  const task = initSubscriptionLifecycleCron('*/3 * * * * *');

  console.log('[Test] Waiting for unattended cron trigger (no HTTP requests)...');
  await new Promise((resolve) => setTimeout(resolve, 6500));

  task.stop();
  console.log('[Test] Cron task stopped.');

  const afterQuery = await query(
    `SELECT * FROM subscription_events WHERE event_type = 'lifecycle_job_run' ORDER BY id DESC LIMIT 2`
  );
  console.log(`[Test] Post-cron runs found: ${afterQuery.rows.length}`);
  if (afterQuery.rows.length === 0) {
    throw new Error('No lifecycle_job_run event recorded by cron in subscription_events!');
  }

  const latest = afterQuery.rows[0];
  console.log('✅ Cron execution verified! Latest audit record:');
  console.log('   ID:        ', latest.id);
  console.log('   Event:     ', latest.event_type);
  console.log('   Reason:    ', latest.reason);
  console.log('   Metadata:  ', latest.metadata);
  console.log('   Created At:', latest.created_at);

  await pool.end();
  console.log('🎉 Subscription Lifecycle Cron verification PASSED.');
}

runTest().catch(async (err) => {
  console.error('❌ Test failed:', err);
  await pool.end();
  process.exit(1);
});
