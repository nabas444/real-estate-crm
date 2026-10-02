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
      const code = status === 'expired' ? 'SUBSCRIPTION_EXPIRED' : (status === 'cancelled' ? 'SUBSCRIPTION_CANCELLED' : 'SUBSCRIPTION_SUSPENDED');
      return res.status(403).json({
        error: `Your workspace subscription is ${status}. Access is restricted until renewed.`,
        code
      });
    }

    // 2. Past due / grace period: read-only access (GET/HEAD/OPTIONS allowed, writes blocked with HTTP 402)
    if (status === 'past_due' || status === 'grace_period') {
      const isReadMethod = ['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase());
      if (!isReadMethod) {
        return res.status(402).json({
          error: 'Your workspace subscription is past due. Writes are restricted until payment is made.',
          code: 'SUBSCRIPTION_PAST_DUE_READ_ONLY'
        });
      }
    }

    // 3. 'active', 'trial': full access
    next();
  } catch (err) {
    next(err);
  }
}
