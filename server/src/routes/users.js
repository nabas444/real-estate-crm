import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import config from '../config.js';
import { one, many, query, withTransaction } from '../db.js';
import { authRequired, requireRole, ROLE_DEFAULT_PERMISSIONS } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';
import notificationService from '../services/notificationService.js';
import { validateRoleAssignment } from '../util/roleGuard.js';

const router = Router();
router.use(authRequired);

// GET /api/users/roles — list system and custom roles
router.get(
  '/roles',
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const systemRoles = Object.keys(ROLE_DEFAULT_PERMISSIONS).map((r) => ({
      code: r,
      name: r.replace(/_/g, ' ').toUpperCase(),
      permissions: ROLE_DEFAULT_PERMISSIONS[r],
      is_system: true
    }));
    const customRoles = await many(
      `SELECT * FROM roles WHERE tenant_id = $1 ORDER BY name ASC`,
      [tenantId]
    );
    res.json({ systemRoles, customRoles });
  })
);

// POST /api/users/roles — create custom role
router.post(
  '/roles',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const { name, code, description, permissions = [] } = req.body;
    if (!name) return res.status(400).json({ error: 'Role name is required' });

    const safeCode = (code || name).toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const role = await one(
      `INSERT INTO roles (tenant_id, name, code, description, permissions, is_system, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, false, now(), now())
       RETURNING *`,
      [tenantId, name.trim(), safeCode, description || null, permissions]
    );

    await logActivity({
      userId: req.user.id,
      action: 'create',
      entityType: 'role',
      entityId: role.id,
      description: `${req.user.name} created custom role ${role.name}`,
      tenantId
    }).catch(() => {});

    res.status(201).json(role);
  })
);

// PUT /api/users/roles/:id — update custom role
router.put(
  '/roles/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const { id } = req.params;
    const allowed = ['name', 'description', 'permissions'];
    const { clause, values, nextIndex } = buildUpdate(req.body, allowed);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });

    values.push(id, tenantId);
    const updated = await one(
      `UPDATE roles SET ${clause}, updated_at = now()
       WHERE id = $${nextIndex} AND tenant_id = $${nextIndex + 1} AND is_system = false
       RETURNING *`,
      values
    );

    if (!updated) return res.status(404).json({ error: 'Role not found or cannot edit system role' });

    await logActivity({
      userId: req.user.id,
      action: 'update',
      entityType: 'role',
      entityId: updated.id,
      description: `${req.user.name} updated custom role ${updated.name}`,
      tenantId
    }).catch(() => {});

    res.json(updated);
  })
);

// DELETE /api/users/roles/:id — delete custom role
router.delete(
  '/roles/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const { id } = req.params;

    const assigned = await one('SELECT COUNT(*)::int AS count FROM users WHERE custom_role_id = $1', [id]);
    if (assigned && assigned.count > 0) {
      return res.status(400).json({ error: `Cannot delete role: ${assigned.count} user(s) currently assigned` });
    }

    const deleted = await one(
      `DELETE FROM roles WHERE id = $1 AND tenant_id = $2 AND is_system = false RETURNING id, name`,
      [id, tenantId]
    );

    if (!deleted) return res.status(404).json({ error: 'Role not found or cannot delete system role' });

    await logActivity({
      userId: req.user.id,
      action: 'delete',
      entityType: 'role',
      entityId: id,
      description: `${req.user.name} deleted custom role ${deleted.name}`,
      tenantId
    }).catch(() => {});

    res.json({ ok: true, message: 'Custom role deleted successfully' });
  })
);

// GET /api/users/teams — list departments / teams
router.get(
  '/teams',
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const teams = await many(
      `SELECT t.*, u.name AS leader_name,
              (SELECT COUNT(*)::int FROM users u2 WHERE u2.team_id = t.id AND u2.active = true) AS member_count
       FROM teams t
       LEFT JOIN users u ON u.id = t.leader_id
       WHERE t.tenant_id = $1
       ORDER BY t.name ASC`,
      [tenantId]
    );
    res.json(teams);
  })
);

