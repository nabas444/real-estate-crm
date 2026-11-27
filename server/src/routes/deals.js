import { Router } from 'express';
import { one, many, query, withTransaction } from '../db.js';
import { authRequired, requirePermission, hasPermission } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';
import { validateTenantForeignKeys } from '../util/tenantGuard.js';
import { isPrivilegedRole, assertCanReassignAgent } from '../util/roleGuard.js';

const router = Router();
router.use(authRequired);

const STAGES = ['new', 'qualified', 'viewing', 'negotiation', 'agreement', 'closed_won', 'closed_lost'];
const UPDATABLE = ['title', 'client_id', 'property_id', 'vehicle_id', 'pipeline', 'agent_id', 'stage', 'value', 'commission', 'expected_close', 'payment_status', 'notes'];

const DEAL_SELECT = `
  SELECT d.*, c.name AS client_name, p.title AS property_title, u.name AS agent_name,
         v.stock_no AS vehicle_stock_no, v.year AS vehicle_year, v.make_name AS vehicle_make, v.model_name AS vehicle_model
  FROM deals d
  LEFT JOIN clients c ON c.id = d.client_id
  LEFT JOIN properties p ON p.id = d.property_id
  LEFT JOIN vehicles v ON v.id = d.vehicle_id
  LEFT JOIN users u ON u.id = d.agent_id`;

// GET /api/deals
router.get(
  '/',
  requirePermission('deals:read'),
  asyncHandler(async (req, res) => {
    const { stage, agent_id, pipeline: pipelineFilter } = req.query;
    const conds = [];
    const vals = [];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`d.tenant_id = $${vals.length}`);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      vals.push(req.query.tenant_id);
      conds.push(`d.tenant_id = $${vals.length}`);
    }
    if (pipelineFilter) {
      vals.push(pipelineFilter);
      conds.push(`d.pipeline = $${vals.length}`);
    }
    if (!isPrivilegedRole(req.user) && !hasPermission(req.user, 'deals:view_all') && req.user.role === 'agent') {
      vals.push(req.user.id);
      conds.push(`d.agent_id = $${vals.length}`);
    }
    if (stage) {
      vals.push(stage);
      conds.push(`d.stage = $${vals.length}`);
    }
    if (!isPrivilegedRole(req.user) && !hasPermission(req.user, 'deals:view_all') && req.user.role === 'agent') {
      vals.push(req.user.id);
      conds.push(`d.agent_id = $${vals.length}`);
    } else if (agent_id) {
      vals.push(agent_id);
      conds.push(`d.agent_id = $${vals.length}`);
    }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const items = await many(`${DEAL_SELECT} ${where} ORDER BY d.created_at DESC`, vals);

    // Summary counts per stage for the kanban header
    const tenantFilter = req.tenantId ? `WHERE tenant_id = ${req.tenantId}` : (req.isSuperAdmin && req.query.tenant_id ? `WHERE tenant_id = ${parseInt(req.query.tenant_id, 10)}` : '');
    const counts = await many(
      `SELECT stage, COUNT(*)::int AS count, COALESCE(SUM(value), 0)::numeric AS value
       FROM deals ${tenantFilter} GROUP BY stage`
    );
    const pipeline = {};
    for (const s of STAGES) {
      pipeline[s] = { count: 0, value: 0 };
    }
    for (const c of counts) {
      pipeline[c.stage] = { count: c.count, value: Number(c.value) };
    }

    res.json({ items, pipeline });
  })
);

// GET /api/deals/pipeline — grouped by stage with count and value for Kanban
router.get(
  '/pipeline',
  requirePermission('deals:read'),
  asyncHandler(async (req, res) => {
    const conds = [];
    const vals = [];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`d.tenant_id = $${vals.length}`);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      vals.push(req.query.tenant_id);
      conds.push(`d.tenant_id = $${vals.length}`);
    }
    if (!isPrivilegedRole(req.user) && !hasPermission(req.user, 'deals:view_all') && req.user.role === 'agent') {
      vals.push(req.user.id);
      conds.push(`d.agent_id = $${vals.length}`);
    }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const allDeals = await many(`${DEAL_SELECT} ${where} ORDER BY d.created_at DESC`, vals);

    const pipeline = {};
    for (const s of STAGES) {
      pipeline[s] = { items: [], count: 0, value: 0 };
    }
    for (const d of allDeals) {
      if (pipeline[d.stage]) {
        pipeline[d.stage].items.push(d);
        pipeline[d.stage].count += 1;
        pipeline[d.stage].value += Number(d.value || 0);
      }
    }
    res.json(pipeline);
  })
);

