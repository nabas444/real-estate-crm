import cron from 'node-cron';
import { query, one, many, withAdvisoryLock } from '../db.js';
import config from '../config.js';
import { logger } from '../util/logger.js';
import { sendToUser } from '../services/sseService.js';
import {
  sendEmail,
  buildSubscriptionReminderEmail,
  buildInvoiceReminderEmail
} from '../util/email.js';

// Fixed PostgreSQL advisory lock to guarantee mutual exclusion across instances/workers
export const SUBSCRIPTION_REMINDERS_LOCK_ID = 849201955;

/**
 * Format date nicely for in-app notification messages
 */
function formatHumanDate(date) {
  if (!date) return '';
  return new Date(date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

/**
 * Core reminder evaluation logic
 * Scans subscriptions & unpaid invoices, checks thresholds, avoids duplicates,
 * dispatches in-app notifications and branded emails.
 *
 * @param {Object} [options]
 * @param {boolean} [options.force=false] - Bypass duplicate check (useful for tests)
 * @returns {Promise<Object>} summary
 */
export async function checkAndSendSubscriptionReminders({ force = false } = {}) {
  return await withAdvisoryLock(SUBSCRIPTION_REMINDERS_LOCK_ID, async () => {
    logger.info('[SubscriptionReminders] Starting evaluation run...', { force });

    const now = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const msPerDay = 1000 * 60 * 60 * 24;

    const summary = {
      evaluatedSubscriptions: 0,
      evaluatedInvoices: 0,
      sentReminders: [],
      skippedDuplicates: [],
      errors: []
    };

    // ───────────────────────────────────────────────────────────────────────────
    // 1. EVALUATE TENANT SUBSCRIPTIONS
    // ───────────────────────────────────────────────────────────────────────────
    let subRows = [];
    try {
      subRows = await many(`
        SELECT 
          ts.id AS subscription_id,
          ts.tenant_id,
          ts.status AS subscription_status,
          ts.current_period_start,
          ts.current_period_end,
          ts.trial_ends_at,
          ts.renewal_date,
          ts.billing_cycle,
          ts.custom_price,
          p.name AS plan_name,
          p.price_monthly,
          p.price_annual,
          o.name AS tenant_name,
          o.email AS tenant_email,
          o.status AS org_status
        FROM tenant_subscriptions ts
        JOIN organizations o ON o.id = ts.tenant_id
        LEFT JOIN plans p ON p.id = ts.plan_id
        WHERE ts.status IN ('active', 'trial', 'past_due')
          AND o.status != 'cancelled'
        ORDER BY ts.id ASC
      `);
    } catch (dbErr) {
      logger.error('[SubscriptionReminders] Failed to query subscriptions:', dbErr);
      summary.errors.push({ stage: 'query_subscriptions', error: dbErr.message });
      return summary;
    }

    summary.evaluatedSubscriptions = subRows.length;

    for (const sub of subRows) {
      const targetDate = sub.current_period_end || sub.trial_ends_at || sub.renewal_date;
      if (!targetDate) continue;

      const targetEnd = new Date(targetDate);
      const targetMidnight = new Date(targetEnd.getFullYear(), targetEnd.getMonth(), targetEnd.getDate());
      const daysLeft = Math.round((targetMidnight.getTime() - todayMidnight.getTime()) / msPerDay);

      // Determine threshold category
      let threshold = null;
      let notificationType = 'subscription_reminder';
      let title = '';
      let body = '';

      const planTitle = sub.plan_name || 'Standard';
      const formattedDate = formatHumanDate(targetDate);

      if (daysLeft === 7) {
        threshold = '7_days';
        title = `Your ${planTitle} subscription renews in 7 days`;
        body = `Your subscription for ${sub.tenant_name} is scheduled to renew on ${formattedDate}. Ensure your payment method is active.`;
      } else if (daysLeft === 3) {
        threshold = '3_days';
        title = `Your ${planTitle} subscription renews in 3 days`;
        body = `Your subscription for ${sub.tenant_name} will renew on ${formattedDate}. Review your plan and billing info.`;
      } else if (daysLeft === 1) {
        threshold = '1_day';
        title = `Urgent: Your ${planTitle} subscription renews tomorrow`;
        body = `Your subscription for ${sub.tenant_name} renews tomorrow (${formattedDate}). Verify your payment details now.`;
      } else if (daysLeft === 0) {
        threshold = 'expires_today';
        title = `Your ${planTitle} subscription expires today`;
        body = `Your subscription period ends today (${formattedDate}). Confirm renewal to avoid service interruptions.`;
      } else if (daysLeft < 0 || sub.subscription_status === 'past_due' || sub.org_status === 'past_due') {
        threshold = 'past_due';
        notificationType = 'subscription_expired';
        title = `Your subscription has expired — renew now to avoid service interruption`;
        body = `Your ${planTitle} subscription expired on ${formattedDate} and is past due. Settle your balance to maintain full workspace access.`;
      }

      if (!threshold) continue;

      // Duplicate prevention check
      if (!force) {
        try {
          const existingLog = await one(`
            SELECT id FROM subscription_reminder_log
            WHERE tenant_id = $1 
              AND threshold = $2 
              AND (
                period_end = $3 
                OR sent_at >= CURRENT_DATE
              )
            LIMIT 1
          `, [sub.tenant_id, threshold, targetMidnight]);

          if (existingLog) {
            summary.skippedDuplicates.push({
              tenantId: sub.tenant_id,
              subscriptionId: sub.subscription_id,
              threshold,
              reason: 'Already sent for this period/today'
            });
            continue;
          }
        } catch (logCheckErr) {
          logger.warn('[SubscriptionReminders] Duplicate check warning:', logCheckErr.message);
        }
      }

      // Query admin/manager users for this tenant
      let adminUsers = [];
      try {
        adminUsers = await many(`
          SELECT id, name, email FROM users
          WHERE tenant_id = $1 AND role IN ('admin', 'manager') AND active = true
          ORDER BY id ASC
        `, [sub.tenant_id]);

        if (adminUsers.length === 0) {
          adminUsers = await many(`
            SELECT id, name, email FROM users
            WHERE tenant_id = $1 AND active = true
            ORDER BY id ASC LIMIT 1
          `, [sub.tenant_id]);
        }
      } catch (userErr) {
        logger.error(`[SubscriptionReminders] Error querying users for tenant ${sub.tenant_id}:`, userErr);
      }

      // 1. Insert In-App Notifications
      const insertedNotificationIds = [];
      for (const adminUser of adminUsers) {
        try {
          const createdNotif = await one(`
            INSERT INTO notifications (user_id, tenant_id, type, title, body, link)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *
          `, [adminUser.id, sub.tenant_id, notificationType, title, body, '/billing']);

          insertedNotificationIds.push(createdNotif.id);

          // Push real-time notification update via SSE if user is online
          try {
            const unreadCount = await one(`
              SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND read = false
            `, [adminUser.id]);
            sendToUser(adminUser.id, 'notification', {
              notification: createdNotif,
              unread: unreadCount ? unreadCount.count : 1
            });
          } catch (sseErr) {
            // Non-fatal SSE push warning
          }
        } catch (notifErr) {
          logger.error(`[SubscriptionReminders] Failed to insert notification for user ${adminUser.id}:`, notifErr);
        }
      }

      // 2. Dispatch Email
      const recipientEmail = sub.tenant_email || adminUsers[0]?.email;
      let emailResult = { ok: false };

      if (recipientEmail) {
        const billingUrl = `${config.clientUrl}/billing`;
        const emailContent = buildSubscriptionReminderEmail({
          tenantName: sub.tenant_name,
          planName: planTitle,
          daysLeft,
          renewalDate: targetDate,
          actionUrl: billingUrl,
          threshold
        });

        try {
          emailResult = await sendEmail({
            to: recipientEmail,
            subject: emailContent.subject,
            html: emailContent.html,
            text: emailContent.text
          });
        } catch (mailErr) {
          logger.error(`[SubscriptionReminders] Email delivery failed for ${recipientEmail}:`, mailErr);
          emailResult = { ok: false, error: mailErr.message };
        }
      }

      // 3. Record in subscription_reminder_log to prevent duplicate sends
      try {
        await query(`
          INSERT INTO subscription_reminder_log (
            tenant_id, subscription_id, threshold, period_end,
            channel, recipient_email, metadata
          ) VALUES ($1, $2, $3, $4, $5, $6, $7)
        `, [
          sub.tenant_id,
          sub.subscription_id,
          threshold,
          targetMidnight,
          recipientEmail ? 'all' : 'in_app',
          recipientEmail || null,
          JSON.stringify({
            daysLeft,
            notificationIds: insertedNotificationIds,
            emailStatus: emailResult
          })
        ]);
      } catch (logInsertErr) {
        logger.error('[SubscriptionReminders] Failed to insert into reminder log:', logInsertErr);
      }

      summary.sentReminders.push({
        type: 'subscription',
        tenantId: sub.tenant_id,
        subscriptionId: sub.subscription_id,
        threshold,
        recipientEmail,
        notificationsCreated: insertedNotificationIds.length,
        emailProvider: emailResult.provider || null
      });
    }

    // ───────────────────────────────────────────────────────────────────────────
    // 2. EVALUATE UNPAID INVOICES
    // ───────────────────────────────────────────────────────────────────────────
    let invoiceRows = [];
    try {
      invoiceRows = await many(`
        SELECT 
          i.id AS invoice_id,
          i.invoice_number,
          i.tenant_id,
          i.amount,
          i.status AS invoice_status,
          i.due_date,
          o.name AS tenant_name,
          o.email AS tenant_email
        FROM invoices i
        JOIN organizations o ON o.id = i.tenant_id
        WHERE i.status IN ('pending', 'overdue', 'unpaid')
          AND i.due_date IS NOT NULL
          AND o.status != 'cancelled'
        ORDER BY i.id ASC
      `);
    } catch (invErr) {
      logger.error('[SubscriptionReminders] Failed to query invoices:', invErr);
      summary.errors.push({ stage: 'query_invoices', error: invErr.message });
    }

    summary.evaluatedInvoices = invoiceRows.length;

    for (const inv of invoiceRows) {
      const dueEnd = new Date(inv.due_date);
      const dueMidnight = new Date(dueEnd.getFullYear(), dueEnd.getMonth(), dueEnd.getDate());
      const dueDays = Math.round((dueMidnight.getTime() - todayMidnight.getTime()) / msPerDay);

      let invThreshold = null;
      if (dueDays === 7) invThreshold = 'invoice_7_days';
      else if (dueDays === 3) invThreshold = 'invoice_3_days';
      else if (dueDays === 1) invThreshold = 'invoice_1_day';
      else if (dueDays === 0) invThreshold = 'invoice_due_today';
      else if (dueDays < 0 || inv.invoice_status === 'overdue') invThreshold = 'invoice_overdue';

      if (!invThreshold) continue;

      // Duplicate prevention
      if (!force) {
        try {
          const existingInvLog = await one(`
            SELECT id FROM subscription_reminder_log
            WHERE invoice_id = $1 
              AND threshold = $2 
              AND sent_at >= CURRENT_DATE - INTERVAL '1 day'
            LIMIT 1
          `, [inv.invoice_id, invThreshold]);

          if (existingInvLog) {
            summary.skippedDuplicates.push({
              tenantId: inv.tenant_id,
              invoiceId: inv.invoice_id,
              threshold: invThreshold,
              reason: 'Already sent recently'
            });
            continue;
          }
        } catch (e) {
          logger.warn('[SubscriptionReminders] Invoice duplicate check warning:', e.message);
        }
      }

      // Query admin/manager users
      let adminUsers = [];
      try {
        adminUsers = await many(`
          SELECT id, name, email FROM users
          WHERE tenant_id = $1 AND role IN ('admin', 'manager') AND active = true
          ORDER BY id ASC
        `, [inv.tenant_id]);
      } catch (_) {}

      const formattedDueDate = formatHumanDate(inv.due_date);
      const isOverdue = invThreshold === 'invoice_overdue';
      const invTitle = isOverdue
        ? `Invoice ${inv.invoice_number} is overdue — settle payment`
        : `Invoice ${inv.invoice_number} payment due on ${formattedDueDate}`;
      const invBody = isOverdue
        ? `Invoice ${inv.invoice_number} ($${inv.amount}) is overdue. Please settle payment to prevent service interruption.`
        : `Invoice ${inv.invoice_number} ($${inv.amount}) is due on ${formattedDueDate}. Click to review and pay.`;

      const notifIds = [];
      for (const admin of adminUsers) {
        try {
          const notif = await one(`
            INSERT INTO notifications (user_id, tenant_id, type, title, body, link)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *
          `, [admin.id, inv.tenant_id, isOverdue ? 'subscription_expired' : 'subscription_reminder', invTitle, invBody, '/billing']);
          notifIds.push(notif.id);
        } catch (_) {}
      }

      // Email dispatch
      const recipientEmail = inv.tenant_email || adminUsers[0]?.email;
      let emailRes = { ok: false };
      if (recipientEmail) {
        const billingUrl = `${config.clientUrl}/billing`;
        const emailContent = buildInvoiceReminderEmail({
          tenantName: inv.tenant_name,
          invoiceNumber: inv.invoice_number,
          amount: inv.amount,
          dueDate: inv.due_date,
          actionUrl: billingUrl,
          threshold: invThreshold
        });

        try {
          emailRes = await sendEmail({
            to: recipientEmail,
            subject: emailContent.subject,
            html: emailContent.html,
            text: emailContent.text
          });
        } catch (e) {
          logger.error(`[SubscriptionReminders] Invoice email delivery failed:`, e);
        }
      }

      // Record in log
      try {
        await query(`
          INSERT INTO subscription_reminder_log (
            tenant_id, invoice_id, threshold, period_end,
            channel, recipient_email, metadata
          ) VALUES ($1, $2, $3, $4, $5, $6, $7)
        `, [
          inv.tenant_id,
          inv.invoice_id,
          invThreshold,
          dueMidnight,
          recipientEmail ? 'all' : 'in_app',
          recipientEmail || null,
          JSON.stringify({ notifIds, emailRes })
        ]);
      } catch (e) {}

      summary.sentReminders.push({
        type: 'invoice',
        tenantId: inv.tenant_id,
        invoiceId: inv.invoice_id,
        threshold: invThreshold,
        recipientEmail,
        notificationsCreated: notifIds.length
      });
    }

    logger.info('[SubscriptionReminders] Run complete', summary);
    return summary;
  });
}

/**
 * Initializes the node-cron scheduler for subscription renewal & due-date reminders.
 * Runs once daily off-peak (default: 06:00 AM server time).
 * Guarded against double-registration on dev hot reload.
 *
 * @param {string} [cronExpression='0 6 * * *']
 * @returns {cron.ScheduledTask}
 */
export function initSubscriptionRemindersCron(cronExpression = '0 6 * * *') {
  if (global.__subscriptionRemindersCronJob) {
    try {
      global.__subscriptionRemindersCronJob.stop();
      logger.info('[SubscriptionReminders] Stopped existing cron scheduler before re-registration');
    } catch (stopErr) {
      logger.warn('[SubscriptionReminders] Warning stopping existing cron scheduler:', stopErr.message);
    }
  }

  console.log(`⏰ Initializing Subscription Reminders Cron Scheduler (${cronExpression})...`);
  logger.info(`[SubscriptionReminders] Registering cron scheduler with expression: "${cronExpression}"`);

  const task = cron.schedule(cronExpression, async () => {
    try {
      await checkAndSendSubscriptionReminders();
    } catch (err) {
      console.error('[SubscriptionReminders] Cron execution error:', err);
      logger.error('[SubscriptionReminders] Cron execution error:', { error: err.message, stack: err.stack });
    }
  });

  global.__subscriptionRemindersCronJob = task;
  return task;
}

export default {
  checkAndSendSubscriptionReminders,
  initSubscriptionRemindersCron
};