// POST /api/users/teams — create department / team
router.post(
  '/teams',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const { name, description, leader_id } = req.body;
    if (!name) return res.status(400).json({ error: 'Team name is required' });

    const team = await one(
      `INSERT INTO teams (tenant_id, name, description, leader_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, now(), now())
       RETURNING *`,
      [tenantId, name.trim(), description || null, leader_id || null]
    );

    res.status(201).json(team);
  })
);

// GET /api/users — list all users in the agency
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const rows = await many(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.title, u.avatar_url, u.commission_rate,
              u.active, u.last_login_at, u.created_at, u.tenant_id, u.team_id, u.custom_role_id,
              u.permissions,
              tm.name AS team_name,
              r.name AS custom_role_name,
              o.name AS organization_name,
              (SELECT COUNT(*)::int FROM properties p WHERE p.agent_id = u.id) AS property_count,
              (SELECT COUNT(*)::int FROM leads l WHERE l.assigned_agent_id = u.id) AS lead_count,
              (SELECT COUNT(*)::int FROM deals d WHERE d.agent_id = u.id AND d.stage = 'closed_won') AS deals_closed
       FROM users u
       LEFT JOIN organizations o ON o.id = u.tenant_id
       LEFT JOIN teams tm ON tm.id = u.team_id
       LEFT JOIN roles r ON r.id = u.custom_role_id
       WHERE u.tenant_id = $1
       ORDER BY u.active DESC, u.name ASC`,
      [tenantId]
    );

    const isPrivilegedStaff = ['admin', 'manager'].includes(req.user?.role);
    const isAdmin = req.user?.role === 'admin';

    if (!isPrivilegedStaff) {
      const minimized = rows.map((u) => ({
        id: u.id,
        name: u.name,
        role: u.role,
        title: u.title,
        avatar_url: u.avatar_url,
        active: u.active,
        tenant_id: u.tenant_id,
        team_id: u.team_id,
        team_name: u.team_name,
        custom_role_id: u.custom_role_id,
        custom_role_name: u.custom_role_name,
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
    const tenantId = req.tenantId || config.agencyId || 1;
    const user = await one(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.title, u.avatar_url, u.commission_rate,
              u.active, u.last_login_at, u.created_at, u.tenant_id, u.team_id, u.custom_role_id,
              u.permissions, tm.name AS team_name, r.name AS custom_role_name,
              o.name AS organization_name
       FROM users u
       LEFT JOIN organizations o ON o.id = u.tenant_id
       LEFT JOIN teams tm ON tm.id = u.team_id
       LEFT JOIN roles r ON r.id = u.custom_role_id
       WHERE u.id = $1 AND u.tenant_id = $2`,
      [id, tenantId]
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
    const isAdmin = req.user.role === 'admin';
    if (!isAdmin && user.id !== req.user.id) {
      delete user.commission_rate;
      if (perf) {
        delete perf.commission_earned;
      }
    }
    res.json({ ...user, performance: perf });
  })
);

