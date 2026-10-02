import { Router } from 'express';
import { one, many, query } from '../db.js';
import { authRequired, requirePermission } from '../middleware/auth.js';
import { requireFeature } from '../middleware/planLimits.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';
import { validateTenantForeignKeys } from '../util/tenantGuard.js';

const router = Router();
router.use(authRequired);
router.use(requireFeature('finance.all'));

// ── Transactions ────────────────────────────────────────────────────────────
router.get(
  '/transactions',
  requirePermission('transactions:read'),
  asyncHandler(async (req, res) => {
    const { kind, category, from, to } = req.query;
    const conds = [];
    const vals = [];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`t.tenant_id = $${vals.length}`);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      vals.push(req.query.tenant_id);
      conds.push(`t.tenant_id = $${vals.length}`);
    }
    if (kind) { vals.push(kind); conds.push(`t.kind = $${vals.length}`); }
    if (category) { vals.push(category); conds.push(`t.category = $${vals.length}`); }
    if (from) { vals.push(from); conds.push(`t.date >= $${vals.length}`); }
    if (to) { vals.push(to); conds.push(`t.date <= $${vals.length}`); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const items = await many(
      `SELECT t.*, u.name AS agent_name, p.title AS property_title FROM transactions t
       LEFT JOIN users u ON u.id = t.agent_id
       LEFT JOIN properties p ON p.id = t.property_id
       ${where} ORDER BY t.date DESC, t.id DESC`,
      vals
    );
    res.json({ items });
  })
);

router.post(
  '/transactions',
  requirePermission('transactions:write'),
  asyncHandler(async (req, res) => {
    const b = req.body;
    if (!b.kind || !b.category) return res.status(400).json({ error: 'kind and category are required' });
    const tenantId = req.tenantId || b.tenant_id;

    await validateTenantForeignKeys({
      deal_id: ['deal', b.deal_id],
      property_id: ['property', b.property_id],
      agent_id: ['agent', b.agent_id]
    }, tenantId);

    const tx = await one(
      `INSERT INTO transactions (kind, category, amount, currency, date, description, deal_id, property_id, agent_id, created_by, tenant_id)
       VALUES ($1,$2,$3,$4,COALESCE($5, CURRENT_DATE),$6,$7,$8,$9,$10,$11) RETURNING *`,
      [b.kind, b.category, b.amount || 0, b.currency || 'ETB', b.date || null, b.description, b.deal_id || null, b.property_id || null, b.agent_id || null, req.user.id, tenantId]
    );
    await logActivity(req.user.id, 'create', 'transaction', tx.id, `${req.user.name} recorded ${b.kind} of ${b.amount} ${b.currency || 'ETB'}`, null, tenantId);
    res.status(201).json(tx);
  })
);

router.put(
  '/transactions/:id',
  requirePermission('transactions:write'),
  asyncHandler(async (req, res) => {
    if (req.body.deal_id !== undefined || req.body.property_id !== undefined || req.body.agent_id !== undefined) {
      await validateTenantForeignKeys({
        deal_id: ['deal', req.body.deal_id],
        property_id: ['property', req.body.property_id],
        agent_id: ['agent', req.body.agent_id]
      }, req.tenantId);
    }

    const { clause, values, nextIndex } = buildUpdate(req.body, ['kind', 'category', 'amount', 'currency', 'date', 'description', 'deal_id', 'property_id', 'agent_id']);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });
    values.push(req.params.id);
    let tenantScope = '';
    if (req.tenantId) {
      values.push(req.tenantId);
      tenantScope = `AND tenant_id = $${nextIndex + 1}`;
    }
    const tx = await one(`UPDATE transactions SET ${clause} WHERE id = $${nextIndex} ${tenantScope} RETURNING *`, values);
    if (!tx) return res.status(404).json({ error: 'Transaction not found' });
    res.json(tx);
  })
);

router.delete(
  '/transactions/:id',
  requirePermission('transactions:delete'),
  asyncHandler(async (req, res) => {
    const vals = [req.params.id];
    let tenantScope = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $2';
    }
    await query(`DELETE FROM transactions WHERE id = $1 ${tenantScope}`, vals);
    res.json({ ok: true });
  })
);

// ── Payments ─────────────────────────────────────────────────────────────────
router.get(
  '/payments',
  requirePermission('transactions:read'),
  asyncHandler(async (req, res) => {
    const { status } = req.query;
    const conds = [];
    const vals = [];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`pm.tenant_id = $${vals.length}`);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      vals.push(req.query.tenant_id);
      conds.push(`pm.tenant_id = $${vals.length}`);
    }
    if (status) { vals.push(status); conds.push(`pm.status = $${vals.length}`); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const items = await many(
      `SELECT pm.*, c.name AS client_name, p.title AS property_title FROM payments pm
       LEFT JOIN clients c ON c.id = pm.client_id
       LEFT JOIN properties p ON p.id = pm.property_id
       ${where} ORDER BY COALESCE(pm.due_date, pm.created_at::date) DESC`,
      vals
    );
    res.json({ items });
  })
);

