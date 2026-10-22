import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import config from '../config.js';
import { one, many, query, withTransaction } from '../db.js';
import { authRequired, requireTenant, requireRole, requirePermission, requireAgencyAccount, ROLE_DEFAULT_PERMISSIONS } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';
import notificationService from '../services/notificationService.js';
import { getTenantQuotas, requireUserQuota, requireFeature, getTenantPlanAndQuotas } from '../middleware/planLimits.js';
import { reconcilePendingUpgradeRequests } from '../services/planUpgradeService.js';
import { validateRoleAssignment } from '../util/roleGuard.js';

const router = Router();
router.use(authRequired, requireTenant);

// ── 1. AGENCY PROFILE ─────────────────────────────────────────────────────
// GET /api/tenant/profile
router.get(
  '/profile',
  asyncHandler(async (req, res) => {
    const org = await one('SELECT * FROM organizations WHERE id = $1', [req.tenantId]);
    if (!org) return res.status(404).json({ error: 'Organization not found' });
    res.json(org);
  })
);

// PUT /api/tenant/profile (Admin only)
router.put(
  '/profile',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const allowed = ['name', 'phone', 'email', 'city', 'address', 'website', 'logo_url'];
    const { clause, values, nextIndex } = buildUpdate(req.body, allowed);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });

    values.push(req.tenantId);
    const updated = await one(`
      UPDATE organizations SET ${clause}, updated_at = now()
      WHERE id = $${nextIndex} RETURNING *
    `, values);

    await logActivity(req.user.id, 'update', 'organization', req.tenantId, `${req.user.name} updated agency profile`, null, req.tenantId);
    res.json(updated);
  })
);

// ── 2. AGENCY BILLING & SUBSCRIPTION ───────────────────────────────────────
// GET /api/tenant/billing
router.get(
  '/billing',
  requirePermission('billing:read'),
  asyncHandler(async (req, res) => {
    const org = await one('SELECT * FROM organizations WHERE id = $1', [req.tenantId]);
    if (!org) return res.status(404).json({ error: 'Organization not found' });

    const subscription = await one(`
      SELECT ts.*, p.name AS plan_name, p.code AS plan_code, p.description AS plan_description,
             p.price_monthly, p.price_annual, p.max_users AS plan_max_users,
             p.max_properties AS plan_max_properties, p.features AS plan_features
      FROM tenant_subscriptions ts
      JOIN plans p ON p.id = ts.plan_id
      WHERE ts.tenant_id = $1 AND ts.status IN ('active', 'trial', 'past_due')
      ORDER BY ts.created_at DESC LIMIT 1
    `, [req.tenantId]);

    const usage = await one(`
      SELECT 
        (SELECT COUNT(*)::int FROM users WHERE tenant_id = $1 AND active = true) AS current_users,
        (SELECT COUNT(*)::int FROM properties WHERE tenant_id = $1) AS current_properties,
        (SELECT COUNT(*)::int FROM deals WHERE tenant_id = $1) AS total_deals,
        (SELECT COALESCE(SUM(value), 0)::numeric FROM deals WHERE tenant_id = $1 AND stage = 'closed_won') AS total_deal_volume
    `, [req.tenantId]);

    const invoices = await many(`
      SELECT * FROM invoices WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 20
    `, [req.tenantId]);

    const availablePlans = await many(`
      SELECT * FROM plans 
      WHERE is_active = true 
      ORDER BY COALESCE(display_order, 99) ASC, (CASE WHEN code = 'custom' THEN 999999 ELSE price_monthly END) ASC
    `);

    const isIndividual = org.account_type === 'individual' || req.user.organization_account_type === 'individual';
    const maxUsers = isIndividual ? 1 : (org.max_users || subscription?.plan_max_users || 5);
    const maxProperties = org.max_properties || subscription?.plan_max_properties || 50;

    res.json({
      organization: org,
      subscription,
      availablePlans,
      usage: {
        ...usage,
        max_users: maxUsers,
        max_properties: maxProperties,
        users_percentage: Math.min(100, Math.round(((usage?.current_users || 0) / maxUsers) * 100)),
        properties_percentage: Math.min(100, Math.round(((usage?.current_properties || 0) / maxProperties) * 100))
      },
      invoices
    });
  })
);

