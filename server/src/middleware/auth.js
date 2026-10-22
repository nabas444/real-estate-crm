import jwt from 'jsonwebtoken';
import config from '../config.js';
import { one } from '../db.js';
import sseTicketService from '../services/sseTicketService.js';

export const ROLE_DEFAULT_PERMISSIONS = {
  super_admin: ['*'],
  admin: [
    'properties:read', 'properties:write', 'properties:delete',
    'projects:read', 'projects:write', 'projects:delete', 'projects:manage_units', 'projects:manage_progress',
    'leads:read', 'leads:write', 'leads:delete',
    'clients:read', 'clients:write', 'clients:delete',
    'deals:read', 'deals:write', 'deals:delete',
    'transactions:read', 'transactions:write', 'transactions:delete',
    'tasks:read', 'tasks:write', 'tasks:delete',
    'appointments:read', 'appointments:write', 'appointments:delete',
    'maintenance:read', 'maintenance:write', 'maintenance:delete',
    'reports:read',
    'team:read', 'team:write', 'team:delete',
    'roles:read', 'roles:write',
    'settings:read', 'settings:write',
    'billing:read', 'billing:write',
    'files:read', 'files:write', 'files:delete'
  ],
  manager: [
    'properties:read', 'properties:write',
    'projects:read', 'projects:write', 'projects:manage_units', 'projects:manage_progress',
    'leads:read', 'leads:write',
    'clients:read', 'clients:write',
    'deals:read', 'deals:write',
    'transactions:read',
    'tasks:read', 'tasks:write', 'tasks:delete',
    'appointments:read', 'appointments:write',
    'maintenance:read', 'maintenance:write',
    'reports:read',
    'team:read',
    'files:read', 'files:write'
  ],
  agent: [
    'properties:read', 'properties:write',
    'projects:read', 'projects:manage_units',
    'leads:read', 'leads:write',
    'clients:read', 'clients:write',
    'deals:read', 'deals:write',
    'tasks:read', 'tasks:write',
    'appointments:read', 'appointments:write',
    'maintenance:read',
    'files:read', 'files:write'
  ],
  accountant: [
    'transactions:read', 'transactions:write', 'transactions:delete',
    'deals:read',
    'reports:read',
    'billing:read',
    'files:read', 'files:write'
  ],
  property_manager: [
    'properties:read', 'properties:write',
    'maintenance:read', 'maintenance:write', 'maintenance:delete',
    'tasks:read', 'tasks:write',
    'clients:read',
    'files:read', 'files:write'
  ],
  marketing: [
    'properties:read',
    'leads:read', 'leads:write',
    'reports:read',
    'files:read', 'files:write'
  ],
  receptionist: [
    'leads:read', 'leads:write',
    'appointments:read', 'appointments:write',
    'tasks:read', 'tasks:write',
    'files:read', 'files:write'
  ],
  custom: []
};

export const authenticateToken = authRequired;

/** Optional auth: attaches req.user and req.tenantId if valid staff token present, but doesn't block */
export async function optionalAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : (req.cookies?.auth_token || null);
    if (token) {
      const payload = jwt.verify(token, config.jwtSecret);
      if (payload.typ === 'staff' && payload.tv !== undefined) {
        const user = await one(`SELECT id, role, tenant_id, token_version, active FROM users WHERE id = $1 AND active = true`, [payload.sub]);
        if (user && user.token_version === payload.tv) {
          req.user = user;
          req.tenantId = user.tenant_id;
        }
      }
    }
  } catch (_) {}
  next();
}

