import cron from 'node-cron';
import { query, one, many, withAdvisoryLock } from '../db.js';
import config from '../config.js';
import { logger } from '../util/logger.js';
import {
  dispatchNotification,
  sendAppointmentReminderEmail,
  sendSms,
  isChannelEnabled
} from '../services/notificationService.js';

// Fixed PostgreSQL advisory lock for mutual exclusion across clustered instances
export const APPOINTMENT_REMINDERS_LOCK_ID = 849201960;

/**
 * Format a human-readable appointment timeframe string
 */
function formatAppointmentTime(date) {
  if (!date) return '';
  return new Date(date).toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
}

/**
 * Core appointment reminder evaluation logic.
 * Scans upcoming scheduled/confirmed appointments, determines 24h & 1h reminder eligibility,
 * avoids duplicates via appointment_reminder_log, and dispatches in-app, email, and SMS alerts.
 *
 * @param {Object} [options]
 * @param {boolean} [options.force=false] - Bypass duplicate check (useful for manual testing)
 * @returns {Promise<Object>} summary
 */
export async function checkAndSendAppointmentReminders({ force = false } = {}) {
  return await withAdvisoryLock(APPOINTMENT_REMINDERS_LOCK_ID, async () => {
    logger.info('[AppointmentReminders] Starting automated evaluation run...', { force });

    const summary = {
      evaluatedAppointments: 0,
      sentAgentReminders: 0,
      sentClientReminders: 0,
      skippedDuplicates: 0,
      errors: []
    };

    try {
      // Fetch upcoming appointments within the next 26 hours that are active
      const upcoming = await many(`
        SELECT 
          a.id, a.title, a.starts_at, a.ends_at, a.location, a.type, a.status, a.notes, a.tenant_id,
          a.agent_id, u.name AS agent_name, u.email AS agent_email, u.phone AS agent_phone,
          a.client_id, c.name AS client_name, c.email AS client_email, c.phone AS client_phone,
          p.title AS property_title,
          o.name AS organization_name
        FROM appointments a
        LEFT JOIN users u ON u.id = a.agent_id
        LEFT JOIN clients c ON c.id = a.client_id
        LEFT JOIN properties p ON p.id = a.property_id
        LEFT JOIN organizations o ON o.id = a.tenant_id
        WHERE a.status IN ('scheduled', 'confirmed')
          AND a.starts_at >= NOW() - INTERVAL '5 minutes'
          AND a.starts_at <= NOW() + INTERVAL '26 hours'
        ORDER BY a.starts_at ASC
      `);

      summary.evaluatedAppointments = upcoming.length;
      const nowMs = Date.now();

      for (const apt of upcoming) {
        const startMs = new Date(apt.starts_at).getTime();
        const diffHours = (startMs - nowMs) / (1000 * 60 * 60);

        // Determine applicable reminder thresholds
        const eligibleTypes = [];
        if (diffHours >= 20 && diffHours <= 26) {
          eligibleTypes.push('24h');
        }
        if (diffHours >= 0 && diffHours <= 1.5) {
          eligibleTypes.push('1h');
        }

        if (eligibleTypes.length === 0) continue;

        const timeStr = formatAppointmentTime(apt.starts_at);
        const orgName = apt.organization_name || 'NATSTONE HOMES';

        for (const reminderType of eligibleTypes) {
          // ── 1. AGENT REMINDER ───────────────────────────────────────────────
          if (apt.agent_id && apt.agent_email) {
            const alreadySent = force ? false : await one(`
              SELECT 1 FROM appointment_reminder_log 
              WHERE appointment_id = $1 AND reminder_type = $2 AND recipient_type = 'agent' AND channel = 'email'
            `, [apt.id, reminderType]);

            if (alreadySent) {
              summary.skippedDuplicates++;
            } else {
              try {
                // In-app notification
                await dispatchNotification({
                  userId: apt.agent_id,
                  tenantId: apt.tenant_id,
                  type: 'appointment',
                  title: `Upcoming ${apt.type || 'Appointment'}: ${apt.title}`,
                  body: `Scheduled for ${timeStr}${apt.location ? ` at ${apt.location}` : ''}${apt.client_name ? ` with ${apt.client_name}` : ''}.`,
                  link: '/appointments'
                });

                // Branded email notification
                await sendAppointmentReminderEmail({
                  to: apt.agent_email,
                  recipientName: apt.agent_name,
                  appointmentTitle: apt.title,
                  appointmentType: apt.type || 'viewing',
                  startsAt: apt.starts_at,
                  endsAt: apt.ends_at,
                  location: apt.location,
                  propertyTitle: apt.property_title,
                  otherPartyName: apt.client_name,
                  otherPartyRole: 'Client',
                  orgName,
                  reminderType
                });

                // SMS if phone provided and enabled
                if (apt.agent_phone) {
                  const smsEnabled = await isChannelEnabled(apt.agent_id, 'sms', 'appointment');
                  if (smsEnabled) {
                    await sendSms({
                      to: apt.agent_phone,
                      message: `[Reminder] ${apt.title} at ${timeStr}. Location: ${apt.location || 'N/A'}`
                    });
                  }
                }

                await query(`
                  INSERT INTO appointment_reminder_log 
                    (appointment_id, reminder_type, recipient_type, recipient_id, recipient_email, channel, sent_at)
                  VALUES ($1, $2, 'agent', $3, $4, 'email', NOW())
                  ON CONFLICT (appointment_id, reminder_type, recipient_type, channel) DO NOTHING
                `, [apt.id, reminderType, apt.agent_id, apt.agent_email]);

                summary.sentAgentReminders++;
              } catch (err) {
                logger.error('[AppointmentReminders] Error dispatching agent reminder:', { appointmentId: apt.id, error: err.message });
                summary.errors.push({ appointmentId: apt.id, recipient: 'agent', error: err.message });
              }
            }
          }

          // ── 2. CLIENT REMINDER ─────────────────────────────────────────────
          if (apt.client_email) {
            const alreadySentClient = force ? false : await one(`
              SELECT 1 FROM appointment_reminder_log 
              WHERE appointment_id = $1 AND reminder_type = $2 AND recipient_type = 'client' AND channel = 'email'
            `, [apt.id, reminderType]);

            if (alreadySentClient) {
              summary.skippedDuplicates++;
            } else {
              try {
                await sendAppointmentReminderEmail({
                  to: apt.client_email,
                  recipientName: apt.client_name,
                  appointmentTitle: apt.title,
                  appointmentType: apt.type || 'viewing',
                  startsAt: apt.starts_at,
                  endsAt: apt.ends_at,
                  location: apt.location,
                  propertyTitle: apt.property_title,
                  otherPartyName: apt.agent_name,
                  otherPartyRole: 'Property Advisor / Agent',
                  orgName,
                  reminderType
                });

                if (apt.client_phone) {
                  await sendSms({
                    to: apt.client_phone,
                    message: `Reminder from ${orgName}: Your ${apt.type || 'appointment'} is scheduled for ${timeStr}. Location: ${apt.location || 'N/A'}`
                  });
                }

                await query(`
                  INSERT INTO appointment_reminder_log 
                    (appointment_id, reminder_type, recipient_type, recipient_id, recipient_email, channel, sent_at)
                  VALUES ($1, $2, 'client', $3, $4, 'email', NOW())
                  ON CONFLICT (appointment_id, reminder_type, recipient_type, channel) DO NOTHING
                `, [apt.id, reminderType, apt.client_id || null, apt.client_email]);

                summary.sentClientReminders++;
              } catch (err) {
                logger.error('[AppointmentReminders] Error dispatching client reminder:', { appointmentId: apt.id, error: err.message });
                summary.errors.push({ appointmentId: apt.id, recipient: 'client', error: err.message });
              }
            }
          }
        }
      }

      logger.info('[AppointmentReminders] Run completed successfully', summary);
      return summary;
    } catch (err) {
      logger.error('[AppointmentReminders] Evaluation encountered fatal error:', { error: err.message, stack: err.stack });
      summary.errors.push({ fatal: true, error: err.message });
      return summary;
    }
  });
}

/**
 * Initialize automated recurring cron job for appointment reminders (runs every 15 minutes)
 */
export function initAppointmentRemindersCron() {
  const cronExpression = process.env.CRON_APPOINTMENT_REMINDERS || '*/15 * * * *';
  const timezone = process.env.CRON_TIMEZONE || 'Africa/Addis_Ababa';

  logger.info(`[AppointmentReminders] Registering cron scheduler with expression: "${cronExpression}" [Timezone: ${timezone}]`);

  cron.schedule(
    cronExpression,
    async () => {
      try {
        await checkAndSendAppointmentReminders();
      } catch (err) {
        logger.error('[AppointmentReminders] Cron trigger failed:', { error: err.message });
      }
    },
    {
      scheduled: true,
      timezone
    }
  );
}

export default {
  checkAndSendAppointmentReminders,
  initAppointmentRemindersCron,
  APPOINTMENT_REMINDERS_LOCK_ID
};