router.post(
  '/payments',
  requirePermission('transactions:write'),
  asyncHandler(async (req, res) => {
    const b = req.body;
    const tenantId = req.tenantId || b.tenant_id;

    await validateTenantForeignKeys({
      client_id: ['client', b.client_id],
      property_id: ['property', b.property_id],
      deal_id: ['deal', b.deal_id]
    }, tenantId);

    const pm = await one(
      `INSERT INTO payments (client_id, property_id, deal_id, amount, method, due_date, paid_at, status, reference, notes, tenant_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [b.client_id || null, b.property_id || null, b.deal_id || null, b.amount || 0, b.method || 'bank_transfer',
       b.due_date || null, b.paid_at || null, b.status || 'pending', b.reference, b.notes, tenantId]
    );
    await logActivity(req.user.id, 'create', 'payment', pm.id, `${req.user.name} recorded a payment of ${b.amount}`, null, tenantId);
    res.status(201).json(pm);
  })
);

router.put(
  '/payments/:id',
  requirePermission('transactions:write'),
  asyncHandler(async (req, res) => {
    if (req.body.client_id !== undefined || req.body.property_id !== undefined || req.body.deal_id !== undefined) {
      await validateTenantForeignKeys({
        client_id: ['client', req.body.client_id],
        property_id: ['property', req.body.property_id],
        deal_id: ['deal', req.body.deal_id]
      }, req.tenantId);
    }

    const { clause, values, nextIndex } = buildUpdate(req.body, ['client_id', 'property_id', 'deal_id', 'amount', 'method', 'due_date', 'paid_at', 'status', 'reference', 'notes']);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });
    values.push(req.params.id);
    let tenantScope = '';
    if (req.tenantId) {
      values.push(req.tenantId);
      tenantScope = `AND tenant_id = $${nextIndex + 1}`;
    }
    const pm = await one(`UPDATE payments SET ${clause} WHERE id = $${nextIndex} ${tenantScope} RETURNING *`, values);
    if (!pm) return res.status(404).json({ error: 'Payment not found' });
    res.json(pm);
  })
);

router.patch(
  '/payments/:id/status',
  requirePermission('transactions:write'),
  asyncHandler(async (req, res) => {
    const { status } = req.body;
    const paidAt = status === 'paid' ? new Date() : null;
    const vals = [status, paidAt, req.params.id];
    let tenantScope = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $4';
    }
    const pm = await one(
      `UPDATE payments SET status = $1, paid_at = COALESCE($2, paid_at) WHERE id = $3 ${tenantScope} RETURNING *`,
      vals
    );
    if (!pm) return res.status(404).json({ error: 'Payment not found' });
    res.json(pm);
  })
);

router.delete(
  '/payments/:id',
  requirePermission('transactions:delete'),
  asyncHandler(async (req, res) => {
    const vals = [req.params.id];
    let tenantScope = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $2';
    }
    await query(`DELETE FROM payments WHERE id = $1 ${tenantScope}`, vals);
    res.json({ ok: true });
  })
);

// ── Summary / financial report ──────────────────────────────────────────────
router.get(
  '/summary',
  requirePermission('transactions:read'),
  asyncHandler(async (req, res) => {
    const tid = req.tenantId || (req.isSuperAdmin && req.query.tenant_id ? parseInt(req.query.tenant_id, 10) : null);
    const tenantFilter = tid ? `AND tenant_id = ${tid}` : '';
    const tenantWhere = tid ? `WHERE tenant_id = ${tid}` : '';
    const userTenantFilter = tid ? `AND u.tenant_id = ${tid}` : '';

    const totals = await one(`
      SELECT
        COALESCE((SELECT SUM(amount) FROM transactions WHERE kind='income' ${tenantFilter}),0)  AS total_income,
        COALESCE((SELECT SUM(amount) FROM transactions WHERE kind='expense' ${tenantFilter}),0) AS total_expenses,
        COALESCE((SELECT SUM(amount) FROM payments WHERE status IN ('pending','partial') ${tenantFilter}),0) AS outstanding,
        COALESCE((SELECT SUM(amount) FROM payments WHERE status='overdue' ${tenantFilter}),0)   AS overdue,
        COALESCE((SELECT SUM(commission) FROM deals WHERE stage='closed_won' ${tenantFilter}),0) AS commission_earned,
        COALESCE((SELECT SUM(commission) FROM deals WHERE stage NOT IN ('closed_won','closed_lost') ${tenantFilter}),0) AS commission_pending
    `);
    totals.net_profit = Number(totals.total_income) - Number(totals.total_expenses);

    const byCategory = await many(`
      SELECT kind, category, SUM(amount)::numeric AS total
      FROM transactions ${tenantWhere} GROUP BY kind, category ORDER BY total DESC
    `);

    const byMonth = await many(`
      SELECT to_char(date_trunc('month', date), 'YYYY-MM') AS month,
             SUM(amount) FILTER (WHERE kind='income')  AS income,
             SUM(amount) FILTER (WHERE kind='expense') AS expense
      FROM transactions
      WHERE date >= (CURRENT_DATE - INTERVAL '11 months') ${tenantFilter}
      GROUP BY 1 ORDER BY 1
    `);

    const byAgent = await many(`
      SELECT u.id, u.name,
             COALESCE(SUM(d.value) FILTER (WHERE d.stage='closed_won'),0)      AS revenue,
             COALESCE(SUM(d.commission) FILTER (WHERE d.stage='closed_won'),0) AS commission,
             COUNT(d.id) FILTER (WHERE d.stage='closed_won')                   AS deals_closed
      FROM users u LEFT JOIN deals d ON d.agent_id = u.id
      WHERE u.role IN ('agent','manager','admin') ${userTenantFilter}
      GROUP BY u.id, u.name ORDER BY revenue DESC
    `);

    res.json({ totals, byCategory, byMonth, byAgent });
  })
);

export default router;
