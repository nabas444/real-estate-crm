import { one } from '../db.js';

/**
 * Subscription Status Enforcement Middleware
 * Protects tenant-scoped endpoints based on organization subscription lifecycle status.
 *
 * Status Rules (Part 3):
 * - 'active' | 'trial' | 'past_due' | 'grace_period': Full access
 * - 'expired' | 'suspended' | 'cancelled': Completely blocked (HTTP 403)
 */
export async function requireActiveSubscription(req, res, next) {
  // Super admins bypass all tenant billing restrictions
  if (req.isSuperAdmin || req.user?.role === 'super_admin') {
    return next();
  }

  // Non-tenant users (if any) bypass
  const tenantId = req.tenantId || req.user?.tenant_id;
  if (!tenantId) {
    return next();
  }

  try {
    // Single source of truth from DB to prevent stale session status
    const sub = await one(`
      SELECT ts.status as sub_status, o.status as org_status
      FROM organizations o
      LEFT JOIN tenant_subscriptions ts ON ts.tenant_id = o.id
      WHERE o.id = $1
    `, [tenantId]);

    const status = sub?.sub_status || sub?.org_status || req.user?.organization_status || 'active';

    // 1. Expired, Suspended, or Cancelled: block all access
    if (status === 'expired' || status === 'suspended' || status === 'cancelled') {
      return res.status(403).json({
        error: `Your workspace subscription is ${status}. Access is restricted until renewed.`,
        code: status === 'expired' ? 'SUBSCRIPTION_EXPIRED' : 'SUBSCRIPTION_SUSPENDED'
      });
    }

    // 2. 'active', 'past_due', 'grace_period', 'trial': has access per spec
    next();
  } catch (err) {
    next(err);
  }
}
