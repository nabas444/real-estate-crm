import { query, one, many, withTransaction } from '../db.js';
import { dispatchNotification, sendEmail } from './notificationService.js';
import config from '../config.js';

/**
 * Subscription Lifecycle Automation Service
 * Handles deadline evaluation, staged dunning warnings (T-7, T-3, T-1),
 * transition to past_due / read-only grace period, and auto-suspension.
 */

export async function evaluateSubscriptionLifecycle() {
  console.log('🔄 Running automated subscription lifecycle check...');

  const rows = await many(`
    SELECT DISTINCT ON (o.id)
      o.id AS tenant_id, o.name AS tenant_name, o.slug AS tenant_slug,
      o.status AS org_status, o.grace_period_ends_at,
      ts.id AS subscription_id, ts.status AS sub_status,
      ts.current_period_end, ts.trial_ends_at,
      p.name AS plan_name,
      u.id AS admin_user_id, u.name AS admin_name, u.email AS admin_email
    FROM organizations o
    LEFT JOIN tenant_subscriptions ts ON ts.tenant_id = o.id
    LEFT JOIN plans p ON p.id = ts.plan_id
    LEFT JOIN users u ON u.tenant_id = o.id AND u.role IN ('admin', 'manager') AND u.active = true
    WHERE o.status != 'cancelled'
    ORDER BY o.id, u.id ASC
  `);

  const summary = {
    evaluated: rows.length,
    warned7d: 0,
    warned3d: 0,
    warned1d: 0,
    markedPastDue: 0,
    suspended: 0
  };

  const now = new Date();

  for (const org of rows) {
    const periodEnd = org.current_period_end ? new Date(org.current_period_end) : (org.trial_ends_at ? new Date(org.trial_ends_at) : null);
    if (!periodEnd) continue;

    const msUntilEnd = periodEnd.getTime() - now.getTime();
    const daysUntilEnd = msUntilEnd / (1000 * 60 * 60 * 24);

    // -----------------------------------------------------------------------
    // 1. Staged Warnings: T-7, T-3, T-1 days
    // -----------------------------------------------------------------------
    if ((org.org_status === 'active' || org.org_status === 'trial') && daysUntilEnd > 0) {
      if (daysUntilEnd <= 7 && daysUntilEnd > 6) {
        const alreadyWarned = await hasRecentEvent(org.tenant_id, 'warning_7d', 10);
        if (!alreadyWarned) {
          await issueWarning(org, 'warning_7d', 7);
          summary.warned7d++;
        }
      } else if (daysUntilEnd <= 3 && daysUntilEnd > 2) {
        const alreadyWarned = await hasRecentEvent(org.tenant_id, 'warning_3d', 5);
        if (!alreadyWarned) {
          await issueWarning(org, 'warning_3d', 3);
          summary.warned3d++;
        }
      } else if (daysUntilEnd <= 1) {
        const alreadyWarned = await hasRecentEvent(org.tenant_id, 'warning_1d', 2);
        if (!alreadyWarned) {
          await issueWarning(org, 'warning_1d', 1);
          summary.warned1d++;
        }
      }
    }

    // -----------------------------------------------------------------------
    // 2. Period Expired: Transition from 'active'/'trial' to 'past_due' (5-day Grace Period)
    // -----------------------------------------------------------------------
    if ((org.org_status === 'active' || org.org_status === 'trial') && daysUntilEnd <= 0) {
      const gracePeriodEnd = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);

      await withTransaction(async (dbClient) => {
        await dbClient.query(
          `UPDATE organizations SET status = 'past_due', grace_period_ends_at = $1 WHERE id = $2`,
          [gracePeriodEnd, org.tenant_id]
        );
        if (org.subscription_id) {
          await dbClient.query(
            `UPDATE tenant_subscriptions SET status = 'past_due', grace_ends_at = $1 WHERE id = $2`,
            [gracePeriodEnd, org.subscription_id]
          );
        }
        await dbClient.query(
          `INSERT INTO subscription_events (tenant_id, subscription_id, event_type, from_status, to_status, reason, metadata)
           VALUES ($1, $2, 'past_due', $3, 'past_due', 'Subscription period reached without renewal (5-day grace period started)', $4)`,
          [org.tenant_id, org.subscription_id, org.org_status, JSON.stringify({ grace_period_ends_at: gracePeriodEnd })]
        );
      });

      // Send overdue alert
      if (org.admin_user_id) {
        await dispatchNotification({
          userId: org.admin_user_id,
          tenantId: org.tenant_id,
          type: 'subscription',
          title: '⚠️ Subscription Overdue: 5-Day Grace Period Active',
          body: `Your ${org.plan_name || 'CRM'} subscription reached its renewal date. Access will expire in 5 days on ${gracePeriodEnd.toLocaleDateString()}. Please renew your plan to prevent service interruption.`,
          link: '/billing',
          metadata: {
            tenant_id: org.tenant_id,
            plan_name: org.plan_name,
            status: 'past_due'
          }
        });
      }

      summary.markedPastDue++;
    }

    // -----------------------------------------------------------------------
    // 3. Grace Period Expired: Transition from 'past_due' to 'expired'
    // -----------------------------------------------------------------------
    if (org.org_status === 'past_due') {
      const graceEnd = org.grace_period_ends_at ? new Date(org.grace_period_ends_at) : null;
      if (graceEnd && graceEnd.getTime() <= now.getTime()) {
        await withTransaction(async (dbClient) => {
          await dbClient.query(
            `UPDATE organizations SET status = 'expired' WHERE id = $1`,
            [org.tenant_id]
          );
          if (org.subscription_id) {
            await dbClient.query(
              `UPDATE tenant_subscriptions SET status = 'expired' WHERE id = $1`,
              [org.subscription_id]
            );
          }
          await dbClient.query(
            `INSERT INTO subscription_events (tenant_id, subscription_id, event_type, from_status, to_status, reason)
             VALUES ($1, $2, 'expired', 'past_due', 'expired', '5-day grace period expired without payment confirmation')`,
            [org.tenant_id, org.subscription_id]
          );
        });

        if (org.admin_user_id) {
          await dispatchNotification({
            userId: org.admin_user_id,
            tenantId: org.tenant_id,
            type: 'subscription',
            title: '⛔ Agency Subscription Expired',
            body: 'Your 5-day grace period has expired. Platform access is now locked. Please complete renewal to restore immediate access to your workspace.',
            link: '/billing',
            metadata: {
              tenant_id: org.tenant_id,
              status: 'expired'
            }
          });
        }

        summary.suspended++;
      }
    }
  }

  console.log(`✅ Subscription lifecycle evaluation complete:`, summary);
  return summary;
}