// ── 3. TEAM MEMBERS & STAFF MANAGEMENT ─────────────────────────────────────
// GET /api/tenant/team
router.get(
  '/team',
  requirePermission('team:read'),
  asyncHandler(async (req, res) => {
    const members = await many(`
      SELECT 
        u.id, u.name, u.email, u.phone, u.role, u.title, u.avatar_url,
        u.commission_rate, u.active, u.last_login_at, u.created_at, u.permissions,
        u.team_id, tm.name AS team_name,
        u.custom_role_id, r.name AS custom_role_name,
        (SELECT COUNT(*)::int FROM properties p WHERE p.agent_id = u.id) AS property_count,
        (SELECT COUNT(*)::int FROM leads l WHERE l.assigned_agent_id = u.id) AS lead_count,
        (SELECT COUNT(*)::int FROM deals d WHERE d.agent_id = u.id AND d.stage = 'closed_won') AS deals_closed
      FROM users u
      LEFT JOIN teams tm ON tm.id = u.team_id
      LEFT JOIN roles r ON r.id = u.custom_role_id
      WHERE u.tenant_id = $1
      ORDER BY u.active DESC, u.name ASC
    `, [req.tenantId]);

    const isAdmin = req.isSuperAdmin || req.user.role === 'admin';
    if (!isAdmin) {
      for (const member of members) {
        delete member.commission_rate;
      }
    }

    res.json(members);
  })
);

// POST /api/tenant/team — Add / Invite team member
router.post(
  '/team',
  requirePermission('team:write'),
  requireUserQuota,
  asyncHandler(async (req, res) => {
    const {
      name, email, password, phone, role = 'agent', title,
      avatar_url, commission_rate, team_id, custom_role_id, permissions = []
    } = req.body;

    if (!name || !email) {
      return res.status(400).json({ error: 'Name and email are required' });
    }

    const assignedRole = role || 'agent';
    await validateRoleAssignment({
      caller: req.user,
      role: assignedRole,
      customRoleId: custom_role_id,
      tenantId: req.tenantId
    });

    // Unconditional guard: Individual accounts cannot add team members regardless of plan seat count
    const orgRow = await one('SELECT account_type FROM organizations WHERE id = $1', [req.tenantId]);
    if (orgRow?.account_type === 'individual' || req.user.organization_account_type === 'individual') {
      return res.status(403).json({
        error: 'Individual accounts cannot add team members. Upgrade to a Team/Agency plan to invite staff.'
      });
    }

    if (password && password.length < 10) {
      return res.status(400).json({ error: 'Password must be at least 10 characters' });
    }

    const setPasswordToken = crypto.randomBytes(32).toString('hex');
    const initialPassword = password || crypto.randomBytes(16).toString('hex');
    const hash = await bcrypt.hash(initialPassword, 10);

    const user = await withTransaction(async (client) => {
      // Row lock the tenant organization to enforce seat limits under concurrency (ROLE-07)
      await client.query('SELECT id FROM organizations WHERE id = $1 FOR UPDATE', [req.tenantId]);
      const orgRes = await client.query(`
        SELECT o.max_users, p.max_users AS plan_max_users,
               (SELECT COUNT(*)::int FROM users WHERE tenant_id = o.id AND active = true) AS current_users
        FROM organizations o
        LEFT JOIN tenant_subscriptions ts ON ts.tenant_id = o.id AND ts.status IN ('active', 'trial')
        LEFT JOIN plans p ON p.id = ts.plan_id
        WHERE o.id = $1
      `, [req.tenantId]);
      const org = orgRes.rows[0];
      const maxLimit = org?.max_users || org?.plan_max_users || 5;
      if (org && org.current_users >= maxLimit) {
        const err = new Error(`User seat limit reached (${maxLimit} seats). Please upgrade your subscription plan to add more team members.`);
        err.status = 403;
        err.code = 'PLAN_LIMIT_EXCEEDED';
        throw err;
      }

      const resInsert = await client.query(`
        INSERT INTO users (
          name, email, password_hash, phone, role, title, avatar_url,
          commission_rate, tenant_id, team_id, custom_role_id, permissions, active,
          password_reset_token, password_reset_expires_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, 2.5), $9, $10, $11, $12, true, $13, NOW() + INTERVAL '24 hours')
        RETURNING id, name, email, phone, role, title, avatar_url, commission_rate, team_id, custom_role_id, permissions, active, created_at
      `, [
        name, email, hash, phone || null, role, title || null, avatar_url || null,
        commission_rate, req.tenantId, team_id || null, custom_role_id || null, permissions,
        setPasswordToken
      ]);
      return resInsert.rows[0];
    });

    await logActivity({
      userId: req.user.id,
      action: 'create',
      entityType: 'user',
      entityId: user.id,
      description: `${req.user.name} added team member ${user.name} (${user.role})`,
      tenantId: req.tenantId
    });

    // Send welcome email with set-password link (never plain-text password)
    const orgRecord = await one('SELECT name FROM organizations WHERE id = $1', [req.tenantId]);
    const setPasswordUrl = `${config.clientUrl}/reset-password?token=${setPasswordToken}&email=${encodeURIComponent(user.email)}`;
    notificationService.sendStaffWelcomeEmail({
      to: user.email,
      name: user.name,
      role: user.role,
      setPasswordUrl,
      orgName: orgRecord?.name || 'Your Agency'
    }).catch((err) => console.error('Team invite welcome email failed:', err.message));

    res.status(201).json(user);
  })
);

