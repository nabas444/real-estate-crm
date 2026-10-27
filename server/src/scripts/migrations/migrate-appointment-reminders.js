import { pool } from '../../db.js';

export async function runAppointmentRemindersMigration() {
  const client = await pool.connect();
  try {
    console.log('⏰ Checking appointment reminders schema and idempotency log...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS appointment_reminder_log (
        id SERIAL PRIMARY KEY,
        appointment_id INTEGER NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
        reminder_type VARCHAR(30) NOT NULL,
        recipient_type VARCHAR(20) NOT NULL,
        recipient_id INTEGER,
        recipient_email VARCHAR(255),
        channel VARCHAR(20) NOT NULL,
        sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_appointment_reminder_idempotency UNIQUE (appointment_id, reminder_type, recipient_type, channel)
      );

      CREATE INDEX IF NOT EXISTS idx_appointment_reminder_log_lookup 
      ON appointment_reminder_log(appointment_id, reminder_type);
    `);
    console.log('✅ Appointment reminders schema verified.');
  } catch (err) {
    console.error('Failed to run appointment reminders migration:', err.message);
  } finally {
    client.release();
  }
}
