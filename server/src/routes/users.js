import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { one, many, query } from '../db.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';
import notificationService from '../services/notificationService.js';

const router = Router();
router.use(authRequired);

// GET /api/users — list all (used for assignment dropdowns too)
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
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.title, u.avatar_url, u.commission_rate, u.active, u.created_at,
              u.tenant_id, o.name AS organization_name
       FROM users u
       LEFT JOIN organizations o ON o.id = u.tenant_id
       ${where} ORDER BY u.name`,
      vals
    );
    res.json(rows);
  })
);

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
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.title, u.avatar_url, u.commission_rate, u.active, u.created_at,
              u.tenant_id, o.name AS organization_name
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
    res.json({ ...user, performance: perf });
  })
);

// POST /api/users — create (admin only)
router.post(
  '/',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { name, email, password, phone, role, title, avatar_url, commission_rate, team_id, custom_role_id, permissions = [] } = req.body;
    if (!name || !email || !password)
      return res.status(400).json({ error: 'Name, email and password are required' });

    const tenantId = req.tenantId || req.body.tenant_id;
    if (!tenantId && !req.isSuperAdmin) {
      return res.status(400).json({ error: 'Tenant organization required' });
    }

    if (tenantId) {
      const org = await one(`
        SELECT o.max_users, p.max_users AS plan_max_users,
               (SELECT COUNT(*)::int FROM users WHERE tenant_id = o.id AND active = true) AS current_users
        FROM organizations o
        LEFT JOIN tenant_subscriptions ts ON ts.tenant_id = o.id AND ts.status IN ('active', 'trial')
        LEFT JOIN plans p ON p.id = ts.plan_id
        WHERE o.id = $1
      `, [tenantId]);
      const maxLimit = org?.max_users || org?.plan_max_users || 5;
      if (org && org.current_users >= maxLimit) {
        return res.status(403).json({
          error: `User seat limit reached (${maxLimit} seats). Please upgrade your subscription plan.`
        });
      }
    }

    const exists = await one('SELECT 1 FROM users WHERE lower(email) = lower($1)', [email]);
    if (exists) return res.status(409).json({ error: 'A user with that email already exists' });

    const hash = await bcrypt.hash(password, 10);
    const user = await one(
      `INSERT INTO users (name, email, password_hash, phone, role, title, avatar_url, commission_rate, tenant_id, team_id, custom_role_id, permissions)
       VALUES ($1,$2,$3,$4,COALESCE($5,'agent'),$6,$7,COALESCE($8,2.5),$9,$10,$11,$12)
       RETURNING id, name, email, phone, role, title, avatar_url, commission_rate, tenant_id, active, created_at`,
      [name, email, hash, phone, role, title, avatar_url, commission_rate, tenantId, team_id || null, custom_role_id || null, permissions]
    );
    await logActivity({
      userId: req.user.id,
      action: 'create',
      entityType: 'user',
      entityId: user.id,
      description: `${req.user.name} added user ${name}`,
      tenantId
    });

    // Send welcome email with login credentials
    const org = tenantId ? await one('SELECT name FROM organizations WHERE id = $1', [tenantId]) : null;
    notificationService.sendStaffWelcomeEmail({
      to: user.email,
      name: user.name,
      role: user.role,
      temporaryPassword: password,
      orgName: org?.name || 'NATSTONE HOMES'
    }).catch((err) => console.error('Staff welcome email failed:', err.message));

    res.status(201).json(user);
  })
);

// PUT /api/users/:id — update (admin only)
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

    if (req.body.password) {
      const hash = await bcrypt.hash(req.body.password, 10);
      const extra = clause ? `${clause}, password_hash = $${nextIndex}` : `password_hash = $${nextIndex}`;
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
      `UPDATE users SET ${clause} WHERE id = $${nextIndex} ${tenantScope}
       RETURNING id, name, email, phone, role, title, avatar_url, commission_rate, tenant_id, active`,
      values
    );
    if (!user) return res.status(404).json({ error: 'User not found' });
    await logActivity(req.user.id, 'update', 'user', id, `${req.user.name} updated user ${user.name}`, null, user.tenant_id);
    res.json(user);
  })
);

// DELETE /api/users/:id — deactivate (admin only)
router.delete(
  '/:id',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (Number(id) === req.user.id) return res.status(400).json({ error: 'You cannot deactivate your own account' });
    let tenantScope = '';
    if (req.tenantId) {
      tenantScope = `AND tenant_id = ${req.tenantId}`;
    }
    const deactivated = await one(`UPDATE users SET active = false WHERE id = $1 ${tenantScope} RETURNING id, name, tenant_id`, [id]);
    if (!deactivated) return res.status(404).json({ error: 'User not found' });
    await logActivity(req.user.id, 'delete', 'user', id, `${req.user.name} deactivated user ${deactivated.name}`, null, deactivated.tenant_id);
    res.json({ ok: true });
  })
);

export default router;