// PUT /api/tenant/team/:id — Update member
router.put(
  '/team/:id',
  requirePermission('team:write'),
  asyncHandler(async (req, res) => {
    if (req.user.organization_account_type === 'individual' && Number(req.params.id) !== req.user.id) {
      return res.status(403).json({ error: 'Individual accounts cannot manage other team members.' });
    }

    const targetUser = await one('SELECT * FROM users WHERE id = $1 AND tenant_id = $2', [req.params.id, req.tenantId]);
    if (!targetUser) return res.status(404).json({ error: 'Team member not found' });

    if (req.body.role !== undefined || req.body.custom_role_id !== undefined) {
      await validateRoleAssignment({
        caller: req.user,
        role: req.body.role,
        customRoleId: req.body.custom_role_id,
        tenantId: req.tenantId,
        targetUserId: req.params.id
      });
    }

    // Prevent deactivating the last active admin of the organization via PUT
    if (req.body.active === false && targetUser.role === 'admin' && targetUser.active) {
      const otherAdmins = await one(
        `SELECT COUNT(*)::int AS count FROM users WHERE tenant_id = $1 AND role = 'admin' AND active = true AND id != $2`,
        [req.tenantId, req.params.id]
      );
      if (otherAdmins && otherAdmins.count === 0) {
        return res.status(400).json({ error: 'Cannot deactivate the last active administrator of this organization' });
      }
    }

    // Quota check if reactivating inactive user
    if (req.body.active !== undefined) {
      req.body.active = req.body.active === true || req.body.active === 'true';
    }
    if (req.body.active === true && targetUser.active === false) {
      const quota = await getTenantPlanAndQuotas(req.tenantId);
      if (quota && !quota.isUnlimited && quota.users.isLimitReached) {
        return res.status(403).json({
          error: `User seat limit reached (${quota.users.limit} seats). Upgrade your subscription plan to reactivate this member.`,
          code: 'PLAN_LIMIT_EXCEEDED',
          resource: 'users',
          current: quota.users.current,
          limit: quota.users.limit
        });
      }
    }

    const allowed = ['name', 'phone', 'role', 'title', 'avatar_url', 'commission_rate', 'active', 'team_id', 'custom_role_id', 'permissions'];
    const { clause, values, nextIndex } = buildUpdate(req.body, allowed);

    let updated;
    if (req.body.password) {
      if (req.body.password.length < 10) {
        return res.status(400).json({ error: 'Password must be at least 10 characters' });
      }
      const hash = await bcrypt.hash(req.body.password, 10);
      const extra = clause ? `${clause}, password_hash = $${nextIndex}` : `password_hash = $${nextIndex}`;
      values.push(hash, req.params.id, req.tenantId);
      updated = await one(`
        UPDATE users SET ${extra}
        WHERE id = $${nextIndex + 1} AND tenant_id = $${nextIndex + 2}
        RETURNING id, name, email, phone, role, title, avatar_url, commission_rate, team_id, custom_role_id, permissions, active
      `, values);
    } else if (clause) {
      values.push(req.params.id, req.tenantId);
      updated = await one(`
        UPDATE users SET ${clause}
        WHERE id = $${nextIndex} AND tenant_id = $${nextIndex + 1}
        RETURNING id, name, email, phone, role, title, avatar_url, commission_rate, team_id, custom_role_id, permissions, active
      `, values);
    } else {
      return res.status(400).json({ error: 'No fields provided to update' });
    }

    await logActivity(req.user.id, 'update', 'user', updated.id, `${req.user.name} updated team member ${updated.name}`, null, req.tenantId);
    res.json(updated);
  })
);

