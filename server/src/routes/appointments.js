import { Router } from 'express';
import { one, many, query } from '../db.js';
import { authRequired, requirePermission } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';
import { validateTenantForeignKeys } from '../util/tenantGuard.js';
import { isPrivilegedRole, assertCanReassignAgent } from '../util/roleGuard.js';

const router = Router();
router.use(authRequired);

const STATUSES = ['scheduled', 'confirmed', 'completed', 'cancelled', 'no_show'];
const UPDATABLE = ['title', 'client_id', 'property_id', 'vehicle_id', 'agent_id', 'starts_at', 'ends_at', 'location', 'type', 'status', 'notes'];

const SELECT = `
  SELECT a.*, c.name AS client_name, c.phone AS client_phone, c.email AS client_email,
         p.title AS property_title, u.name AS agent_name,
         v.stock_no AS vehicle_stock_no, v.year AS vehicle_year, vm.name AS vehicle_make, vmd.name AS vehicle_model, v.slug AS vehicle_slug
  FROM appointments a
  LEFT JOIN clients c ON c.id = a.client_id
  LEFT JOIN properties p ON p.id = a.property_id
  LEFT JOIN vehicles v ON v.id = a.vehicle_id
  LEFT JOIN vehicle_makes vm ON vm.id = v.make_id
  LEFT JOIN vehicle_models vmd ON vmd.id = v.model_id
  LEFT JOIN users u ON u.id = a.agent_id`;

// GET /api/appointments?from=&to=&agent_id=&status=&type=
router.get(
  '/',
  requirePermission('appointments:read'),
  asyncHandler(async (req, res) => {
    const { from, to, agent_id, status, type } = req.query;
    const conds = [];
    const vals = [];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`a.tenant_id = $${vals.length}`);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      vals.push(req.query.tenant_id);
      conds.push(`a.tenant_id = $${vals.length}`);
    }
    if (from) { vals.push(from); conds.push(`a.starts_at >= $${vals.length}`); }
    if (to) { vals.push(to); conds.push(`a.starts_at <= $${vals.length}`); }
    if (agent_id) { vals.push(agent_id); conds.push(`a.agent_id = $${vals.length}`); }
    if (status) { vals.push(status); conds.push(`a.status = $${vals.length}`); }
    if (type) { vals.push(type); conds.push(`a.type = $${vals.length}`); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const items = await many(`${SELECT} ${where} ORDER BY a.starts_at`, vals);
    res.json({ items });
  })
);

// POST /api/appointments
router.post(
  '/',
  requirePermission('appointments:write'),
  asyncHandler(async (req, res) => {
    const b = req.body;
    if (!b.title || !b.starts_at) return res.status(400).json({ error: 'Title and start time are required' });
    const tenantId = req.tenantId || b.tenant_id;

    // Operational roles cannot schedule appointments on behalf of other agents
    let agentId = b.agent_id;
    if (!isPrivilegedRole(req.user)) {
      if (b.agent_id && Number(b.agent_id) !== Number(req.user.id)) {
        return res.status(403).json({ error: 'Agents cannot schedule appointments for another agent' });
      }
      agentId = req.user.id;
    } else {
      agentId = b.agent_id || req.user.id;
    }

    await validateTenantForeignKeys({
      client_id: ['client', b.client_id],
      property_id: ['property', b.property_id],
      agent_id: ['agent', agentId]
    }, tenantId);

    const appt = await one(
      `INSERT INTO appointments (title,client_id,property_id,vehicle_id,agent_id,starts_at,ends_at,location,type,status,notes,tenant_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [
        b.title, b.client_id || null, b.property_id || null, b.vehicle_id || null, agentId, b.starts_at,
        b.ends_at || null, b.location, b.type || 'viewing', b.status || 'scheduled', b.notes,
        tenantId
      ]
    );
    await logActivity(req.user.id, 'create', 'appointment', appt.id, `${req.user.name} scheduled "${appt.title}"`, null, tenantId);
    res.status(201).json(appt);
  })
);

// PUT /api/appointments/:id
router.put(
  '/:id',
  requirePermission('appointments:write'),
  asyncHandler(async (req, res) => {
    const existing = await one('SELECT id, agent_id, tenant_id FROM appointments WHERE id = $1', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Appointment not found' });
    if (req.tenantId && existing.tenant_id !== req.tenantId) {
      return res.status(404).json({ error: 'Appointment not found' });
    }

    // Role hierarchy: agents cannot reassign appointments to other agents
    assertCanReassignAgent({
      caller: req.user,
      currentAgentId: existing.agent_id,
      newAgentId: req.body.agent_id,
      entityName: 'appointment'
    });

    if (req.body.client_id !== undefined || req.body.property_id !== undefined || req.body.agent_id !== undefined) {
      await validateTenantForeignKeys({
        client_id: ['client', req.body.client_id],
        property_id: ['property', req.body.property_id],
        agent_id: ['agent', req.body.agent_id]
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
    const appt = await one(`UPDATE appointments SET ${clause} WHERE id = $${nextIndex} ${tenantScope} RETURNING *`, values);
    if (!appt) return res.status(404).json({ error: 'Appointment not found' });
    res.json(appt);
  })
);

// PATCH /api/appointments/:id/status
router.patch(
  '/:id/status',
  requirePermission('appointments:write'),
  asyncHandler(async (req, res) => {
    const { status } = req.body;
    if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status' });
    const vals = [status, req.params.id];
    let tenantScope = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $3';
    }
    const appt = await one(`UPDATE appointments SET status = $1 WHERE id = $2 ${tenantScope} RETURNING *`, vals);
    if (!appt) return res.status(404).json({ error: 'Appointment not found' });
    res.json(appt);
  })
);

// DELETE /api/appointments/:id
router.delete(
  '/:id',
  requirePermission('appointments:delete'),
  asyncHandler(async (req, res) => {
    const vals = [req.params.id];
    let tenantScope = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $2';
    }
    await query(`DELETE FROM appointments WHERE id = $1 ${tenantScope}`, vals);
    res.json({ ok: true });
  })
);

export default router;
