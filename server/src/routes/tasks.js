import { Router } from 'express';
import { one, many, query } from '../db.js';
import { authRequired } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';

const router = Router();
router.use(authRequired);

const UPDATABLE = ['title', 'description', 'type', 'related_type', 'related_id', 'assigned_to', 'priority', 'status', 'due_date', 'reminder_at'];

// GET /api/tasks?scope=today|upcoming|overdue|completed&assigned_to=&priority=
router.get(
  '/',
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
  asyncHandler(async (req, res) => {
    const b = req.body;
    if (!b.title) return res.status(400).json({ error: 'Title is required' });
    const tenantId = req.tenantId || b.tenant_id;
    const task = await one(
      `INSERT INTO tasks (title,description,type,related_type,related_id,assigned_to,priority,due_date,reminder_at,tenant_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [
        b.title, b.description, b.type || 'follow_up', b.related_type || null, b.related_id || null,
        b.assigned_to || req.user.id, b.priority || 'medium', b.due_date || null, b.reminder_at || null,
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
  asyncHandler(async (req, res) => {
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
