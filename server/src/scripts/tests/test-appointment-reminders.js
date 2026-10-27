import { pool, one, query } from '../../db.js';
import { checkAndSendAppointmentReminders } from '../../jobs/appointmentReminders.js';

(async () => {
  const agent = await one("SELECT id, email, name, tenant_id FROM users WHERE role = 'agent' AND tenant_id = 1 LIMIT 1");
  const client = await one("SELECT id, email, name FROM clients WHERE tenant_id = 1 LIMIT 1");

  console.log('Testing with Agent:', agent?.name, 'Client:', client?.name);

  // Create test appointment for 45 minutes from now (falls into 1h window: <= 1.5h)
  const in45Mins = new Date(Date.now() + 45 * 60 * 1000);
  const apt = await one(`
    INSERT INTO appointments (title, starts_at, ends_at, location, type, status, agent_id, client_id, tenant_id)
    VALUES ('Urgent Viewing & Negotiation Test', $1, $2, 'Bole Sky Tower, Apt 402', 'viewing', 'scheduled', $3, $4, 1)
    RETURNING id, title, starts_at
  `, [in45Mins.toISOString(), new Date(in45Mins.getTime() + 3600000).toISOString(), agent.id, client.id]);

  console.log('Created test appointment:', apt.id, apt.title);

  // Run reminder check
  const summary1 = await checkAndSendAppointmentReminders();
  console.log('First Run Summary:', summary1);

  // Check appointment_reminder_log
  const logs = await query('SELECT * FROM appointment_reminder_log WHERE appointment_id = $1', [apt.id]);
  console.log('Reminder logs recorded:', logs.rows.length, logs.rows.map(r => `${r.recipient_type}:${r.reminder_type}`));

  // Run again to verify idempotency (must skip duplicates)
  const summary2 = await checkAndSendAppointmentReminders();
  console.log('Second Run Summary (Idempotency check):', summary2);

  // Clean up
  await query('DELETE FROM appointments WHERE id = $1', [apt.id]);
  console.log('Cleaned up test appointment.');

  if (summary1.sentAgentReminders > 0 && summary2.skippedDuplicates > 0) {
    console.log('✅ PASS: Appointment reminders evaluated and idempotency confirmed.');
  } else {
    throw new Error('Reminder counts or duplicate skipping mismatch');
  }

  process.exit(0);
})().catch(e => {
  console.error('Error during test:', e);
  process.exit(1);
});