async function hasRecentEvent(tenantId, eventType, days) {
  const row = await one(
    `SELECT id FROM subscription_events
     WHERE tenant_id = $1 AND event_type = $2 AND created_at >= now() - INTERVAL '${days} days'
     LIMIT 1`,
    [tenantId, eventType]
  );
  return Boolean(row);
}

async function issueWarning(org, eventType, daysLeft) {
  const title = `⚠️ Subscription Renewal Reminder: ${daysLeft} day${daysLeft > 1 ? 's' : ''} left`;
  const body = `Your ${org.plan_name || 'CRM'} subscription for ${org.tenant_name} will expire in ${daysLeft} day${daysLeft > 1 ? 's' : ''}. Please renew your plan to prevent service interruption.`;

  await query(
    `INSERT INTO subscription_events (tenant_id, subscription_id, event_type, from_status, to_status, reason, metadata)
     VALUES ($1, $2, $3, $4, $4, $5, $6)`,
    [org.tenant_id, org.subscription_id, eventType, org.org_status, `Automated T-${daysLeft} warning`, JSON.stringify({ days_left: daysLeft })]
  );

  if (org.admin_user_id) {
    await dispatchNotification({
      userId: org.admin_user_id,
      tenantId: org.tenant_id,
      type: 'subscription',
      title,
      body,
      link: '/billing',
      metadata: {
        tenant_id: org.tenant_id,
        plan_name: org.plan_name,
        days_left: daysLeft
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Super Admin Override Actions
// ---------------------------------------------------------------------------

export async function recordPayment({ tenantId, amount, months = 1, paymentMethod = 'admin_manual', notes }) {
  return await withTransaction(async (dbClient) => {
    // 1. Extend current_period_end
    const subRes = await dbClient.query(
      `UPDATE tenant_subscriptions
       SET current_period_end = GREATEST(now(), COALESCE(current_period_end, now())) + INTERVAL '${months} months',
           status = 'active',
           updated_at = now()
       WHERE tenant_id = $1
       RETURNING *`,
      [tenantId]
    );

    // 2. Reactivate organization
    await dbClient.query(
      `UPDATE organizations
       SET status = 'active', grace_period_ends_at = null, updated_at = now()
       WHERE id = $1`,
      [tenantId]
    );

    // 3. Log audit event
    await dbClient.query(
      `INSERT INTO subscription_events (tenant_id, subscription_id, event_type, from_status, to_status, reason, metadata)
       VALUES ($1, $2, 'payment_recorded', 'past_due', 'active', $3, $4)`,
      [
        tenantId,
        subRes.rows[0]?.id || null,
        notes || `Payment recorded (${amount || 'settled'}, ${months} mo)`,
        JSON.stringify({ amount, months, paymentMethod, new_period_end: subRes.rows[0]?.current_period_end })
      ]
    );

    // 4. Notify agency admin
    const admin = await one(`SELECT id FROM users WHERE tenant_id = $1 AND role IN ('admin', 'manager') LIMIT 1`, [tenantId]);
    if (admin) {
      await dispatchNotification({
        userId: admin.id,
        tenantId,
        type: 'subscription',
        title: '🎉 Payment Received — Workspace Active',
        body: `Payment has been confirmed. Your subscription is fully active through ${new Date(subRes.rows[0]?.current_period_end).toLocaleDateString()}.`,
        link: '/billing',
        metadata: {
          tenant_id: tenantId,
          amount,
          months,
          payment_method: paymentMethod
        }
      });
    }

    return subRes.rows[0];
  });
}

export async function extendGracePeriod({ tenantId, days = 7, reason }) {
  const newGraceEnd = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  await query(
    `UPDATE organizations SET status = 'past_due', grace_period_ends_at = $1 WHERE id = $2`,
    [newGraceEnd, tenantId]
  );
  await query(
    `INSERT INTO subscription_events (tenant_id, event_type, from_status, to_status, reason, metadata)
     VALUES ($1, 'grace_extended', 'past_due', 'past_due', $2, $3)`,
    [tenantId, reason || `Grace period extended by ${days} days`, JSON.stringify({ days, new_grace_end: newGraceEnd })]
  );
  return { ok: true, new_grace_end: newGraceEnd };
}

export async function forceSuspend({ tenantId, reason }) {
  await query(`UPDATE organizations SET status = 'suspended' WHERE id = $1`, [tenantId]);
  await query(
    `INSERT INTO subscription_events (tenant_id, event_type, from_status, to_status, reason)
     VALUES ($1, 'suspended', 'active', 'suspended', $2)`,
    [tenantId, reason || 'Super Admin manual suspension']
  );
  return { ok: true };
}

export async function forceReactivate({ tenantId, reason }) {
  await query(`UPDATE organizations SET status = 'active', grace_period_ends_at = null WHERE id = $1`, [tenantId]);
  await query(
    `INSERT INTO subscription_events (tenant_id, event_type, from_status, to_status, reason)
     VALUES ($1, 'reactivated', 'suspended', 'active', $2)`,
    [tenantId, reason || 'Super Admin manual reactivation']
  );
  return { ok: true };
}
