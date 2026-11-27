import jwt from 'jsonwebtoken';
import config from '../config.js';
import { one } from '../db.js';
import sseTicketService from '../services/sseTicketService.js';

export const ROLE_DEFAULT_PERMISSIONS = {
  admin: ['*'],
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
    'files:read', 'files:write',
    'vehicles:read', 'vehicles:write',
    'vehicle_expenses:read', 'vehicle_expenses:write',
    'vehicle_catalog:write', 'vehicle_reports:read'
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
    'files:read', 'files:write',
    'vehicles:read', 'vehicles:write'
  ],
  accountant: [
    'transactions:read', 'transactions:write', 'transactions:delete',
    'deals:read',
    'reports:read',
    'files:read', 'files:write',
    'vehicles:read', 'vehicle_expenses:read', 'vehicle_expenses:write', 'vehicle_reports:read'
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
    'files:read', 'files:write',
    'vehicles:read', 'vehicles:write'
  ],
  receptionist: [
    'leads:read', 'leads:write',
    'appointments:read', 'appointments:write',
    'tasks:read', 'tasks:write',
    'files:read', 'files:write',
    'vehicles:read'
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
          req.tenantId = config.agencyId || 1;
        }
      }
    }
  } catch (_) {}
  next();
}

/** Specific auth for SSE streams: validates short-lived single-use ticket or Bearer auth */
export async function sseAuthRequired(req, res, next) {
  if (req.user) {
    req.tenantId = config.agencyId || 1;
    return next();
  }
  try {
    // 1. Single-use ticket authentication (preferred for EventSource)
    const ticket = req.query?.ticket;
    if (ticket) {
      const consumed = sseTicketService.consumeStreamTicket(ticket);
      if (consumed) {
        req.user = consumed.user;
        req.tenantId = config.agencyId || 1;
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
    req.tenantId = config.agencyId || 1;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/** Verify Bearer token or httpOnly cookie, attach req.user, req.tenantId and permissions */
export async function authRequired(req, res, next) {
  if (req.user) {
    req.tenantId = config.agencyId || 1;
    return next();
  }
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

    if (payload.typ !== 'staff') {
      return res.status(401).json({ error: 'Invalid token type: staff token required' });
    }

    if (payload.tv === undefined || payload.tv === null) {
      return res.status(401).json({ error: 'Invalid token: token version required' });
    }

    const user = await one(`
      SELECT 
        u.id, u.name, u.email, u.role, u.title, u.phone, u.avatar_url, u.active,
        u.token_version, u.locked_until, u.last_login_at,
        u.tenant_id, u.team_id, u.custom_role_id, u.permissions as direct_permissions,
        o.name as organization_name, o.slug as organization_slug, o.status as organization_status,
        o.logo_url as organization_logo,
        r.name as custom_role_name, r.permissions as custom_role_permissions
      FROM users u
      LEFT JOIN organizations o ON o.id = $2
      LEFT JOIN roles r ON r.id = u.custom_role_id
      WHERE u.id = $1
    `, [payload.sub, config.agencyId || 1]);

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

    // If an existing user was marked as super_admin, normalize to admin
    if (user.role === 'super_admin') {
      user.role = 'admin';
    }

    // Build effective permissions array
    const defaultPerms = ROLE_DEFAULT_PERMISSIONS[user.role] || [];
    const directPerms = Array.isArray(user.direct_permissions) ? user.direct_permissions : [];
    const customRolePerms = Array.isArray(user.custom_role_permissions) ? user.custom_role_permissions : [];
    
    const permissionSet = new Set([...defaultPerms, ...directPerms, ...customRolePerms]);
    user.permissions = Array.from(permissionSet);
    user.is_admin = user.role === 'admin';
    user.tenant_id = config.agencyId || 1;

    req.user = user;
    req.tenantId = config.agencyId || 1;
    req.isSuperAdmin = false;

    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

/** Require user to belong to an organization (always true in single-agency) */
export function requireTenant(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  req.tenantId = config.agencyId || 1;
  next();
}

/** Require tenant to be an Agency/Team account */
export function requireAgencyAccount(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  next();
}

/** Restrict route to specific roles (Admin always bypasses) */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (req.user.role === 'admin' || roles.includes(req.user.role)) {
      return next();
    }
    return res.status(403).json({ error: 'You do not have permission to perform this action' });
  };
}

/** Check if user has specific granular permission (Admin always true) */
export function hasPermission(user, permission) {
  if (!user) return false;
  if (user.role === 'admin' || user.is_admin) return true;
  if (!user.permissions) return false;
  return user.permissions.includes(permission) || user.permissions.includes('*');
}

/** Restrict route to specific granular permissions (Admin always bypasses) */
export function requirePermission(...requiredPermissions) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (req.user.role === 'admin') {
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
      role: user.role === 'super_admin' ? 'admin' : user.role, 
      tenant_id: config.agencyId || 1,
      tv: user.token_version !== undefined ? user.token_version : 1,
      typ: 'staff'
    }, 
    config.jwtSecret, 
    { expiresIn: config.jwtExpiresIn }
  );
}