// DELETE /api/tenant/team/:id — Deactivate team member
router.delete(
  '/team/:id',
  requirePermission('team:delete'),
  asyncHandler(async (req, res) => {
    if (req.user.organization_account_type === 'individual' && Number(req.params.id) !== req.user.id) {
      return res.status(403).json({ error: 'Individual accounts cannot manage other team members.' });
    }
    if (Number(req.params.id) === req.user.id) {
      return res.status(400).json({ error: 'You cannot deactivate your own account' });
    }

    const targetUser = await one('SELECT role, active FROM users WHERE id = $1 AND tenant_id = $2', [req.params.id, req.tenantId]);
    if (!targetUser) return res.status(404).json({ error: 'Team member not found' });

    if (targetUser.role === 'admin' && targetUser.active) {
      const otherAdmins = await one(
        `SELECT COUNT(*)::int AS count FROM users WHERE tenant_id = $1 AND role = 'admin' AND active = true AND id != $2`,
        [req.tenantId, req.params.id]
      );
      if (otherAdmins && otherAdmins.count === 0) {
        return res.status(400).json({ error: 'Cannot deactivate the last active administrator of this organization' });
      }
    }

    const updated = await one(
      'UPDATE users SET active = false, token_version = token_version + 1, updated_at = NOW() WHERE id = $1 AND tenant_id = $2 RETURNING id, name',
      [req.params.id, req.tenantId]
    );
    if (!updated) return res.status(404).json({ error: 'Team member not found' });
    await logActivity(req.user.id, 'deactivate', 'user', updated.id, `${req.user.name} deactivated user ${updated.name}`, null, req.tenantId);
    res.json({ ok: true, message: `Team member ${updated.name} deactivated and sessions revoked` });
  })
);

