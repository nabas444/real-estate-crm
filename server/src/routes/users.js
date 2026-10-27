import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import config from '../config.js';
import { one, many, query, withTransaction } from '../db.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';
import notificationService from '../services/notificationService.js';
import { requireUserQuota, getTenantQuotas, getTenantPlanAndQuotas } from '../middleware/planLimits.js';
import { validateRoleAssignment } from '../util/roleGuard.js';

const router = Router();
router.use(authRequired);

// GET /api/users — list all users in tenant (or platform-wide for super admin)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const vals = [];
    let where = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      where = 'WHERE u.tenant_id = $1';
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      vals.push(req.query.tenant_id);
      where = 'WHERE u.tenant_id = $1';
    }
    const rows = await many(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.title, u.avatar_url, u.commission_rate,
              u.active, u.last_login_at, u.created_at, u.tenant_id, o.name AS organization_name
       FROM users u
       LEFT JOIN organizations o ON o.id = u.tenant_id
       ${where} ORDER BY u.name`,
      vals
    );

    const isPrivilegedStaff = req.isSuperAdmin || ['admin', 'manager'].includes(req.user?.role);
    const isAdmin = req.isSuperAdmin || req.user?.role === 'admin';

    if (!isPrivilegedStaff) {
      // Data minimisation for agents, receptionists and other non-manager roles (NEW-07)
      // Exposes only essential identification fields required for assignment dropdowns
      const minimized = rows.map((u) => ({
        id: u.id,
        name: u.name,
        role: u.role,
        title: u.title,
        avatar_url: u.avatar_url,
        active: u.active,
        tenant_id: u.tenant_id,
        organization_name: u.organization_name
      }));
      return res.json(minimized);
    }

    if (!isAdmin) {
      for (const row of rows) {
        delete row.commission_rate;
      }
    }
    res.json(rows);
  })
);

// GET /api/users/me — current authenticated user details
router.get('/me', (req, res) => {
  res.json(req.user);
});

// GET /api/users/:id — profile + performance
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const conds = ['u.id = $1'];
    const vals = [id];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`u.tenant_id = $${vals.length}`);
    }
    const user = await one(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.title, u.avatar_url, u.commission_rate,
              u.active, u.last_login_at, u.created_at, u.tenant_id, o.name AS organization_name
       FROM users u
       LEFT JOIN organizations o ON o.id = u.tenant_id
       WHERE ${conds.join(' AND ')}`,
      vals
    );
    if (!user) return res.status(404).json({ error: 'User not found' });

    const perf = await one(
      `SELECT
        (SELECT COUNT(*) FROM leads WHERE assigned_agent_id = $1)                                   AS leads_received,
        (SELECT COUNT(*) FROM leads WHERE assigned_agent_id = $1 AND status = 'converted')           AS leads_converted,
        (SELECT COUNT(*) FROM appointments WHERE agent_id = $1 AND type = 'viewing')                 AS viewings,
        (SELECT COUNT(*) FROM deals WHERE agent_id = $1 AND stage = 'closed_won')                    AS deals_closed,
        (SELECT COALESCE(SUM(value),0)      FROM deals WHERE agent_id = $1 AND stage = 'closed_won') AS revenue_generated,
        (SELECT COALESCE(SUM(commission),0) FROM deals WHERE agent_id = $1 AND stage = 'closed_won') AS commission_earned,
        (SELECT COUNT(*) FROM properties WHERE agent_id = $1)                                        AS listings`,
      [id]
    );
    const isAdmin = req.isSuperAdmin || req.user.role === 'admin';
    if (!isAdmin && user.id !== req.user.id) {
      delete user.commission_rate;
      if (perf) {
        delete perf.commission_earned;
      }
    }
    res.json({ ...user, performance: perf });
  })
);

