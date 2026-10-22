import { one } from '../db.js';

export const ALLOWED_TENANT_ROLES = [
  'admin',
  'manager',
  'agent',
  'accountant',
  'property_manager',
  'marketing',
  'receptionist',
  'custom'
];

/**
 * Validates role assignment, self-modification, and custom_role_id ownership.
 * Throws an Error with .status (400 or 403) on failure.
 */
export async function validateRoleAssignment({ caller, role, customRoleId, tenantId, targetUserId }) {
  const isSuperAdmin = caller?.role === 'super_admin' || caller?.isSuperAdmin || caller?.is_super_admin;

  // 1. Block users from changing their own role
  if (targetUserId !== undefined && Number(targetUserId) === Number(caller?.id) && role !== undefined) {
    const self = await one('SELECT role FROM users WHERE id = $1', [caller.id]);
    if (self && role !== self.role) {
      const err = new Error('You cannot change your own role');
      err.status = 403;
      throw err;
    }
  }

  // 2. Role validation
  if (role !== undefined) {
    if (role === 'super_admin') {
      if (!isSuperAdmin) {
        const err = new Error('Only super administrators can assign the super_admin role');
        err.status = 403;
        throw err;
      }
    } else if (!isSuperAdmin) {
      if (!ALLOWED_TENANT_ROLES.includes(role)) {
        const err = new Error(`Invalid role: "${role}". Must be one of: ${ALLOWED_TENANT_ROLES.join(', ')}`);
        err.status = 400;
        throw err;
      }
    }
  }

  // 3. Custom role ID validation
  if (role === 'custom' && !customRoleId) {
    const err = new Error('Role "custom" requires a valid custom_role_id');
    err.status = 400;
    throw err;
  }

  if (customRoleId) {
    const targetTenantId = tenantId || caller?.tenant_id;
    if (!targetTenantId) {
      const err = new Error('Tenant organization context is required for custom roles');
      err.status = 400;
      throw err;
    }
    const customRole = await one('SELECT id FROM roles WHERE id = $1 AND tenant_id = $2', [customRoleId, targetTenantId]);
    if (!customRole) {
      const err = new Error('Invalid custom_role_id: custom role does not belong to this organization');
      err.status = 400;
      throw err;
    }
  }

  // 4. Last admin protection: cannot demote the last active admin in the tenant
  if (targetUserId && role !== undefined && role !== 'admin') {
    const target = await one('SELECT role, tenant_id, active FROM users WHERE id = $1', [targetUserId]);
    if (target && target.role === 'admin' && target.active && target.tenant_id) {
      const otherAdmins = await one(
        `SELECT COUNT(*)::int AS count FROM users WHERE tenant_id = $1 AND role = 'admin' AND active = true AND id != $2`,
        [target.tenant_id, targetUserId]
      );
      if (otherAdmins && otherAdmins.count === 0) {
        const err = new Error('Cannot demote the last active administrator of this organization');
        err.status = 400;
        throw err;
      }
    }
  }
}

/**
 * Checks whether a user possesses administrative or managerial hierarchy privileges.
 */
export function isPrivilegedRole(caller) {
  if (!caller) return false;
  return (
    caller.role === 'super_admin' ||
    caller.role === 'admin' ||
    caller.role === 'manager' ||
    Boolean(caller.isSuperAdmin) ||
    Boolean(caller.is_super_admin)
  );
}

/**
 * Asserts that a subordinate role (e.g. an agent) cannot reassign an agent-assigned entity.
 * If the caller is not an admin/manager, any attempt to change the assigned agent throws 403.
 */
export function assertCanReassignAgent({ caller, currentAgentId, newAgentId, entityName = 'record' }) {
  if (newAgentId === undefined) return;
  if (isPrivilegedRole(caller)) return;

  const curId = currentAgentId !== null && currentAgentId !== undefined && currentAgentId !== ''
    ? Number(currentAgentId)
    : null;
  const targetId = newAgentId !== null && newAgentId !== undefined && newAgentId !== ''
    ? Number(newAgentId)
    : null;

  if (curId !== targetId) {
    const err = new Error(`Only administrators and managers can reassign a ${entityName} to another agent`);
    err.status = 403;
    throw err;
  }
}

/**
 * Asserts that a caller cannot modify an admin-restricted field.
 */
export function assertCanModifyAdminField({ caller, fieldName, currentValue, newValue, allowedRoles = ['admin', 'super_admin'], message }) {
  if (newValue === undefined) return;
  if (caller?.role === 'super_admin' || caller?.isSuperAdmin || caller?.is_super_admin) return;
  if (allowedRoles.includes(caller?.role)) return;

  if (currentValue !== newValue) {
    const err = new Error(message || `Only administrators can modify ${fieldName}`);
    err.status = 403;
    throw err;
  }
}
