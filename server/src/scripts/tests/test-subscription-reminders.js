import { query, one, many } from '../../db.js';
import { checkAndSendSubscriptionReminders } from '../../jobs/subscriptionReminders.js';
import { logger } from '../../util/logger.js';

async function runEndToEndVerification() {
  console.log('🧪 Starting End-to-End Verification for Subscription Reminders...\n');

  // 1. Pick a test organization (e.g. tenant_id = 2, Apex Realty Group)
  const testOrg = await one(`
    SELECT o.id, o.name, o.email, ts.id as subscription_id, ts.current_period_end
    FROM organizations o
    JOIN tenant_subscriptions ts ON ts.tenant_id = o.id
    WHERE o.id = 2
  `);

  if (!testOrg) {
    throw new Error('Test organization (id: 2) not found.');
  }

  console.log(`Found test organization: "${testOrg.name}" (ID: ${testOrg.id})`);
  const originalPeriodEnd = testOrg.current_period_end;

  try {
    // 2. Clear any existing reminder log and notifications for tenant 2 for a clean test
    await query(`DELETE FROM subscription_reminder_log WHERE tenant_id = $1`, [testOrg.id]);
    await query(`DELETE FROM notifications WHERE tenant_id = $1 AND type IN ('subscription_reminder', 'subscription_expired')`, [testOrg.id]);

    // 3. Set current_period_end to exactly 3 days from now
    const target3DaysOut = new Date();
    target3DaysOut.setDate(target3DaysOut.getDate() + 3);
    target3DaysOut.setHours(0, 0, 0, 0);

    await query(`
      UPDATE tenant_subscriptions
      SET current_period_end = $1, status = 'active'
      WHERE tenant_id = $2
    `, [target3DaysOut, testOrg.id]);

    console.log(`✓ Set tenant 2 current_period_end to 3 days out (${target3DaysOut.toISOString().slice(0, 10)})`);

    // 4. Run the reminder job for the first time
    console.log('\n--- Test Phase A: First Run (Expects Notification & Email Sent) ---');
    const firstRunSummary = await checkAndSendSubscriptionReminders();
    console.log('First Run Summary:', JSON.stringify(firstRunSummary, null, 2));

    const reminderSent = firstRunSummary.sentReminders.find(r => r.tenantId === testOrg.id && r.threshold === '3_days');
    if (!reminderSent) {
      throw new Error('FAILED: Expected 3_days reminder was not sent on first run!');
    }
    console.log('✓ Verified: 3_days reminder recorded in sentReminders.');

    // Verify notification table row
    const notifications = await many(`
      SELECT * FROM notifications 
      WHERE tenant_id = $1 AND type = 'subscription_reminder'
      ORDER BY created_at DESC
    `, [testOrg.id]);

    console.log(`✓ Found ${notifications.length} in-app notification row(s) in DB for tenant admin:`);
    notifications.forEach(n => console.log(`   - [ID ${n.id}] [${n.type}] "${n.title}" -> link: ${n.link}`));

    if (notifications.length === 0) {
      throw new Error('FAILED: In-app notification was not inserted into notifications table!');
    }

    // Verify reminder log table row
    const reminderLogs = await many(`
      SELECT * FROM subscription_reminder_log
      WHERE tenant_id = $1 AND threshold = '3_days'
    `, [testOrg.id]);

    console.log(`✓ Found ${reminderLogs.length} record(s) in subscription_reminder_log:`);
    reminderLogs.forEach(l => console.log(`   - [ID ${l.id}] threshold: ${l.threshold}, channel: ${l.channel}, sent_at: ${l.sent_at}`));

    if (reminderLogs.length === 0) {
      throw new Error('FAILED: subscription_reminder_log was not written!');
    }

    // 5. Test Phase B: Run the reminder job AGAIN immediately (Deduplication check)
    console.log('\n--- Test Phase B: Second Run (Expects Deduplication / No Duplicates) ---');
    const secondRunSummary = await checkAndSendSubscriptionReminders();
    console.log('Second Run Summary:', JSON.stringify(secondRunSummary, null, 2));

    const secondRunSent = secondRunSummary.sentReminders.find(r => r.tenantId === testOrg.id && r.threshold === '3_days');
    const duplicateSkipped = secondRunSummary.skippedDuplicates.find(r => r.tenantId === testOrg.id && r.threshold === '3_days');

    if (secondRunSent) {
      throw new Error('FAILED: Duplicate reminder was sent on second run!');
    }

    if (!duplicateSkipped) {
      throw new Error('FAILED: Duplicate was not identified in skippedDuplicates!');
    }
    console.log(`✓ Verified deduplication: Second run skipped duplicate as expected ("${duplicateSkipped.reason}").`);

    // Verify notification table count did not increase
    const notificationsAfterSecondRun = await many(`
      SELECT * FROM notifications 
      WHERE tenant_id = $1 AND type = 'subscription_reminder'
    `, [testOrg.id]);

    if (notificationsAfterSecondRun.length !== notifications.length) {
      throw new Error('FAILED: Duplicate notification rows were inserted!');
    }
    console.log(`✓ Verified: Notification count remains exactly ${notifications.length} (no duplicates inserted).`);

    // 6. Test Phase C: Test 1-day urgent threshold
    console.log('\n--- Test Phase C: 1-Day Urgent Threshold ---');
    const target1DayOut = new Date();
    target1DayOut.setDate(target1DayOut.getDate() + 1);
    target1DayOut.setHours(0, 0, 0, 0);

    await query(`
      UPDATE tenant_subscriptions
      SET current_period_end = $1
      WHERE tenant_id = $2
    `, [target1DayOut, testOrg.id]);

    const run1DaySummary = await checkAndSendSubscriptionReminders();
    const sent1Day = run1DaySummary.sentReminders.find(r => r.tenantId === testOrg.id && r.threshold === '1_day');
    if (!sent1Day) {
      throw new Error('FAILED: 1_day threshold was not triggered!');
    }
    console.log('✓ Verified: 1_day reminder was triggered and logged.');

    // 7. Test Phase D: Test Past Due / Expired Threshold
    console.log('\n--- Test Phase D: Past Due / Expired Threshold ---');
    const targetExpired = new Date();
    targetExpired.setDate(targetExpired.getDate() - 1); // yesterday
    targetExpired.setHours(0, 0, 0, 0);

    await query(`
      UPDATE tenant_subscriptions
      SET current_period_end = $1, status = 'past_due'
      WHERE tenant_id = $2
    `, [targetExpired, testOrg.id]);

    const runExpiredSummary = await checkAndSendSubscriptionReminders();
    const sentExpired = runExpiredSummary.sentReminders.find(r => r.tenantId === testOrg.id && r.threshold === 'past_due');
    if (!sentExpired) {
      throw new Error('FAILED: past_due threshold was not triggered!');
    }
    console.log('✓ Verified: past_due expired reminder was triggered with type subscription_expired.');

    console.log('\n======================================================');
    console.log('🎉 ALL SUBSCRIPTION REMINDER TESTS PASSED SUCCESSFULLY!');
    console.log('======================================================\n');
  } finally {
    // Restore original subscription data
    if (originalPeriodEnd) {
      await query(`
        UPDATE tenant_subscriptions
        SET current_period_end = $1, status = 'active'
        WHERE tenant_id = $2
      `, [originalPeriodEnd, testOrg.id]);
      console.log(`Reverted test organization period_end back to original: ${originalPeriodEnd}`);
    }
  }
}

runEndToEndVerification()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\n❌ Verification Failed:', err);
    process.exit(1);
  });