// POST /api/users — create user (admin only, enforces plan seat quota)
router.post(
  '/',
  requireRole('admin'),
  requireUserQuota,
  asyncHandler(async (req, res) => {
    const { name, email, password, phone, role, title, avatar_url, commission_rate, team_id, custom_role_id, permissions = [] } = req.body;
    if (!name || !email || !password)
      return res.status(400).json({ error: 'Name, email and password are required' });
    if (password.length < 10)
      return res.status(400).json({ error: 'Password must be at least 10 characters' });

    const tenantId = req.tenantId || req.body.tenant_id;
    if (!tenantId && !req.isSuperAdmin) {
      return res.status(400).json({ error: 'Tenant organization required' });
    }

    const assignedRole = role || 'agent';
    await validateRoleAssignment({
      caller: req.user,
      role: assignedRole,
      customRoleId: custom_role_id,
      tenantId
    });

    const exists = await one('SELECT 1 FROM users WHERE lower(email) = lower($1)', [email]);
    if (exists) return res.status(409).json({ error: 'A user with that email already exists' });

    const setPasswordToken = crypto.randomBytes(32).toString('hex');
    const hash = await bcrypt.hash(password, 10);
    const user = await withTransaction(async (client) => {
      // Row lock tenant organization to enforce seat limit under concurrency (ROLE-07)
      if (tenantId) {
        await client.query('SELECT id FROM organizations WHERE id = $1 FOR UPDATE', [tenantId]);
        const quota = await getTenantPlanAndQuotas(tenantId);
        if (quota && !quota.isUnlimited && quota.users.isLimitReached) {
          const err = new Error(`User seat limit reached (${quota.users.limit} seats). Please upgrade your subscription plan.`);
          err.status = 403;
          err.code = 'PLAN_LIMIT_EXCEEDED';
          throw err;
        }
      }

      const resInsert = await client.query(
        `INSERT INTO users (name, email, password_hash, phone, role, title, avatar_url, commission_rate, tenant_id, team_id, custom_role_id, permissions, password_reset_token, password_reset_expires_at)
         VALUES ($1,$2,$3,$4,COALESCE($5,'agent'),$6,$7,COALESCE($8,2.5),$9,$10,$11,$12,$13, NOW() + INTERVAL '24 hours')
         RETURNING id, name, email, phone, role, title, avatar_url, commission_rate, tenant_id, active, created_at`,
        [name, email, hash, phone, role, title, avatar_url, commission_rate, tenantId, team_id || null, custom_role_id || null, permissions, setPasswordToken]
      );
      return resInsert.rows[0];
    });

    await logActivity({
      userId: req.user.id,
      action: 'create',
      entityType: 'user',
      entityId: user.id,
      description: `${req.user.name} added user ${name}`,
      tenantId
    });

    // Send welcome email with set-password link (never plain-text password)
    const org = tenantId ? await one('SELECT name FROM organizations WHERE id = $1', [tenantId]) : null;
    const setPasswordUrl = `${config.clientUrl}/reset-password?token=${setPasswordToken}&email=${encodeURIComponent(user.email)}`;
    notificationService.sendStaffWelcomeEmail({
      to: user.email,
      name: user.name,
      role: user.role,
      setPasswordUrl,
      orgName: org?.name || 'NATSTONE HOMES'
    }).catch((err) => console.error('Staff welcome email failed:', err.message));

    res.status(201).json(user);
  })
);

// PATCH /api/users/:id/status — toggle active status with session invalidation
router.patch(
  '/:id/status',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { active } = req.body;

    if (typeof active !== 'boolean') {
      return res.status(400).json({ error: 'Field "active" must be a boolean (true or false)' });
    }

    if (Number(id) === req.user.id) {
      return res.status(400).json({ error: 'You cannot change your own activation status' });
    }

    let tenantScope = '';
    const vals = [active, id];
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = `AND tenant_id = $3`;
    }

    // Prevent deactivating the last active admin of the organization
    if (active === false) {
      const targetUser = await one('SELECT role, tenant_id, active FROM users WHERE id = $1', [id]);
      if (targetUser && targetUser.role === 'admin' && targetUser.active && targetUser.tenant_id) {
        const otherAdmins = await one(
          `SELECT COUNT(*)::int AS count FROM users WHERE tenant_id = $1 AND role = 'admin' AND active = true AND id != $2`,
          [targetUser.tenant_id, id]
        );
        if (otherAdmins && otherAdmins.count === 0) {
          return res.status(400).json({ error: 'Cannot deactivate the last active administrator of this organization' });
        }
      }
    }

    // If reactivating, verify plan seat quota isn't exceeded
    if (active) {
      const targetUser = await one('SELECT tenant_id, active FROM users WHERE id = $1', [id]);
      const targetTenantId = req.tenantId || targetUser?.tenant_id;
      if (targetTenantId) {
        const quota = await getTenantPlanAndQuotas(targetTenantId);
        if (quota && !quota.isUnlimited && quota.users.isLimitReached) {
          return res.status(403).json({
            error: `Cannot activate user: seat limit reached (${quota.users.limit} seats). Upgrade your subscription plan.`,
            code: 'PLAN_LIMIT_EXCEEDED',
            resource: 'users',
            current: quota.users.current,
            limit: quota.users.limit
          });
        }
      }
    }

    // Incrementing token_version immediately invalidates all active sessions for this user
    const updated = await one(
      `UPDATE users
       SET active = $1, token_version = token_version + 1, updated_at = NOW()
       WHERE id = $2 ${tenantScope}
       RETURNING id, name, email, role, active, token_version, tenant_id`,
      vals
    );

    if (!updated) {
      return res.status(404).json({ error: 'User not found' });
    }

    await logActivity({
      userId: req.user.id,
      action: 'status_change',
      entityType: 'user',
      entityId: updated.id,
      description: `${req.user.name} ${active ? 'reactivated' : 'suspended'} user account: ${updated.name}`,
      tenantId: updated.tenant_id
    });

    res.json({
      ok: true,
      message: `User account ${active ? 'reactivated' : 'suspended'} successfully`,
      user: updated
    });
  })
);