/** Specific auth for SSE streams: validates short-lived single-use ticket or Bearer auth */
export async function sseAuthRequired(req, res, next) {
  if (req.user) return next();
  try {
    // 1. Single-use ticket authentication (preferred for EventSource)
    const ticket = req.query?.ticket;
    if (ticket) {
      const consumed = sseTicketService.consumeStreamTicket(ticket);
      if (consumed) {
        req.user = consumed.user;
        req.tenantId = consumed.tenantId;
        return next();
      }
      return res.status(401).json({ error: 'Invalid, expired, or already-consumed stream ticket' });
    }

    // 2. Bearer Authorization header
    const header = req.headers.authorization || '';
    let token = header.startsWith('Bearer ') ? header.slice(7) : null;

    // 3. Fallback token in query string (forbidden in production to prevent JWT leakage in URLs)
    if (!token && req.query?.token) {
      if (process.env.NODE_ENV === 'production') {
        return res.status(401).json({
          error: 'Direct JWT query parameters are forbidden in production. Please obtain a single-use stream ticket via POST /api/notifications/stream-ticket.'
        });
      }
      token = req.query.token;
    }

    if (!token) return res.status(401).json({ error: 'Authentication required: provide a stream ticket or Bearer token' });

    const payload = jwt.verify(token, config.jwtSecret);
    if (payload.typ !== 'staff') {
      return res.status(401).json({ error: 'Invalid token type: staff token required for notifications stream' });
    }
    if (payload.tv === undefined || payload.tv === null) {
      return res.status(401).json({ error: 'Invalid token: token version required' });
    }

    const user = await one(`SELECT id, role, active, token_version, tenant_id FROM users WHERE id = $1`, [payload.sub]);
    if (!user || !user.active) {
      return res.status(401).json({ error: 'Invalid or deactivated user account' });
    }
    if (payload.tv !== user.token_version) {
      return res.status(401).json({ error: 'Session has been invalidated. Please sign in again.' });
    }

    req.user = user;
    req.tenantId = user.tenant_id;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/** Verify Bearer token or httpOnly cookie, attach req.user, req.tenantId, req.isSuperAdmin and permissions */
export async function authRequired(req, res, next) {
  if (req.user) return next();
  try {
    const header = req.headers.authorization || '';
    let token = header.startsWith('Bearer ') ? header.slice(7) : null;
    let isCookieAuth = false;

    // Fallback to httpOnly session cookie if Bearer header is omitted (P0-14)
    if (!token && req.cookies?.auth_token) {
      token = req.cookies.auth_token;
      isCookieAuth = true;
    }

    if (!token) return res.status(401).json({ error: 'Authentication required' });

    // When relying on cookies on state-modifying requests, verify CSRF token
    if (isCookieAuth && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const clientCsrf = req.headers['x-csrf-token'];
      const cookieCsrf = req.cookies?.csrf_token;
      if (!clientCsrf || !cookieCsrf || clientCsrf !== cookieCsrf) {
        return res.status(403).json({ error: 'CSRF token mismatch or missing. Request blocked.' });
      }
    }

    const payload = jwt.verify(token, config.jwtSecret);

    // B2: Enforce token type — only 'staff' tokens are accepted on normal API routes
    if (payload.typ !== 'staff') {
      return res.status(401).json({ error: 'Invalid token type: staff token required' });
    }

    // B2: Require token_version (tv) claim
    if (payload.tv === undefined || payload.tv === null) {
      return res.status(401).json({ error: 'Invalid token: token version required' });
    }

    const user = await one(`
      SELECT 
        u.id, u.name, u.email, u.role, u.title, u.phone, u.avatar_url, u.active,
        u.token_version, u.locked_until, u.last_login_at,
        u.tenant_id, u.team_id, u.custom_role_id, u.permissions as direct_permissions,
        o.name as organization_name, o.slug as organization_slug, o.status as organization_status,
        o.billing_model, o.logo_url as organization_logo, o.account_type as organization_account_type,
        r.name as custom_role_name, r.permissions as custom_role_permissions
      FROM users u
      LEFT JOIN organizations o ON o.id = u.tenant_id
      LEFT JOIN roles r ON r.id = u.custom_role_id
      WHERE u.id = $1
    `, [payload.sub]);

    if (!user || !user.active) {
      return res.status(401).json({ error: 'Invalid or deactivated user account' });
    }

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      return res.status(403).json({ error: 'Account is temporarily locked. Please try again later or reset your password.' });
    }

    // Session revocation check via token_version
    if (payload.tv !== user.token_version) {
      return res.status(401).json({ error: 'Session has been invalidated. Please sign in again.' });
    }

    const isSuperAdmin = user.role === 'super_admin';

    // Prevent non-super_admins from accessing if their organization is suspended, cancelled, or expired
    if (!isSuperAdmin && user.tenant_id && ['suspended', 'cancelled', 'expired'].includes(user.organization_status)) {
      return res.status(403).json({
        error: `Your organization account is ${user.organization_status}. Please contact platform support.`,
        code: user.organization_status === 'expired' ? 'SUBSCRIPTION_EXPIRED' : (user.organization_status === 'cancelled' ? 'SUBSCRIPTION_CANCELLED' : 'SUBSCRIPTION_SUSPENDED')
      });
    }

    // Build effective permissions array
    const defaultPerms = ROLE_DEFAULT_PERMISSIONS[user.role] || [];
    const directPerms = Array.isArray(user.direct_permissions) ? user.direct_permissions : [];
    const customRolePerms = Array.isArray(user.custom_role_permissions) ? user.custom_role_permissions : [];
    
    const permissionSet = new Set([...defaultPerms, ...directPerms, ...customRolePerms]);
    user.permissions = Array.from(permissionSet);
    user.is_super_admin = isSuperAdmin;
    user.is_admin = isSuperAdmin || user.role === 'admin';
    user.organization_account_type = user.organization_account_type || 'agency';

    req.user = user;
    req.isSuperAdmin = isSuperAdmin;
    req.accountType = user.organization_account_type;

    // Resolve tenantId: Super admin can optionally simulate / scope to a tenant via header or query
    if (isSuperAdmin) {
      const targetTenant = req.headers['x-tenant-id'] || req.query.tenant_id;
      req.tenantId = targetTenant ? parseInt(targetTenant, 10) : null;
    } else {
      req.tenantId = user.tenant_id;
    }

    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

/** Require Super Admin platform owner access */
export function requireSuperAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  if (req.user.role !== 'super_admin') {
    return res.status(403).json({ error: 'Access restricted to Platform Super Admin' });
  }
  next();
}

/** Require user to belong to an organization (or Super Admin scoping) */
export function requireTenant(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  if (!req.tenantId && !req.isSuperAdmin) {
    return res.status(403).json({ error: 'Tenant organization required for this resource' });
  }
  next();
}

/** Require tenant to be an Agency/Team account (rejects solo individual accounts) */
export function requireAgencyAccount(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  if (req.user.organization_account_type === 'individual') {
    return res.status(403).json({
      error: 'Individual accounts cannot add team members. Upgrade to a Team/Agency plan to invite staff.'
    });
  }
  next();
}

/** Restrict route to specific roles (Super Admin always bypasses) */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (req.user.role === 'super_admin' || roles.includes(req.user.role)) {
      return next();
    }
    return res.status(403).json({ error: 'You do not have permission to perform this action' });
  };
}