// PATCH /api/tenant/team/:id/status — Toggle team member active status
router.patch(
  '/team/:id/status',
  requirePermission('team:write'),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { active } = req.body;

    if (typeof active !== 'boolean') {
      return res.status(400).json({ error: 'Field "active" must be a boolean (true or false)' });
    }

    if (Number(id) === req.user.id) {
      return res.status(400).json({ error: 'You cannot change your own activation status' });
    }

    if (req.user.organization_account_type === 'individual') {
      return res.status(403).json({ error: 'Individual accounts cannot manage other team members.' });
    }

    if (active === false) {
      const targetUser = await one('SELECT role, active FROM users WHERE id = $1 AND tenant_id = $2', [id, req.tenantId]);
      if (targetUser && targetUser.role === 'admin' && targetUser.active) {
        const otherAdmins = await one(
          `SELECT COUNT(*)::int AS count FROM users WHERE tenant_id = $1 AND role = 'admin' AND active = true AND id != $2`,
          [req.tenantId, id]
        );
        if (otherAdmins && otherAdmins.count === 0) {
          return res.status(400).json({ error: 'Cannot deactivate the last active administrator of this organization' });
        }
      }
    }

    // If reactivating, verify plan seat quota isn't exceeded
    if (active) {
      const quota = await getTenantQuotas(req.tenantId);
      if (quota && quota.users.isLimitReached) {
        return res.status(403).json({
          error: `Cannot activate team member: seat limit reached (${quota.users.limit} seats). Upgrade your subscription plan.`,
          code: 'PLAN_LIMIT_EXCEEDED'
        });
      }
    }

    const updated = await one(
      `UPDATE users
       SET active = $1, token_version = token_version + 1, updated_at = NOW()
       WHERE id = $2 AND tenant_id = $3
       RETURNING id, name, email, role, active, token_version`,
      [active, id, req.tenantId]
    );

    if (!updated) {
      return res.status(404).json({ error: 'Team member not found' });
    }

    await logActivity({
      userId: req.user.id,
      action: 'status_change',
      entityType: 'user',
      entityId: updated.id,
      description: `${req.user.name} ${active ? 'reactivated' : 'suspended'} team member: ${updated.name}`,
      tenantId: req.tenantId
    });

    res.json({
      ok: true,
      message: `Team member ${active ? 'reactivated' : 'suspended'} successfully`,
      user: updated
    });
  })
);

// ── 4. CUSTOM ROLES & RBAC PERMISSIONS ────────────────────────────────────
// GET /api/tenant/roles
router.get(
  '/roles',
  requirePermission('roles:read', 'team:read'),
  asyncHandler(async (req, res) => {
    // Custom roles defined for this tenant
    const customRoles = await many(`
      SELECT r.*, (SELECT COUNT(*)::int FROM users u WHERE u.custom_role_id = r.id) AS assigned_users_count
      FROM roles r
      WHERE r.tenant_id = $1
      ORDER BY r.name ASC
    `, [req.tenantId]);

    // Standard system roles list
    const systemRoles = Object.entries(ROLE_DEFAULT_PERMISSIONS)
      .filter(([code]) => code !== 'super_admin')
      .map(([code, permissions]) => ({
        code,
        name: code.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
        is_system: true,
        permissions
      }));

    res.json({
      systemRoles,
      customRoles
    });
  })
);

// POST /api/tenant/roles — Create custom role
router.post(
  '/roles',
  requireAgencyAccount,
  requireFeature('team.roles', 'rbac.custom'),
  requirePermission('roles:write'),
  asyncHandler(async (req, res) => {
    const { name, code, description, permissions = [] } = req.body;
    if (!name) return res.status(400).json({ error: 'Role name is required' });

    const roleCode = (code || name).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/(^_|_$)/g, '');

    const existing = await one('SELECT id FROM roles WHERE tenant_id = $1 AND code = $2', [req.tenantId, roleCode]);
    if (existing) return res.status(409).json({ error: 'A role with this code already exists for your organization' });

    const role = await one(`
      INSERT INTO roles (tenant_id, name, code, description, permissions, is_system)
      VALUES ($1, $2, $3, $4, $5, false)
      RETURNING *
    `, [req.tenantId, name, roleCode, description || null, permissions]);

    await logActivity(req.user.id, 'create', 'role', role.id, `${req.user.name} created custom role ${role.name}`, null, req.tenantId);
    res.status(201).json(role);
  })
);

