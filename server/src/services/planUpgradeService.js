import { query, one, many } from '../db.js';
import { logger } from '../util/logger.js';
import { sendToUser } from './sseService.js';
import { notifyAgencyAdminUpgradeDecision } from './notificationService.js';

/**
 * Shared reconciliation service for tenant plan changes.
 * Automatically reconciles any pending plan_upgrade_requests for a tenant when
 * their plan is modified through ANY path:
 * - Superadmin direct organization edit (PUT /platform/organizations/:id)
 * - Superadmin subscription edit (PUT /platform/subscriptions/:id)
 * - Superadmin review decision (POST /platform/upgrade-requests/:id/review)
 * - Telebirr payment webhook activation (POST /payments/webhook)
 * - Self-serve individual upgrade (POST /tenant/upgrade-to-agency)
 */
export async function reconcilePendingUpgradeRequests({
  tenantId,
  newPlanId,
  reviewerId = null,
  reason = null
}) {
  if (!tenantId || !newPlanId) return null;

  // 1. Fetch newly assigned plan details
  const newPlan = await one('SELECT * FROM plans WHERE id = $1', [newPlanId]);
  if (!newPlan) {
    logger.warn(`[PlanReconciliation] Target plan #${newPlanId} not found for tenant #${tenantId}`);
    return null;
  }

  // 2. Query for pending upgrade request
  const pendingReq = await one(
    `SELECT ur.*, 
            rp.name AS requested_plan_name, rp.code AS requested_plan_code,
            cp.name AS current_plan_name, cp.code AS current_plan_code
     FROM plan_upgrade_requests ur
     JOIN plans rp ON rp.id = ur.requested_plan_id
     LEFT JOIN plans cp ON cp.id = ur.current_plan_id
     WHERE ur.tenant_id = $1 AND ur.status = 'pending'`,
    [tenantId]
  );

  if (!pendingReq) {
    return null;
  }

  // 3. Determine reconciliation status:
  // If the new plan matches the requested plan, it is 'approved'.
  // If changed to a different plan, it is 'superseded'.
  const isMatch = Number(newPlanId) === Number(pendingReq.requested_plan_id);
  const newStatus = isMatch ? 'approved' : 'superseded';

  const defaultNote = isMatch
    ? (reason || 'Plan upgrade approved via platform subscription update')
    : `${reason ? reason + ' — ' : ''}Plan changed to "${newPlan.name}" instead of requested "${pendingReq.requested_plan_name}". Request superseded.`;

  // 4. Update request row in database
  const updatedReq = await one(
    `UPDATE plan_upgrade_requests
     SET status = $1,
         reviewed_by = COALESCE($2, reviewed_by),
         reviewed_at = now(),
         admin_notes = CASE 
           WHEN admin_notes IS NOT NULL AND admin_notes != '' 
           THEN admin_notes || E'\n' || $3 
           ELSE $3 
         END,
         updated_at = now()
     WHERE id = $4
     RETURNING *`,
    [newStatus, reviewerId, defaultNote, pendingReq.id]
  );

  logger.info(
    `[PlanReconciliation] Reconciled upgrade request #${pendingReq.id} for Tenant #${tenantId}: status = "${newStatus}"`
  );

  // 5. Notify agency admin in-app and by email
  const agency = await one('SELECT id, name FROM organizations WHERE id = $1', [tenantId]);
  const adminUser = await one(
    `SELECT id, name, email FROM users 
     WHERE tenant_id = $1 AND role IN ('admin', 'manager') AND active = true 
     ORDER BY (role = 'admin') DESC, id ASC LIMIT 1`,
    [tenantId]
  );

  if (agency && adminUser) {
    await notifyAgencyAdminUpgradeDecision({
      request: updatedReq,
      agency,
      user: adminUser,
      requestedPlan: newPlan,
      decision: newStatus,
      adminNotes: defaultNote
    }).catch((err) => {
      logger.error(`[PlanReconciliation] Failed to notify agency admin of plan reconciliation: ${err.message}`);
    });

    // 6. Push real-time SSE signal so agency workspace refreshes plan and limits immediately
    try {
      sendToUser(adminUser.id, 'subscription_updated', {
        planId: newPlan.id,
        planCode: newPlan.code,
        planName: newPlan.name,
        maxUsers: newPlan.max_users,
        maxProperties: newPlan.max_properties,
        requestStatus: newStatus
      });
    } catch (_) {}
  }

  return {
    reconciled: true,
    request: updatedReq,
    status: newStatus
  };
}

/**
 * Apply plan change to a tenant workspace with complete quota and request synchronization.
 * Updates tenant_subscriptions, syncs organizations limits, and reconciles pending requests.
 */
export async function applyPlanChangeToTenant({
  tenantId,
  planId,
  reviewerId = null,
  customPrice = undefined,
  billingCycle = undefined,
  reason = null,
  maxUsers = undefined,
  maxProperties = undefined
}) {
  const plan = await one('SELECT * FROM plans WHERE id = $1', [planId]);
  if (!plan) throw new Error(`Plan #${planId} does not exist`);

  // 1. Update or upsert subscription
  let sub = await one('SELECT id FROM tenant_subscriptions WHERE tenant_id = $1', [tenantId]);
  if (sub) {
    sub = await one(
      `UPDATE tenant_subscriptions
       SET plan_id = $1,
           custom_price = COALESCE($2, custom_price),
           billing_cycle = COALESCE($3, billing_cycle),
           updated_at = now()
       WHERE tenant_id = $4
       RETURNING *`,
      [plan.id, customPrice, billingCycle, tenantId]
    );
  } else {
    sub = await one(
      `INSERT INTO tenant_subscriptions (
         tenant_id, plan_id, status, billing_cycle, custom_price,
         current_period_start, current_period_end
       ) VALUES ($1, $2, 'active', COALESCE($3, 'monthly'), $4, now(), now() + interval '30 days')
       RETURNING *`,
      [tenantId, plan.id, billingCycle, customPrice || null]
    );
  }

  // 2. Sync organizations quotas to new plan defaults (unless explicitly customized)
  const targetUsers = maxUsers !== undefined ? maxUsers : plan.max_users;
  const targetProperties = maxProperties !== undefined ? maxProperties : plan.max_properties;

  const org = await one(
    `UPDATE organizations
     SET max_users = $1,
         max_properties = $2,
         account_type = CASE WHEN $3 = 'individual' THEN 'individual' ELSE 'agency' END,
         updated_at = now()
     WHERE id = $4
     RETURNING *`,
    [targetUsers, targetProperties, plan.audience || 'agency', tenantId]
  );

  // 3. Reconcile any pending upgrade requests
  const reconciliation = await reconcilePendingUpgradeRequests({
    tenantId,
    newPlanId: plan.id,
    reviewerId,
    reason
  });

  return {
    subscription: sub,
    organization: org,
    plan,
    reconciliation
  };
}

export default {
  reconcilePendingUpgradeRequests,
  applyPlanChangeToTenant
};
