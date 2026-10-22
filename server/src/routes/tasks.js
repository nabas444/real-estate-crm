import { Router } from 'express';
import { one, many, query } from '../db.js';
import { authRequired, requirePermission } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';
import { verifyTenantOwnership } from '../util/tenantGuard.js';
import { isPrivilegedRole, assertCanReassignAgent } from '../util/roleGuard.js';

const router = Router();
router.use(authRequired);

const UPDATABLE = ['title', 'description', 'type', 'related_type', 'related_id', 'assigned_to', 'priority', 'status', 'due_date', 'reminder_at'];

// GET /api/tasks?scope=today|upcoming|overdue|completed&assigned_to=&priority=
router.get(
  '/',
  requirePermission('tasks:read'),
  asyncHandler(async (req, res) => {
    const { scope, assigned_to, priority, related_type, related_id } = req.query;
    const conds = [];
    const vals = [];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`t.tenant_id = $${vals.length}`);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      vals.push(req.query.tenant_id);
      conds.push(`t.tenant_id = $${vals.length}`);
    }
    if (assigned_to) { vals.push(assigned_to); conds.push(`t.assigned_to = $${vals.length}`); }
    if (priority) { vals.push(priority); conds.push(`t.priority = $${vals.length}`); }
    if (related_type) { vals.push(related_type); conds.push(`t.related_type = $${vals.length}`); }
    if (related_id) { vals.push(related_id); conds.push(`t.related_id = $${vals.length}`); }

    if (scope === 'today') conds.push(`t.status = 'pending' AND t.due_date::date = CURRENT_DATE`);
    else if (scope === 'upcoming') conds.push(`t.status = 'pending' AND t.due_date > now()`);
    else if (scope === 'overdue') conds.push(`t.status = 'pending' AND t.due_date < now()`);
    else if (scope === 'completed') conds.push(`t.status = 'completed'`);

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const items = await many(
      `SELECT t.*, u.name AS assignee_name FROM tasks t
       LEFT JOIN users u ON u.id = t.assigned_to
       ${where} ORDER BY t.status, t.due_date NULLS LAST, t.priority DESC`,
      vals
    );
    res.json({ items });
  })
);

// POST /api/tasks
router.post(
  '/',
  requirePermission('tasks:write'),
  asyncHandler(async (req, res) => {
    const b = req.body;
    if (!b.title) return res.status(400).json({ error: 'Title is required' });
    const tenantId = req.tenantId || b.tenant_id;

    // Operational roles (e.g. agents) cannot assign tasks to other team members
    let assignedTo = b.assigned_to;
    if (!isPrivilegedRole(req.user)) {
      if (b.assigned_to && Number(b.assigned_to) !== Number(req.user.id)) {
        return res.status(403).json({ error: 'Agents cannot assign tasks to other team members' });
      }
      assignedTo = b.assigned_to || req.user.id;
    } else {
      assignedTo = b.assigned_to || req.user.id;
    }

    if (assignedTo) {
      await verifyTenantOwnership('agent', assignedTo, tenantId, { fieldName: 'assigned_to' });
    }
    if (b.related_id && b.related_type) {
      const type = b.related_type === 'deal' ? 'deal' : b.related_type === 'lead' ? 'lead' : b.related_type === 'client' ? 'client' : b.related_type === 'property' ? 'property' : null;
      if (type) {
        await verifyTenantOwnership(type, b.related_id, tenantId, { fieldName: 'related_id' });
      }
    }

    const task = await one(
      `INSERT INTO tasks (title,description,type,related_type,related_id,assigned_to,priority,due_date,reminder_at,tenant_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [
        b.title, b.description, b.type || 'follow_up', b.related_type || null, b.related_id || null,
        assignedTo, b.priority || 'medium', b.due_date || null, b.reminder_at || null,
        tenantId
      ]
    );
    await logActivity(req.user.id, 'create', 'task', task.id, `${req.user.name} created task "${task.title}"`, null, tenantId);
    res.status(201).json(task);
  })
);

// PUT /api/tasks/:id
router.put(
  '/:id',
  requirePermission('tasks:write'),
  asyncHandler(async (req, res) => {
    const existing = await one('SELECT id, assigned_to, tenant_id FROM tasks WHERE id = $1', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Task not found' });
    if (req.tenantId && existing.tenant_id !== req.tenantId) {
      return res.status(404).json({ error: 'Task not found' });
    }

    // Role hierarchy: agents and subordinate roles cannot override admin-assigned task assignee
    assertCanReassignAgent({
      caller: req.user,
      currentAgentId: existing.assigned_to,
      newAgentId: req.body.assigned_to,
      entityName: 'task'
    });

    if (req.body.assigned_to !== undefined && req.body.assigned_to !== null) {
      await verifyTenantOwnership('agent', req.body.assigned_to, req.tenantId, { fieldName: 'assigned_to' });
    }
    if (req.body.related_id !== undefined && req.body.related_id !== null) {
      let rType = req.body.related_type;
      if (!rType) {
        rType = existing.related_type;
      }
      const type = rType === 'deal' ? 'deal' : rType === 'lead' ? 'lead' : rType === 'client' ? 'client' : rType === 'property' ? 'property' : null;
      if (type) {
        await verifyTenantOwnership(type, req.body.related_id, req.tenantId, { fieldName: 'related_id' });
      }
    }

    const { clause, values, nextIndex } = buildUpdate(req.body, UPDATABLE);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });
    values.push(req.params.id);
    let tenantScope = '';
    if (req.tenantId) {
      values.push(req.tenantId);
      tenantScope = `AND tenant_id = $${nextIndex + 1}`;
    }
    const task = await one(`UPDATE tasks SET ${clause} WHERE id = $${nextIndex} ${tenantScope} RETURNING *`, values);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json(task);
  })
);

// PATCH /api/tasks/:id/complete — toggle completion
router.patch(
  '/:id/complete',
  requirePermission('tasks:write'),
  asyncHandler(async (req, res) => {
    const vals = [req.params.id];
    let tenantScope = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $2';
    }
    const current = await one(`SELECT status, tenant_id FROM tasks WHERE id = $1 ${tenantScope}`, vals);
    if (!current) return res.status(404).json({ error: 'Task not found' });
    const done = current.status !== 'completed';
    const task = await one(
      `UPDATE tasks SET status = $1, completed_at = $2 WHERE id = $3 RETURNING *`,
      [done ? 'completed' : 'pending', done ? new Date() : null, req.params.id]
    );
    res.json(task);
  })
);

// DELETE /api/tasks/:id
router.delete(
  '/:id',
  requirePermission('tasks:delete'),
  asyncHandler(async (req, res) => {
    const vals = [req.params.id];
    let tenantScope = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $2';
    }
    await query(`DELETE FROM tasks WHERE id = $1 ${tenantScope}`, vals);
    res.json({ ok: true });
  })
);

export default router;
