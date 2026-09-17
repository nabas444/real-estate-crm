/**
 * Subscription Status Enforcement Middleware
 * Protects tenant-scoped endpoints based on organization subscription lifecycle status.
 *
 * Status Rules:
 * - 'active' | 'trial': Full access (reads and writes)
 * - 'past_due' | 'grace_period': Read-only access (GET/HEAD allowed, writes blocked with HTTP 402)
 * - 'suspended' | 'cancelled': Completely blocked (HTTP 403)
 */
export function requireActiveSubscription(req, res, next) {
  // Super admins bypass all tenant billing restrictions
  if (req.isSuperAdmin || req.user?.role === 'super_admin') {
    return next();
  }

  // Non-tenant users (if any) bypass
  if (!req.tenantId && !req.user?.tenant_id) {
    return next();
  }

  const orgStatus = req.user?.organization_status || 'active';

  // 1. Suspended or cancelled: block all access
  if (orgStatus === 'suspended' || orgStatus === 'cancelled') {
    return res.status(403).json({
      error: 'Your organization workspace is suspended. Please contact platform administration to restore access.'
    });
  }

  // 2. Past due / grace period: read-only access
  if (orgStatus === 'past_due' || orgStatus === 'grace_period') {
    const isReadMethod = ['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase());
    if (!isReadMethod) {
      return res.status(402).json({
        error: 'Your subscription is past due. Your workspace is currently restricted to read-only mode during the grace period. Please settle your outstanding balance to restore write access.',
        code: 'SUBSCRIPTION_PAST_DUE_READ_ONLY'
      });
    }
  }

  next();
}
