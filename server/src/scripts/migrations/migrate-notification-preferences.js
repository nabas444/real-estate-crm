import { query } from '../../db.js';

/**
 * Migration: Notification Preferences & Multi-Channel Communications
 * - Adds notification_preferences table allowing granular opt-in/opt-out per channel (in_app, email, sms)
 * - Sets up indexes for quick preference lookups on fan-out
 */
export async function runNotificationPreferencesMigration() {
  console.log('🔄 Checking notification preferences table & channel routing...');

  await query(`
    CREATE TABLE IF NOT EXISTS notification_preferences (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
      channel TEXT NOT NULL CHECK (channel IN ('in_app', 'email', 'sms')),
      event_type TEXT NOT NULL,
      enabled BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(user_id, channel, event_type)
    );

    CREATE INDEX IF NOT EXISTS idx_notif_pref_user_channel ON notification_preferences(user_id, channel);
    CREATE INDEX IF NOT EXISTS idx_notif_pref_tenant ON notification_preferences(tenant_id);
  `);

  console.log('✅ Notification preferences schema verified.');
}