/** Check if user has specific granular permission (Super Admin and Tenant Admin always true) */
export function hasPermission(user, permission) {
  if (!user) return false;
  if (user.role === 'super_admin' || user.isSuperAdmin || user.is_super_admin) return true;
  if (user.role === 'admin' || user.is_admin) return true;
  if (!user.permissions) return false;
  return user.permissions.includes(permission) || user.permissions.includes('*');
}

/** Restrict route to specific granular permissions (Super Admin and Tenant Admin always bypass) */
export function requirePermission(...requiredPermissions) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (req.user.role === 'super_admin' || req.user.role === 'admin') {
      return next();
    }
    const hasPerm = requiredPermissions.some(p => hasPermission(req.user, p));
    if (!hasPerm) {
      return res.status(403).json({
        error: `Missing required permission: ${requiredPermissions.join(' or ')}`
      });
    }
    next();
  };
}

export function signToken(user) {
  return jwt.sign(
    { 
      sub: user.id, 
      role: user.role, 
      tenant_id: user.tenant_id,
      is_super_admin: user.role === 'super_admin',
      tv: user.token_version !== undefined ? user.token_version : 1,
      typ: 'staff'
    }, 
    config.jwtSecret, 
    { expiresIn: config.jwtExpiresIn }
  );
}