// PUT /api/tenant/roles/:id
router.put(
  '/roles/:id',
  requireFeature('team.roles', 'rbac.custom'),
  requirePermission('roles:write'),
  asyncHandler(async (req, res) => {
    const { name, description, permissions } = req.body;
    const role = await one(`
      UPDATE roles
      SET 
        name = COALESCE($1, name),
        description = COALESCE($2, description),
        permissions = COALESCE($3, permissions),
        updated_at = now()
      WHERE id = $4 AND tenant_id = $5
      RETURNING *
    `, [name, description, permissions, req.params.id, req.tenantId]);

    if (!role) return res.status(404).json({ error: 'Custom role not found' });
    await logActivity(req.user.id, 'update', 'role', role.id, `${req.user.name} updated role ${role.name}`, null, req.tenantId);
    res.json(role);
  })
);

// DELETE /api/tenant/roles/:id
router.delete(
  '/roles/:id',
  requireFeature('team.roles', 'rbac.custom'),
  requirePermission('roles:write'),
  asyncHandler(async (req, res) => {
    const assigned = await one('SELECT COUNT(*)::int AS count FROM users WHERE custom_role_id = $1', [req.params.id]);
    if (assigned && assigned.count > 0) {
      return res.status(400).json({ error: `Cannot delete role: ${assigned.count} users are currently assigned to it.` });
    }
    const role = await one('DELETE FROM roles WHERE id = $1 AND tenant_id = $2 RETURNING id, name', [req.params.id, req.tenantId]);
    if (!role) return res.status(404).json({ error: 'Custom role not found' });
    res.json({ ok: true, message: `Role ${role.name} deleted` });
  })
);

// ── 5. TEAMS / DEPARTMENTS ────────────────────────────────────────────────
// GET /api/tenant/teams
router.get(
  '/teams',
  asyncHandler(async (req, res) => {
    const teams = await many(`
      SELECT t.*, u.name AS leader_name,
             (SELECT COUNT(*)::int FROM users us WHERE us.team_id = t.id) AS members_count
      FROM teams t
      LEFT JOIN users u ON u.id = t.leader_id
      WHERE t.tenant_id = $1
      ORDER BY t.name ASC
    `, [req.tenantId]);
    res.json(teams);
  })
);

// POST /api/tenant/teams
router.post(
  '/teams',
  requireAgencyAccount,
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    const { name, leader_id, description } = req.body;
    if (!name) return res.status(400).json({ error: 'Team name is required' });

    const team = await one(`
      INSERT INTO teams (tenant_id, name, leader_id, description)
      VALUES ($1, $2, $3, $4)
      RETURNING *
    `, [req.tenantId, name, leader_id || null, description || null]);

    res.status(201).json(team);
  })
);

