import { Router } from 'express';
import { one, many, query } from '../db.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';

const router = Router();
router.use(authRequired);

const STAGES = ['new', 'qualified', 'viewing', 'negotiation', 'agreement', 'closed_won', 'closed_lost'];
const UPDATABLE = ['title', 'client_id', 'property_id', 'agent_id', 'stage', 'value', 'commission', 'expected_close', 'payment_status', 'notes'];

const DEAL_SELECT = `
  SELECT d.*, c.name AS client_name, p.title AS property_title, u.name AS agent_name
  FROM deals d
  LEFT JOIN clients c ON c.id = d.client_id
  LEFT JOIN properties p ON p.id = d.property_id
  LEFT JOIN users u ON u.id = d.agent_id`;

// GET /api/deals
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { stage, agent_id, q } = req.query;
    const conds = [];
    const vals = [];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`d.tenant_id = $${vals.length}`);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      vals.push(req.query.tenant_id);
      conds.push(`d.tenant_id = $${vals.length}`);
    }
    if (stage) { vals.push(stage); conds.push(`d.stage = $${vals.length}`); }
    if (agent_id) { vals.push(agent_id); conds.push(`d.agent_id = $${vals.length}`); }
    if (q) { vals.push(`%${q}%`); conds.push(`d.title ILIKE $${vals.length}`); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const items = await many(`${DEAL_SELECT} ${where} ORDER BY d.created_at DESC`, vals);
    res.json({ items });
  })
);

// GET /api/deals/pipeline — grouped by stage w/ totals
router.get(
  '/pipeline',
  asyncHandler(async (req, res) => {
    const vals = [];
    let where = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      where = 'WHERE d.tenant_id = $1';
    }
    const rows = await many(`${DEAL_SELECT} ${where} ORDER BY d.updated_at DESC`, vals);
    const pipeline = {};
    for (const s of STAGES) pipeline[s] = { items: [], count: 0, value: 0 };
    for (const r of rows) {
      const bucket = pipeline[r.stage] || (pipeline[r.stage] = { items: [], count: 0, value: 0 });
      bucket.items.push(r);
      bucket.count += 1;
      bucket.value += Number(r.value || 0);
    }
    res.json(pipeline);
  })
);

// GET /api/deals/:id
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const conds = ['d.id = $1'];
    const vals = [req.params.id];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`d.tenant_id = $${vals.length}`);
    }
    const deal = await one(`${DEAL_SELECT} WHERE ${conds.join(' AND ')}`, vals);
    if (!deal) return res.status(404).json({ error: 'Deal not found' });
    deal.documents = await many(`SELECT * FROM files WHERE entity_type='deal' AND entity_id=$1 ORDER BY created_at DESC`, [req.params.id]);
    deal.payments = await many('SELECT * FROM payments WHERE deal_id = $1 ORDER BY created_at DESC', [req.params.id]);
    res.json(deal);
  })
);

// POST /api/deals
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const b = req.body;
    if (!b.title) return res.status(400).json({ error: 'Title is required' });
    const tenantId = req.tenantId || b.tenant_id;
    const deal = await one(
      `INSERT INTO deals (title,client_id,property_id,agent_id,stage,value,commission,expected_close,payment_status,notes,tenant_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [
        b.title, b.client_id || null, b.property_id || null, b.agent_id || (req.user.role === 'agent' ? req.user.id : null),
        b.stage || 'new', b.value || 0, b.commission || 0, b.expected_close || null, b.payment_status || 'pending', b.notes,
        tenantId
      ]
    );
    await logActivity(req.user.id, 'create', 'deal', deal.id, `${req.user.name} created deal ${deal.title}`, null, tenantId);
    res.status(201).json(deal);
  })
);

// PUT /api/deals/:id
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
    const deal = await one(`UPDATE deals SET ${clause} WHERE id = $${nextIndex} ${tenantScope} RETURNING *`, values);
    if (!deal) return res.status(404).json({ error: 'Deal not found' });
    await logActivity(req.user.id, 'update', 'deal', deal.id, `${req.user.name} updated deal ${deal.title}`, null, deal.tenant_id);
    res.json(deal);
  })
);

// PATCH /api/deals/:id/stage — kanban move
router.patch(
  '/:id/stage',
  asyncHandler(async (req, res) => {
    const { stage } = req.body;
    if (!STAGES.includes(stage)) return res.status(400).json({ error: 'Invalid stage' });
    const vals = [stage, req.params.id];
    let tenantScope = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $3';
    }
    const deal = await one(`UPDATE deals SET stage = $1 WHERE id = $2 ${tenantScope} RETURNING *`, vals);
    if (!deal) return res.status(404).json({ error: 'Deal not found' });

    // When a deal is won, record the commission as income (once).
    if (stage === 'closed_won' && Number(deal.commission) > 0) {
      const existing = await one(
        `SELECT 1 FROM transactions WHERE deal_id = $1 AND category = 'Commission'`,
        [deal.id]
      );
      if (!existing) {
        await query(
          `INSERT INTO transactions (kind, category, amount, description, deal_id, property_id, agent_id, created_by, tenant_id)
           VALUES ('income','Commission',$1,$2,$3,$4,$5,$6,$7)`,
          [deal.commission, `Commission — ${deal.title}`, deal.id, deal.property_id, deal.agent_id, req.user.id, deal.tenant_id]
        );
      }
    }
    await logActivity(req.user.id, 'update', 'deal', deal.id, `${req.user.name} moved deal ${deal.title} to ${stage}`, null, deal.tenant_id);
    res.json(deal);
  })
);

// DELETE /api/deals/:id
router.delete(
  '/:id',
  requireRole('admin', 'manager'),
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