// GET /api/deals/:id
router.get(
  '/:id',
  requirePermission('deals:read'),
  asyncHandler(async (req, res) => {
    const conds = ['d.id = $1'];
    const vals = [req.params.id];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`d.tenant_id = $${vals.length}`);
    }
    const deal = await one(`${DEAL_SELECT} WHERE ${conds.join(' AND ')}`, vals);
    if (!deal) return res.status(404).json({ error: 'Deal not found' });
    if (!isPrivilegedRole(req.user) && !hasPermission(req.user, 'deals:view_all') && req.user.role === 'agent') {
      if (deal.agent_id && Number(deal.agent_id) !== Number(req.user.id)) {
        return res.status(404).json({ error: 'Deal not found' });
      }
    }
    deal.documents = await many(`SELECT * FROM files WHERE entity_type='deal' AND entity_id=$1 AND (tenant_id = $2 OR tenant_id IS NULL) ORDER BY created_at DESC`, [req.params.id, deal.tenant_id]);
    deal.payments = await many('SELECT * FROM payments WHERE deal_id = $1 ORDER BY created_at DESC', [req.params.id]);
    res.json(deal);
  })
);

// POST /api/deals
router.post(
  '/',
  requirePermission('deals:write'),
  asyncHandler(async (req, res) => {
    const b = req.body;
    if (!b.title) return res.status(400).json({ error: 'Title is required' });
    const tenantId = req.tenantId || b.tenant_id;
    const stage = b.stage || 'new';

    // Operational roles (e.g. agents) cannot assign deals to other agents
    let agentId = b.agent_id;
    if (!isPrivilegedRole(req.user)) {
      if (b.agent_id && Number(b.agent_id) !== Number(req.user.id)) {
        return res.status(403).json({ error: 'Agents cannot create deals assigned to another agent' });
      }
      agentId = req.user.role === 'agent' ? req.user.id : (b.agent_id || null);
    } else {
      agentId = b.agent_id || null;
    }

    await validateTenantForeignKeys({
      client_id: ['client', b.client_id],
      property_id: ['property', b.property_id],
      agent_id: ['agent', agentId]
    }, tenantId);

    const deal = await withTransaction(async (client) => {
      const result = await client.query(
        `INSERT INTO deals (title,client_id,property_id,vehicle_id,pipeline,agent_id,stage,value,commission,expected_close,payment_status,notes,tenant_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
        [
          b.title, b.client_id || null, b.property_id || null, b.vehicle_id || null, b.pipeline || 'property', agentId,
          stage, b.value || 0, b.commission || 0, b.expected_close || null, b.payment_status || 'pending', b.notes,
          tenantId
        ]
      );
      const newDeal = result.rows[0];

      if (stage === 'closed_won' && Number(newDeal.commission) > 0) {
        await client.query(
          `INSERT INTO transactions (kind, category, amount, description, deal_id, property_id, agent_id, created_by, tenant_id)
           VALUES ('income','Commission',$1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (deal_id) WHERE category = 'Commission' AND deal_id IS NOT NULL DO NOTHING`,
          [newDeal.commission, `Commission — ${newDeal.title}`, newDeal.id, newDeal.property_id, newDeal.agent_id, req.user.id, tenantId]
        );
      }
      return newDeal;
    });

    await logActivity({
      userId: req.user.id,
      action: 'create',
      entityType: 'deal',
      entityId: deal.id,
      description: `${req.user.name} created deal ${deal.title}`,
      tenantId
    });
    res.status(201).json(deal);
  })
);

// PUT /api/deals/:id
router.put(
  '/:id',
  requirePermission('deals:write'),
  asyncHandler(async (req, res) => {
    const { clause, values, nextIndex } = buildUpdate(req.body, UPDATABLE);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });

    await validateTenantForeignKeys({
      client_id: ['client', req.body.client_id],
      property_id: ['property', req.body.property_id],
      agent_id: ['agent', req.body.agent_id]
    }, req.tenantId);

    const deal = await withTransaction(async (client) => {
      const lockVals = [req.params.id];
      let tenantScope = '';
      if (req.tenantId) {
        lockVals.push(req.tenantId);
        tenantScope = 'AND tenant_id = $2';
      }
      const existingRes = await client.query(`SELECT * FROM deals WHERE id = $1 ${tenantScope} FOR UPDATE`, lockVals);
      const existing = existingRes.rows[0];
      if (!existing) return null;

      // Role hierarchy: agents cannot reassign deals to other agents
      assertCanReassignAgent({
        caller: req.user,
        currentAgentId: existing.agent_id,
        newAgentId: req.body.agent_id,
        entityName: 'deal'
      });

      // Role hierarchy: commission and payment_status cannot be overridden by unauthorized roles
      if (!isPrivilegedRole(req.user) && req.user.role !== 'accountant') {
        if (req.body.commission !== undefined && Number(req.body.commission) !== Number(existing.commission)) {
          const err = new Error('Only administrators, managers, or accountants can modify deal commission');
          err.status = 403;
          throw err;
        }
        if (req.body.payment_status !== undefined && req.body.payment_status !== existing.payment_status) {
          const err = new Error('Only administrators or accountants can update deal payment status');
          err.status = 403;
          throw err;
        }
      }

      const updateVals = [...values, req.params.id];
      let updateScope = '';
      if (req.tenantId) {
        updateVals.push(req.tenantId);
        updateScope = `AND tenant_id = $${nextIndex + 1}`;
      }
      const updateRes = await client.query(
        `UPDATE deals SET ${clause}, updated_at = now() WHERE id = $${nextIndex} ${updateScope} RETURNING *`,
        updateVals
      );
      const updatedDeal = updateRes.rows[0];

      if (updatedDeal.stage === 'closed_won' && Number(updatedDeal.commission) > 0) {
        await client.query(
          `INSERT INTO transactions (kind, category, amount, description, deal_id, property_id, agent_id, created_by, tenant_id)
           VALUES ('income','Commission',$1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (deal_id) WHERE category = 'Commission' AND deal_id IS NOT NULL DO NOTHING`,
          [updatedDeal.commission, `Commission — ${updatedDeal.title}`, updatedDeal.id, updatedDeal.property_id, updatedDeal.agent_id, req.user.id, updatedDeal.tenant_id]
        );
      }
      return updatedDeal;
    });

    if (!deal) return res.status(404).json({ error: 'Deal not found' });
    if (!isPrivilegedRole(req.user) && !hasPermission(req.user, 'deals:view_all') && req.user.role === 'agent') {
      if (deal.agent_id && Number(deal.agent_id) !== Number(req.user.id)) {
        return res.status(404).json({ error: 'Deal not found' });
      }
    }
    await logActivity({
      userId: req.user.id,
      action: 'update',
      entityType: 'deal',
      entityId: deal.id,
      description: `${req.user.name} updated deal ${deal.title}`,
      tenantId: deal.tenant_id
    });
    res.json(deal);
  })
);

// PATCH /api/deals/:id/stage — kanban move
router.patch(
  '/:id/stage',
  requirePermission('deals:write'),
  asyncHandler(async (req, res) => {
    const { stage } = req.body;
    if (!STAGES.includes(stage)) return res.status(400).json({ error: 'Invalid stage' });

    const deal = await withTransaction(async (client) => {
      // 1. Row-level lock to eliminate concurrency race condition (TOCTOU)
      const lockVals = [req.params.id];
      let tenantScope = '';
      if (req.tenantId) {
        lockVals.push(req.tenantId);
        tenantScope = 'AND tenant_id = $2';
      }
      const existingRes = await client.query(
        `SELECT * FROM deals WHERE id = $1 ${tenantScope} FOR UPDATE`,
        lockVals
      );
      const existing = existingRes.rows[0];
      if (!existing) return null;

      // 2. Atomic stage update
      const updateRes = await client.query(
        `UPDATE deals SET stage = $1, updated_at = now() WHERE id = $2 RETURNING *`,
        [stage, existing.id]
      );
      const updatedDeal = updateRes.rows[0];

      // 3. When a deal is won, record the commission as income atomically (with conflict protection)
      if (stage === 'closed_won' && Number(updatedDeal.commission) > 0) {
        await client.query(
          `INSERT INTO transactions (kind, category, amount, description, deal_id, property_id, agent_id, created_by, tenant_id)
           VALUES ('income','Commission',$1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (deal_id) WHERE category = 'Commission' AND deal_id IS NOT NULL DO NOTHING`,
          [updatedDeal.commission, `Commission — ${updatedDeal.title}`, updatedDeal.id, updatedDeal.property_id, updatedDeal.agent_id, req.user.id, updatedDeal.tenant_id]
        );
      }

      return updatedDeal;
    });

    if (!deal) return res.status(404).json({ error: 'Deal not found' });
    if (!isPrivilegedRole(req.user) && !hasPermission(req.user, 'deals:view_all') && req.user.role === 'agent') {
      if (deal.agent_id && Number(deal.agent_id) !== Number(req.user.id)) {
        return res.status(404).json({ error: 'Deal not found' });
      }
    }
    await logActivity({
      userId: req.user.id,
      action: 'update',
      entityType: 'deal',
      entityId: deal.id,
      description: `${req.user.name} moved deal ${deal.title} to ${stage}`,
      tenantId: deal.tenant_id
    });
    res.json(deal);
  })
);

// DELETE /api/deals/:id
router.delete(
  '/:id',
  requirePermission('deals:delete'),
  asyncHandler(async (req, res) => {
    const vals = [req.params.id];
    let tenantScope = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $2';
    }
    const deleted = await one(`DELETE FROM deals WHERE id = $1 ${tenantScope} RETURNING id, title, tenant_id`, vals);
    if (!deleted) return res.status(404).json({ error: 'Deal not found or unauthorized' });
    await logActivity(req.user.id, 'delete', 'deal', req.params.id, `${req.user.name} deleted a deal`, null, deleted.tenant_id);
    res.json({ ok: true });
  })
);

export default router;