// ── 6. UPGRADE TO TEAM / AGENCY ACCOUNT ────────────────────────────────────
// POST /api/tenant/upgrade-to-agency
router.post(
  '/upgrade-to-agency',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const org = await one('SELECT * FROM organizations WHERE id = $1', [req.tenantId]);
    if (!org) return res.status(404).json({ error: 'Organization not found' });
    if (org.account_type === 'agency') {
      return res.status(400).json({ error: 'Organization is already a Team/Agency account' });
    }

    const { plan_id } = req.body;
    if (!plan_id) {
      return res.status(400).json({ error: 'Target agency plan_id is required' });
    }

    const targetPlan = await one('SELECT * FROM plans WHERE id = $1 AND is_active = true', [plan_id]);
    if (!targetPlan) {
      return res.status(404).json({ error: 'Target agency plan not found' });
    }

    if (targetPlan.audience === 'individual') {
      return res.status(400).json({ error: 'Selected plan is an individual plan. Please choose a Team or Agency plan to upgrade.' });
    }

    // Update organization account_type
    const updatedOrg = await one(`
      UPDATE organizations
      SET account_type = 'agency',
          max_users = COALESCE($1, max_users),
          max_properties = COALESCE($2, max_properties),
          updated_at = now()
      WHERE id = $3
      RETURNING *
    `, [targetPlan.max_users, targetPlan.max_properties, req.tenantId]);

    // Update or insert subscription
    const sub = await one('SELECT id FROM tenant_subscriptions WHERE tenant_id = $1', [req.tenantId]);
    if (sub) {
      await query(`
        UPDATE tenant_subscriptions
        SET plan_id = $1, custom_price = null, updated_at = now()
        WHERE tenant_id = $2
      `, [targetPlan.id, req.tenantId]);
    } else {
      await query(`
        INSERT INTO tenant_subscriptions (
          tenant_id, plan_id, status, billing_cycle, current_period_start, current_period_end
        ) VALUES ($1, $2, 'active', 'monthly', now(), now() + interval '30 days')
      `, [req.tenantId, targetPlan.id]);
    }

    // Reconcile any pending upgrade requests for this tenant
    try {
      await reconcilePendingUpgradeRequests({
        tenantId: req.tenantId,
        newPlanId: targetPlan.id,
        reviewerId: req.user.id,
        reason: 'Self-serve account upgrade to agency'
      });
    } catch (err) {
      console.error('[UpgradeToAgency] Reconcile error:', err.message);
    }

    // Update in-memory user object
    req.user.organization_account_type = 'agency';

    await logActivity(
      req.user.id,
      'upgrade',
      'organization',
      req.tenantId,
      `${req.user.name} upgraded account to Team/Agency on plan "${targetPlan.name}"`,
      null,
      req.tenantId
    );

    res.json({
      ok: true,
      message: 'Successfully upgraded to Team/Agency account',
      organization: updatedOrg,
      plan: targetPlan
    });
  })
);

// ── 7. PLAN UPGRADE REQUESTS (Agency -> Superadmin) ─────────────────────────
// POST /api/tenant/upgrade-request
router.post(
  '/upgrade-request',
  asyncHandler(async (req, res) => {
    if (!req.tenantId) {
      return res.status(400).json({ error: 'Tenant organization is required' });
    }

    const { requested_plan_id, notes } = req.body;
    if (!requested_plan_id) {
      return res.status(400).json({ error: 'requested_plan_id is required' });
    }

    const requestedPlan = await one('SELECT * FROM plans WHERE id = $1', [requested_plan_id]);
    if (!requestedPlan) {
      return res.status(404).json({ error: 'Requested plan not found' });
    }

    const org = await one('SELECT * FROM organizations WHERE id = $1', [req.tenantId]);
    if (!org) {
      return res.status(404).json({ error: 'Agency organization not found' });
    }

    // Check for existing pending request to prevent duplicate spamming
    const existingPending = await one(
      `SELECT ur.*, p.name AS requested_plan_name
       FROM plan_upgrade_requests ur
       JOIN plans p ON p.id = ur.requested_plan_id
       WHERE ur.tenant_id = $1 AND ur.status = 'pending'`,
      [req.tenantId]
    );

    if (existingPending) {
      return res.status(409).json({
        error: `An upgrade request to "${existingPending.requested_plan_name}" is already pending superadmin review.`,
        code: 'UPGRADE_REQUEST_PENDING',
        request: existingPending
      });
    }

    // Get current subscription plan
    const sub = await one(
      `SELECT ts.*, p.id AS plan_id, p.name AS plan_name, p.code AS plan_code
       FROM tenant_subscriptions ts
       LEFT JOIN plans p ON p.id = ts.plan_id
       WHERE ts.tenant_id = $1`,
      [req.tenantId]
    );

    const currentPlanId = sub?.plan_id || null;

    // Prevent requesting the same plan they are currently on
    if (currentPlanId === requestedPlan.id) {
      return res.status(400).json({
        error: `Your agency is already subscribed to the ${requestedPlan.name}.`,
        code: 'SAME_PLAN'
      });
    }

    // Persist upgrade request in DB
    const createdRequest = await one(
      `INSERT INTO plan_upgrade_requests (
        tenant_id, requested_by, current_plan_id, requested_plan_id, status, notes
      ) VALUES ($1, $2, $3, $4, 'pending', $5)
      RETURNING *`,
      [req.tenantId, req.user.id, currentPlanId, requestedPlan.id, notes || null]
    );

    await logActivity(
      req.user.id,
      'create',
      'plan_upgrade_request',
      createdRequest.id,
      `${req.user.name} submitted plan upgrade request for ${org.name} to "${requestedPlan.name}"`,
      null,
      req.tenantId
    );

    // Notify superadmins (in-app + email)
    let notificationResults = [];
    try {
      notificationResults = await notificationService.notifySuperadminsPlanUpgradeRequest({
        request: createdRequest,
        agency: org,
        user: req.user,
        requestedPlan,
        currentPlan: sub ? { id: sub.plan_id, name: sub.plan_name, code: sub.plan_code } : null
      });
    } catch (err) {
      console.error('[UpgradeRequest] Notification dispatch error (non-fatal):', err.message);
    }

    res.status(201).json({
      ok: true,
      message: 'Your plan upgrade request has been sent to the platform superadmin.',
      request: createdRequest,
      notificationsDispatched: notificationResults.length
    });
  })
);