// PUT /api/users/:id — update user (admin only)
router.put(
  '/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const allowed = ['name', 'email', 'phone', 'role', 'title', 'avatar_url', 'commission_rate', 'active', 'team_id', 'custom_role_id', 'permissions'];
    const { clause, values, nextIndex } = buildUpdate(req.body, allowed);

    let tenantScope = '';
    if (req.tenantId) {
      tenantScope = `AND tenant_id = ${req.tenantId}`;
    }

    if (req.body.role !== undefined || req.body.custom_role_id !== undefined) {
      const targetUser = await one('SELECT tenant_id FROM users WHERE id = $1', [id]);
      const targetTenantId = req.tenantId || targetUser?.tenant_id;
      await validateRoleAssignment({
        caller: req.user,
        role: req.body.role,
        customRoleId: req.body.custom_role_id,
        tenantId: targetTenantId,
        targetUserId: id
      });
    }

    // Normalize boolean active field if present
    if (req.body.active !== undefined) {
      req.body.active = req.body.active === true || req.body.active === 'true';
    }

    // Check user seat quota if reactivating inactive user
    if (req.body.active === true) {
      const existingUser = await one(`SELECT active, tenant_id FROM users WHERE id = $1 ${tenantScope}`, [id]);
      if (existingUser && !existingUser.active) {
        const targetTenant = existingUser.tenant_id || req.tenantId;
        const quota = await getTenantPlanAndQuotas(targetTenant);
        if (quota && !quota.isUnlimited && quota.users.isLimitReached) {
          return res.status(403).json({
            error: `User seat limit reached (${quota.users.limit} seats). Upgrade your subscription plan to reactivate this user.`,
            code: 'PLAN_LIMIT_EXCEEDED',
            resource: 'users',
            current: quota.users.current,
            limit: quota.users.limit
          });
        }
      }
    }

    // Prevent deactivating the last active admin of the organization via PUT
    if (req.body.active === false) {
      const targetUser = await one('SELECT role, tenant_id, active FROM users WHERE id = $1', [id]);
      if (targetUser && targetUser.role === 'admin' && targetUser.active && targetUser.tenant_id) {
        const otherAdmins = await one(
          `SELECT COUNT(*)::int AS count FROM users WHERE tenant_id = $1 AND role = 'admin' AND active = true AND id != $2`,
          [targetUser.tenant_id, id]
        );
        if (otherAdmins && otherAdmins.count === 0) {
          return res.status(400).json({ error: 'Cannot deactivate the last active administrator of this organization' });
        }
      }
    }

    // If active is being modified to false, invalidate token_version
    const tokenVersionClause = req.body.active === false ? ', token_version = token_version + 1' : '';

    if (req.body.password) {
      if (req.body.password.length < 10) {
        return res.status(400).json({ error: 'Password must be at least 10 characters' });
      }
      const hash = await bcrypt.hash(req.body.password, 10);
      const extra = clause ? `${clause}, password_hash = $${nextIndex}${tokenVersionClause}` : `password_hash = $${nextIndex}${tokenVersionClause}`;
      values.push(hash, id);
      const user = await one(
        `UPDATE users SET ${extra} WHERE id = $${nextIndex + 1} ${tenantScope}
         RETURNING id, name, email, phone, role, title, avatar_url, commission_rate, tenant_id, active`,
        values
      );
      if (!user) return res.status(404).json({ error: 'User not found' });
      return res.json(user);
    }

    if (!clause) return res.status(400).json({ error: 'No fields to update' });
    values.push(id);
    const user = await one(
      `UPDATE users SET ${clause}${tokenVersionClause} WHERE id = $${nextIndex} ${tenantScope}
       RETURNING id, name, email, phone, role, title, avatar_url, commission_rate, tenant_id, active`,
      values
    );
    if (!user) return res.status(404).json({ error: 'User not found' });
    await logActivity(req.user.id, 'update', 'user', id, `${req.user.name} updated user ${user.name}`, null, user.tenant_id);
    res.json(user);
  })
);

// DELETE /api/users/:id — deactivate user with immediate session revocation (admin only)
router.delete(
  '/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (Number(id) === req.user.id) return res.status(400).json({ error: 'You cannot deactivate your own account' });

    const targetUser = await one('SELECT role, tenant_id, active FROM users WHERE id = $1', [id]);
    if (targetUser && targetUser.role === 'admin' && targetUser.active && targetUser.tenant_id) {
      const otherAdmins = await one(
        `SELECT COUNT(*)::int AS count FROM users WHERE tenant_id = $1 AND role = 'admin' AND active = true AND id != $2`,
        [targetUser.tenant_id, id]
      );
      if (otherAdmins && otherAdmins.count === 0) {
        return res.status(400).json({ error: 'Cannot deactivate the last active administrator of this organization' });
      }
    }

    let tenantScope = '';
    const vals = [id];
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = `AND tenant_id = $${vals.length}`;
    }
    const deactivated = await one(
      `UPDATE users SET active = false, token_version = token_version + 1, updated_at = NOW()
       WHERE id = $1 ${tenantScope}
       RETURNING id, name, tenant_id`,
      vals
    );
    if (!deactivated) return res.status(404).json({ error: 'User not found' });
    await logActivity(req.user.id, 'delete', 'user', id, `${req.user.name} deactivated user ${deactivated.name}`, null, deactivated.tenant_id);
    res.json({ ok: true, message: 'User account deactivated and active sessions revoked' });
  })
);

export default router;
