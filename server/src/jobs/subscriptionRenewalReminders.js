import cron from 'node-cron';
import { query, one, many, withAdvisoryLock } from '../db.js';
import { logger } from '../util/logger.js';
import { dispatchNotification, sendEmail, renderEmailTemplate } from '../services/notificationService.js';
import config from '../config.js';

export const RENEWAL_REMINDERS_LOCK_ID = 849201970;

/**
 * Check if a reminder has already been logged/sent to prevent double-sends
 */
export async function isReminderLogged(subscriptionId, reminderType) {
  const row = await one(
    `SELECT id FROM notification_log WHERE subscription_id = $1 AND reminder_type = $2`,
    [subscriptionId, reminderType]
  );
  return Boolean(row);
}

/**
 * Record a successfully dispatched reminder in notification_log
 */
export async function recordReminderLogged(subscriptionId, reminderType, metadata = {}) {
  await query(
    `INSERT INTO notification_log (subscription_id, reminder_type, metadata, sent_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (subscription_id, reminder_type) DO NOTHING`,
    [subscriptionId, reminderType, JSON.stringify(metadata)]
  );
}

/**
 * Daily job to evaluate upcoming renewals, grace periods, and dispatch reminders
 */
export async function runSubscriptionRenewalReminders() {
  return await withAdvisoryLock(RENEWAL_REMINDERS_LOCK_ID, async () => {
    logger.info('[Renewal Reminders] 🔄 Evaluating subscription renewal reminder schedule...');

    const rows = await many(`
      SELECT DISTINCT ON (ts.id)
        ts.id AS subscription_id,
        ts.tenant_id,
        ts.status AS sub_status,
        ts.current_period_end,
        ts.grace_ends_at,
        p.name AS plan_name,
        p.code AS plan_code,
        o.name AS agency_name,
        u.id AS admin_user_id,
        u.name AS admin_name,
        u.email AS admin_email
      FROM tenant_subscriptions ts
      JOIN organizations o ON o.id = ts.tenant_id
      LEFT JOIN plans p ON p.id = ts.plan_id
      LEFT JOIN users u ON u.tenant_id = o.id AND u.role IN ('admin', 'manager') AND u.active = true
      WHERE ts.status IN ('active', 'trial', 'past_due')
      ORDER BY ts.id, u.id ASC
    `);

    const summary = {
      evaluated: rows.length,
      sent7d: 0,
      sent3d: 0,
    sent1d: 0,
    sentDay0Overdue: 0,
    sentMidGrace: 0,
    skippedDuplicate: 0
  };

  const now = new Date();

  for (const item of rows) {
    if (!item.current_period_end) continue;

    const periodEnd = new Date(item.current_period_end);
    const msUntilEnd = periodEnd.getTime() - now.getTime();
    const daysUntilEnd = msUntilEnd / (1000 * 60 * 60 * 24);
    const daysOverdue = -daysUntilEnd;

    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const targetDate = new Date(periodEnd.getFullYear(), periodEnd.getMonth(), periodEnd.getDate());
    const dayDiff = Math.round((targetDate.getTime() - startOfToday.getTime()) / (1000 * 60 * 60 * 24));

    let targetReminderType = null;
    let title = '';
    let message = '';

    // 1. Reminders before expiry (7d, 3d, 1d)
    if (item.sub_status === 'active' || item.sub_status === 'trial') {
      if (dayDiff === 7 || (daysUntilEnd <= 7.5 && daysUntilEnd > 5.5)) {
        targetReminderType = 'reminder_7d';
        title = `Upcoming Renewal in 7 Days: ${item.plan_name || 'CRM'}`;
        message = `Your ${item.plan_name} plan for ${item.agency_name} renews on ${periodEnd.toLocaleDateString()}. Please ensure Telebirr or payment method is up to date.`;
      } else if (dayDiff === 3 || (daysUntilEnd <= 3.5 && daysUntilEnd > 1.5)) {
        targetReminderType = 'reminder_3d';
        title = `Subscription Renewal in 3 Days: ${item.plan_name || 'CRM'}`;
        message = `Your ${item.plan_name} plan for ${item.agency_name} renews in 3 days on ${periodEnd.toLocaleDateString()}.`;
      } else if (dayDiff === 1 || (daysUntilEnd <= 1.5 && daysUntilEnd > 0)) {
        targetReminderType = 'reminder_1d';
        title = `Action Required: Subscription Renews Tomorrow`;
        message = `Your ${item.plan_name} subscription will renew tomorrow. Settle your renewal via Telebirr to avoid grace period transition.`;
      }
    }

    // 2. Reminders during grace period
    if (item.sub_status === 'past_due') {
      const graceEnd = item.grace_ends_at ? new Date(item.grace_ends_at) : new Date(periodEnd.getTime() + 5 * 24 * 60 * 60 * 1000);

      // On entering past_due (Day 0): "overdue, access ends in 5 days"
      if (dayDiff === 0 || dayDiff === -1 || (daysOverdue >= 0 && daysOverdue < 1.8)) {
        targetReminderType = 'overdue_day0';
        title = '⚠️ Subscription Overdue: Access Ends in 5 Days';
        message = `Your subscription period has ended. Your agency is currently in a 5-day grace period. Access will be locked on ${graceEnd.toLocaleDateString()} if payment is not confirmed.`;
      }
      // Mid-grace (e.g. Day 2 of past_due): second reminder
      else if (dayDiff === -2 || dayDiff === -3 || (daysOverdue >= 1.8 && daysOverdue < 3.8)) {
        targetReminderType = 'mid_grace_day2';
        title = '🚨 Urgent: 3 Days Remaining in Subscription Grace Period';
        message = `This is your second notice: Your subscription grace period expires in 3 days (${graceEnd.toLocaleDateString()}). Please renew via Telebirr immediately to maintain uninterrupted service.`;
      }
    }

    if (!targetReminderType) continue;

    // Check notification_log to prevent double-sends across job restarts
    const alreadySent = await isReminderLogged(item.subscription_id, targetReminderType);
    if (alreadySent) {
      summary.skippedDuplicate++;
      continue;
    }

    // Dispatch in-app notification + email using existing notificationService & sendEmail
    try {
      if (item.admin_user_id) {
        await dispatchNotification({
          userId: item.admin_user_id,
          tenantId: item.tenant_id,
          type: 'subscription',
          title,
          body: message,
          link: '/billing',
          metadata: {
            agency_name: item.agency_name,
            reminder_type: targetReminderType,
            days_remaining: item.days_remaining != null ? item.days_remaining : undefined,
            days_overdue: item.days_overdue != null ? item.days_overdue : undefined
          }
        });
      }

      if (item.admin_email) {
        const emailHtml = renderEmailTemplate({
          title,
          preheader: 'Important notice regarding your real estate CRM subscription',
          bodyHtml: `<p>Hello ${item.admin_name || 'Agency Administrator'},</p><p>${message}</p>`,
          actionUrl: `${config.clientUrl}/billing`,
          actionText: 'Renew Subscription via Telebirr',
          orgName: item.agency_name
        });

        await sendEmail({
          to: item.admin_email,
          subject: title,
          html: emailHtml
        }).catch(err => logger.warn('[Renewal Reminders] Email dispatch warning:', err.message));
      }

      // Record in notification_log table
      await recordReminderLogged(item.subscription_id, targetReminderType, {
        tenantId: item.tenant_id,
        recipientEmail: item.admin_email,
        daysUntilEnd: Math.round(daysUntilEnd)
      });

      if (targetReminderType === 'reminder_7d') summary.sent7d++;
      if (targetReminderType === 'reminder_3d') summary.sent3d++;
      if (targetReminderType === 'reminder_1d') summary.sent1d++;
      if (targetReminderType === 'overdue_day0') summary.sentDay0Overdue++;
      if (targetReminderType === 'mid_grace_day2') summary.sentMidGrace++;
      logger.info(`[Renewal Reminders] Successfully logged & sent "${targetReminderType}" for subscription ${item.subscription_id}`);
    } catch (err) {
      logger.error(`[Renewal Reminders] Error sending ${targetReminderType} for subscription ${item.subscription_id}:`, { error: err.message });
    }
  }

    logger.info('[Renewal Reminders] Run complete:', summary);
    return summary;
  });
}

/**
 * Initializes the daily cron job for renewal notifications (e.g. 07:00 AM daily)
 */
export function initSubscriptionRenewalRemindersCron() {
  const tz = process.env.CRON_TIMEZONE || 'Africa/Addis_Ababa';
  logger.info(`[Renewal Reminders] Scheduling daily renewal notifications: 07:00 AM daily (0 7 * * *) [Timezone: ${tz}]`);

  const task = cron.schedule('0 7 * * *', async () => {
    try {
      await runSubscriptionRenewalReminders();
    } catch (err) {
      logger.error('[Renewal Reminders] Cron run error:', { error: err.message });
    }
  }, {
    timezone: tz
  });

  return task;
}

export default {
  runSubscriptionRenewalReminders,
  initSubscriptionRenewalRemindersCron,
  isReminderLogged,
  recordReminderLogged
};