// GET /api/tenant/upgrade-request - get latest/pending upgrade request for current agency
router.get(
  '/upgrade-request',
  asyncHandler(async (req, res) => {
    if (!req.tenantId) {
      return res.status(400).json({ error: 'Tenant organization is required' });
    }

    const request = await one(
      `SELECT ur.*,
              cp.name AS current_plan_name,
              rp.name AS requested_plan_name,
              rp.price_monthly AS requested_plan_price,
              rp.max_users AS requested_plan_max_users,
              rp.max_properties AS requested_plan_max_properties,
              u.name AS requested_by_name,
              u.email AS requested_by_email,
              reviewer.name AS reviewed_by_name
       FROM plan_upgrade_requests ur
       LEFT JOIN plans cp ON cp.id = ur.current_plan_id
       LEFT JOIN plans rp ON rp.id = ur.requested_plan_id
       LEFT JOIN users u ON u.id = ur.requested_by
       LEFT JOIN users reviewer ON reviewer.id = ur.reviewed_by
       WHERE ur.tenant_id = $1
       ORDER BY ur.created_at DESC
       LIMIT 1`,
      [req.tenantId]
    );

    let finalRequest = request;
    if (request && request.status === 'pending') {
      const currentSub = await one(
        `SELECT plan_id FROM tenant_subscriptions WHERE tenant_id = $1 AND status IN ('active', 'trial', 'past_due') ORDER BY created_at DESC LIMIT 1`,
        [req.tenantId]
      );
      if (currentSub && currentSub.plan_id === request.requested_plan_id) {
        await reconcilePendingUpgradeRequests({
          tenantId: req.tenantId,
          newPlanId: currentSub.plan_id,
          reviewerId: null,
          reason: 'Auto-reconciled: Current subscription already on requested plan'
        });
        finalRequest = await one(
          `SELECT ur.*,
                  cp.name AS current_plan_name,
                  rp.name AS requested_plan_name,
                  rp.price_monthly AS requested_plan_price,
                  rp.max_users AS requested_plan_max_users,
                  rp.max_properties AS requested_plan_max_properties,
                  u.name AS requested_by_name,
                  u.email AS requested_by_email,
                  reviewer.name AS reviewed_by_name
           FROM plan_upgrade_requests ur
           LEFT JOIN plans cp ON cp.id = ur.current_plan_id
           LEFT JOIN plans rp ON rp.id = ur.requested_plan_id
           LEFT JOIN users u ON u.id = ur.requested_by
           LEFT JOIN users reviewer ON reviewer.id = ur.reviewed_by
           WHERE ur.id = $1`,
          [request.id]
        );
      }
    }

    res.json({ request: finalRequest || null });
  })
);

export default router;
