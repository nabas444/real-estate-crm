import { one } from '../db.js';

/**
 * Retrieve quota limits and current consumption for a given tenant organization.
 */
export async function getTenantQuotas(tenantId) {
  if (!tenantId) return null;

  const data = await one(`
    SELECT 
      o.id AS tenant_id,
      o.name AS tenant_name,
      o.account_type,
      o.max_users AS org_max_users,
      o.max_properties AS org_max_properties,
      p.id AS plan_id,
      p.name AS plan_name,
      p.max_users AS plan_max_users,
      p.max_properties AS plan_max_properties,
      (SELECT COUNT(*)::int FROM users WHERE tenant_id = o.id AND active = true) AS current_users,
      (SELECT COUNT(*)::int FROM properties WHERE tenant_id = o.id) AS current_properties
    FROM organizations o
    LEFT JOIN tenant_subscriptions ts ON ts.tenant_id = o.id AND ts.status IN ('active', 'trial', 'past_due')
    LEFT JOIN plans p ON p.id = ts.plan_id
    WHERE o.id = $1
  `, [tenantId]);

  if (!data) return null;

  const maxUsers = data.org_max_users || data.plan_max_users || 5;
  const maxProperties = data.org_max_properties || data.plan_max_properties || 50;

  return {
    tenantId: data.tenant_id,
    tenantName: data.tenant_name,
    accountType: data.account_type,
    planName: data.plan_name || 'Standard',
    users: {
      current: data.current_users,
      limit: maxUsers,
      remaining: Math.max(0, maxUsers - data.current_users),
      isLimitReached: data.current_users >= maxUsers
    },
    properties: {
      current: data.current_properties,
      limit: maxProperties,
      remaining: Math.max(0, maxProperties - data.current_properties),
      isLimitReached: data.current_properties >= maxProperties
    }
  };
}

/**
 * Middleware: Enforce user seat quota for the target tenant
 */
export async function requireUserQuota(req, res, next) {
  const tenantId = req.tenantId || req.body?.tenant_id;

  // Super admin creating global platform accounts without tenant binding
  if (!tenantId && req.isSuperAdmin) {
    return next();
  }

  if (!tenantId) {
    return res.status(400).json({ error: 'Tenant organization required' });
  }

  try {
    const quota = await getTenantQuotas(tenantId);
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
  const tenantId = req.tenantId || req.body?.tenant_id;

  if (!tenantId) {
    return res.status(400).json({ error: 'Tenant organization is required' });
  }

  try {
    const quota = await getTenantQuotas(tenantId);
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
  getTenantQuotas,
  requireUserQuota,
  requirePropertyQuota
};
