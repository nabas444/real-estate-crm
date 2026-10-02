import { one } from '../db.js';

/**
 * Retrieve comprehensive plan details, features, and quotas for a given tenant organization.
 * Single source of truth from database (not cached in JWT).
 */
export async function getTenantPlanAndQuotas(tenantId) {
  if (!tenantId) return null;

  const data = await one(`
    SELECT 
      o.id AS tenant_id,
      o.name AS tenant_name,
      o.account_type,
      o.status AS org_status,
      o.max_users AS org_max_users,
      o.max_properties AS org_max_properties,
      ts.id AS subscription_id,
      ts.status AS sub_status,
      ts.current_period_end,
      ts.grace_ends_at,
      p.id AS plan_id,
      p.code AS plan_code,
      p.name AS plan_name,
      p.max_users AS plan_max_users,
      p.max_properties AS plan_max_properties,
      p.features AS plan_features,
      (SELECT COUNT(*)::int FROM users WHERE tenant_id = o.id AND active = true) AS current_users,
      (SELECT COUNT(*)::int FROM properties WHERE tenant_id = o.id) AS current_properties
    FROM organizations o
    LEFT JOIN tenant_subscriptions ts ON ts.tenant_id = o.id AND ts.status IN ('active', 'trial', 'past_due', 'grace_period')
    LEFT JOIN plans p ON p.id = ts.plan_id
    WHERE o.id = $1
  `, [tenantId]);

  if (!data) return null;

  let rawFeatures = data.plan_features || [];
  if (typeof rawFeatures === 'string') {
    try { rawFeatures = JSON.parse(rawFeatures); } catch (_) { rawFeatures = []; }
  }

  // Explicit unlimited handling:
  // Enterprise plan contains 'unlimited' feature flag.
  // It MUST NOT leak to other plans — only if rawFeatures explicitly includes 'unlimited'.
  const isUnlimited = Array.isArray(rawFeatures) && rawFeatures.includes('unlimited');

  const maxUsers = data.plan_max_users ?? data.org_max_users ?? 5;
  const maxProperties = data.plan_max_properties ?? data.org_max_properties ?? 100;

  const planCode = data.plan_code || (data.account_type === 'individual' ? 'solo' : 'starter');

  return {
    tenantId: data.tenant_id,
    tenantName: data.tenant_name,
    accountType: data.account_type,
    status: data.sub_status || data.org_status || 'active',
    subscriptionId: data.subscription_id,
    currentPeriodEnd: data.current_period_end,
    graceEndsAt: data.grace_ends_at,
    planId: data.plan_id,
    planCode,
    planName: data.plan_name || 'Standard',
    features: Array.isArray(rawFeatures) ? rawFeatures : [],
    isUnlimited,
    users: {
      current: data.current_users,
      limit: isUnlimited ? Infinity : maxUsers,
      remaining: isUnlimited ? Infinity : Math.max(0, maxUsers - data.current_users),
      isLimitReached: isUnlimited ? false : data.current_users >= maxUsers
    },
    properties: {
      current: data.current_properties,
      limit: isUnlimited ? Infinity : maxProperties,
      remaining: isUnlimited ? Infinity : Math.max(0, maxProperties - data.current_properties),
      isLimitReached: isUnlimited ? false : data.current_properties >= maxProperties
    }
  };
}

/**
 * Backward compatibility alias for existing callers
 */
export async function getTenantQuotas(tenantId) {
  return getTenantPlanAndQuotas(tenantId);
}

/**
 * Middleware: Attaches req.tenantPlan and req.tenantQuota to req
 */