// POST /api/users — create user (admin only)
router.post(
  '/',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { name, email, password, phone, role, title, avatar_url, commission_rate, team_id, custom_role_id, permissions = [] } = req.body;
    if (!name || !email)
      return res.status(400).json({ error: 'Name and email are required' });

    const tenantId = req.tenantId || config.agencyId || 1;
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
    const initialPassword = password || crypto.randomBytes(16).toString('hex');
    if (password && password.length < 10) {
      return res.status(400).json({ error: 'Password must be at least 10 characters' });
    }
    const hash = await bcrypt.hash(initialPassword, 10);

    const user = await one(
      `INSERT INTO users (
         name, email, password_hash, phone, role, title, avatar_url,
         commission_rate, tenant_id, team_id, custom_role_id, permissions, active,
         password_reset_token, password_reset_expires_at
       )
       VALUES ($1,$2,$3,$4,COALESCE($5,'agent'),$6,$7,COALESCE($8,2.5),$9,$10,$11,$12,true,$13, NOW() + INTERVAL '24 hours')
       RETURNING id, name, email, phone, role, title, avatar_url, commission_rate, tenant_id, team_id, custom_role_id, permissions, active, created_at`,
      [
        name.trim(), email.trim(), hash, phone || null, assignedRole,
        title || null, avatar_url || null, commission_rate ? parseFloat(commission_rate) : 2.5,
        tenantId, team_id ? Number(team_id) : null, custom_role_id ? Number(custom_role_id) : null,
        permissions, setPasswordToken
      ]
    );

    await logActivity({
      userId: req.user.id,
      action: 'create',
      entityType: 'user',
      entityId: user.id,
      description: `${req.user.name} added user ${name} (${user.role})`,
      tenantId
    }).catch(() => {});

    // Send welcome email with set-password link
    const org = await one('SELECT name FROM organizations WHERE id = $1', [tenantId]);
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
    const tenantId = req.tenantId || config.agencyId || 1;

    if (typeof active !== 'boolean') {
      return res.status(400).json({ error: 'Field "active" must be a boolean (true or false)' });
    }

    if (Number(id) === req.user.id) {
      return res.status(400).json({ error: 'You cannot change your own activation status' });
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

    const updated = await one(
      `UPDATE users
       SET active = $1, token_version = token_version + 1, updated_at = NOW()
       WHERE id = $2 AND tenant_id = $3
       RETURNING id, name, email, role, active, token_version, tenant_id`,
      [active, id, tenantId]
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
    }).catch(() => {});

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
    const tenantId = req.tenantId || config.agencyId || 1;
    const allowed = ['name', 'email', 'phone', 'role', 'title', 'avatar_url', 'commission_rate', 'active', 'team_id', 'custom_role_id', 'permissions'];
    const { clause, values, nextIndex } = buildUpdate(req.body, allowed);

    if (req.body.role !== undefined || req.body.custom_role_id !== undefined) {
      await validateRoleAssignment({
        caller: req.user,
        role: req.body.role,
        customRoleId: req.body.custom_role_id,
        tenantId,
        targetUserId: id
      });
    }

    // Prevent deactivating the last active admin via PUT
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

    const tokenVersionClause = req.body.active === false ? ', token_version = token_version + 1' : '';

    if (req.body.password) {
      if (req.body.password.length < 10) {
        return res.status(400).json({ error: 'Password must be at least 10 characters' });
      }
      const hash = await bcrypt.hash(req.body.password, 10);
      const extra = clause ? `${clause}, password_hash = $${nextIndex}${tokenVersionClause}` : `password_hash = $${nextIndex}${tokenVersionClause}`;
      values.push(hash, id, tenantId);
      const user = await one(
        `UPDATE users SET ${extra} WHERE id = $${nextIndex + 1} AND tenant_id = $${nextIndex + 2}
         RETURNING id, name, email, phone, role, title, avatar_url, commission_rate, tenant_id, active`,
        values
      );
      if (!user) return res.status(404).json({ error: 'User not found' });
      return res.json(user);
    }

    if (!clause) return res.status(400).json({ error: 'No fields to update' });
    values.push(id, tenantId);
    const user = await one(
      `UPDATE users SET ${clause}${tokenVersionClause} WHERE id = $${nextIndex} AND tenant_id = $${nextIndex + 1}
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
    const tenantId = req.tenantId || config.agencyId || 1;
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

    const deactivated = await one(
      `UPDATE users SET active = false, token_version = token_version + 1, updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING id, name, tenant_id`,
      [id, tenantId]
    );
    if (!deactivated) return res.status(404).json({ error: 'User not found' });
    await logActivity(req.user.id, 'delete', 'user', id, `${req.user.name} deactivated user ${deactivated.name}`, null, deactivated.tenant_id);
    res.json({ ok: true, message: 'User account deactivated and active sessions revoked' });
  })
);

export default router;
