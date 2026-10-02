import { Router } from 'express';
import { one, many, query } from '../db.js';
import { authRequired, requirePermission } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';
import { validateTenantForeignKeys } from '../util/tenantGuard.js';

const router = Router();
router.use(authRequired);

const UPDATABLE = ['property_id', 'tenant_client_id', 'title', 'problem', 'priority', 'assigned_to', 'cost', 'status', 'completed_at', 'notes'];

const SELECT = `
  SELECT m.*, p.title AS property_title, c.name AS tenant_name, u.name AS assignee_name
  FROM maintenance m
  LEFT JOIN properties p ON p.id = m.property_id
  LEFT JOIN clients c ON c.id = m.tenant_client_id
  LEFT JOIN users u ON u.id = m.assigned_to`;

router.get(
  '/',
  requirePermission('maintenance:read'),
  asyncHandler(async (req, res) => {
    const { status } = req.query;
    const conds = [];
    const vals = [];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`m.tenant_id = $${vals.length}`);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      vals.push(req.query.tenant_id);
      conds.push(`m.tenant_id = $${vals.length}`);
    }
    if (status) { vals.push(status); conds.push(`m.status = $${vals.length}`); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const items = await many(`${SELECT} ${where} ORDER BY m.created_at DESC`, vals);
    res.json({ items });
  })
);

router.post(
  '/',
  requirePermission('maintenance:write'),
  asyncHandler(async (req, res) => {
    const b = req.body;
    if (!b.title) return res.status(400).json({ error: 'Title is required' });
    const tenantId = req.tenantId || b.tenant_id;

    await validateTenantForeignKeys({
      property_id: ['property', b.property_id],
      tenant_client_id: ['client', b.tenant_client_id],
      assigned_to: ['agent', b.assigned_to]
    }, tenantId);

    const row = await one(
      `INSERT INTO maintenance (property_id, tenant_client_id, title, problem, priority, assigned_to, cost, status, notes, tenant_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [b.property_id || null, b.tenant_client_id || null, b.title, b.problem, b.priority || 'medium', b.assigned_to || null, b.cost || 0, b.status || 'reported', b.notes, tenantId]
    );
    await logActivity(req.user.id, 'create', 'maintenance', row.id, `${req.user.name} logged a maintenance request`, null, tenantId);
    res.status(201).json(row);
  })
);

router.put(
  '/:id',
  requirePermission('maintenance:write'),
  asyncHandler(async (req, res) => {
    if (req.body.property_id !== undefined || req.body.tenant_client_id !== undefined || req.body.assigned_to !== undefined) {
      await validateTenantForeignKeys({
        property_id: ['property', req.body.property_id],
        tenant_client_id: ['client', req.body.tenant_client_id],
        assigned_to: ['agent', req.body.assigned_to]
      }, req.tenantId);
    }

    const { clause, values, nextIndex } = buildUpdate(req.body, UPDATABLE);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });
    values.push(req.params.id);
    let tenantScope = '';
    if (req.tenantId) {
      values.push(req.tenantId);
      tenantScope = `AND tenant_id = $${nextIndex + 1}`;
    }
    const row = await one(`UPDATE maintenance SET ${clause} WHERE id = $${nextIndex} ${tenantScope} RETURNING *`, values);
    if (!row) return res.status(404).json({ error: 'Request not found' });
    res.json(row);
  })
);

router.delete(
  '/:id',
  requirePermission('maintenance:delete'),
  asyncHandler(async (req, res) => {
    const vals = [req.params.id];
    let tenantScope = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $2';
    }
    await query(`DELETE FROM maintenance WHERE id = $1 ${tenantScope}`, vals);
    res.json({ ok: true });
  })
);

export default router;