export async function resolveTenantPlan(req, res, next) {
  const tenantId = req.tenantId || req.user?.tenant_id;
  if (!tenantId) {
    return next();
  }

  try {
    const plan = await getTenantPlanAndQuotas(tenantId);
    req.tenantPlan = plan;
    req.tenantQuota = plan;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Middleware: Enforce feature gating on endpoints.
 * Verifies that the tenant's current plan includes at least one of the required features.
 * Super Admins bypass.
 * Enterprise 'unlimited' bypasses explicitly.
 * Lower plans without the feature are rejected with HTTP 403.
 */
export function requireFeature(...requiredFeatures) {
  return async (req, res, next) => {
    // Super admin bypasses all plan feature restrictions
    if (req.isSuperAdmin || req.user?.role === 'super_admin') {
      return next();
    }

    const tenantId = req.tenantId || req.user?.tenant_id || req.body?.tenant_id;
    if (!tenantId) {
      return res.status(400).json({ error: 'Tenant organization required' });
    }

    try {
      const plan = req.tenantPlan || await getTenantPlanAndQuotas(tenantId);
      if (!plan) {
        return res.status(404).json({ error: 'Tenant organization not found' });
      }

      // Check if plan has expired
      if (plan.status === 'expired' || plan.status === 'suspended' || plan.status === 'cancelled') {
        return res.status(403).json({
          error: 'Your subscription has expired. Please renew your plan to access this feature.',
          code: 'SUBSCRIPTION_EXPIRED'
        });
      }

      // Explicit Enterprise unlimited flag handling
      if (plan.isUnlimited) {
        return next();
      }

      // Check if any of the required features are granted by the plan
      const hasFeature = requiredFeatures.some(f => plan.features.includes(f));
      if (!hasFeature) {
        return res.status(403).json({
          error: `This feature (${requiredFeatures.join(', ')}) is not included in your current subscription plan (${plan.planName}). Please upgrade your plan.`,
          code: 'PLAN_FEATURE_RESTRICTED',
          required_features: requiredFeatures,
          current_plan: plan.planCode
        });
      }

      req.tenantPlan = plan;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Middleware: Enforce user seat quota for the target tenant
 */
export async function requireUserQuota(req, res, next) {
  const tenantId = req.tenantId || req.body?.tenant_id || req.user?.tenant_id;

  // Super admin creating global platform accounts without tenant binding
  if (!tenantId && req.isSuperAdmin) {
    return next();
  }

  if (!tenantId) {
    return res.status(400).json({ error: 'Tenant organization required' });
  }

  try {
    const quota = req.tenantPlan || await getTenantPlanAndQuotas(tenantId);
    if (!quota) {
      return res.status(404).json({ error: 'Tenant organization not found' });
    }

    if (quota.users.isLimitReached) {
      return res.status(403).json({
        error: `User seat limit reached (${quota.users.limit} seats). Please upgrade your subscription plan.`,
        code: 'PLAN_LIMIT_EXCEEDED',
        resource: 'users',
        current: quota.users.current,
        limit: quota.users.limit
      });
    }

    req.tenantQuota = quota;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Middleware: Enforce property listing quota for the target tenant
 */
export async function requirePropertyQuota(req, res, next) {
  const tenantId = req.tenantId || req.body?.tenant_id || req.user?.tenant_id;

  if (!tenantId && req.isSuperAdmin) {
    return next();
  }

  if (!tenantId) {
    return res.status(400).json({ error: 'Tenant organization is required' });
  }

  try {
    const quota = req.tenantPlan || await getTenantPlanAndQuotas(tenantId);
    if (!quota) {
      return res.status(404).json({ error: 'Tenant organization not found' });
    }

    if (quota.properties.isLimitReached) {
      return res.status(403).json({
        error: `Property listing limit reached (${quota.properties.limit} properties). Please upgrade your agency plan.`,
        code: 'PLAN_LIMIT_EXCEEDED',
        resource: 'properties',
        current: quota.properties.current,
        limit: quota.properties.limit
      });
    }

    req.tenantQuota = quota;
    next();
  } catch (err) {
    next(err);
  }
}

export default {
  getTenantPlanAndQuotas,
  getTenantQuotas,
  resolveTenantPlan,
  requireFeature,
  requireUserQuota,
  requirePropertyQuota
};
