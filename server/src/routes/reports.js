import { Router } from 'express';
import { one, many } from '../db.js';
import { authRequired, requirePermission } from '../middleware/auth.js';
import { requireFeature } from '../middleware/planLimits.js';
import { asyncHandler } from '../util/helpers.js';

const router = Router();
router.use(authRequired);
router.use(requirePermission('reports:read'));

// GET /api/reports/properties
router.get(
  '/properties',
  requireFeature('reports.basic'),
  asyncHandler(async (req, res) => {
    const tid = req.tenantId || (req.isSuperAdmin && req.query.tenant_id ? parseInt(req.query.tenant_id, 10) : null);
    const tf = tid ? `WHERE tenant_id = ${tid}` : '';
    const tfAnd = tid ? `AND tenant_id = ${tid}` : '';

    const byStatus = await many(`SELECT status, COUNT(*)::int AS count FROM properties ${tf} GROUP BY status ORDER BY count DESC`);
    const byType = await many(`SELECT type, COUNT(*)::int AS count FROM properties ${tf} GROUP BY type ORDER BY count DESC`);
    const mostViewed = await many(`SELECT id, title, views, inquiries, price FROM properties ${tf} ORDER BY views DESC LIMIT 8`);
    const mostRequested = await many(`SELECT id, title, inquiries, views FROM properties ${tf} ORDER BY inquiries DESC LIMIT 8`);
    res.json({ byStatus, byType, mostViewed, mostRequested });
  })
);

// GET /api/reports/leads
router.get(
  '/leads',
  requireFeature('reports.basic'),
  asyncHandler(async (req, res) => {
    const tid = req.tenantId || (req.isSuperAdmin && req.query.tenant_id ? parseInt(req.query.tenant_id, 10) : null);
    const tf = tid ? `WHERE tenant_id = ${tid}` : '';
    const tfAnd = tid ? `AND tenant_id = ${tid}` : '';

    const byStatus = await many(`SELECT status, COUNT(*)::int AS count FROM leads ${tf} GROUP BY status ORDER BY count DESC`);
    const bySource = await many(`SELECT source, COUNT(*)::int AS count FROM leads ${tf} GROUP BY source ORDER BY count DESC`);
    const totals = await one(`
      SELECT COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE status='converted')::int AS converted,
             COUNT(*) FILTER (WHERE status='lost')::int AS lost,
             COUNT(*) FILTER (WHERE status='new')::int AS new
      FROM leads ${tf}
    `);
    totals.conversion_rate = totals?.total ? Math.round((totals.converted / totals.total) * 100) : 0;
    // conversions per source (marketing effectiveness)
    const sourcePerformance = await many(`
      SELECT source,
             COUNT(*)::int AS leads,
             COUNT(*) FILTER (WHERE status='converted')::int AS converted
      FROM leads ${tf} GROUP BY source ORDER BY converted DESC, leads DESC
    `);
    res.json({ byStatus, bySource, totals, sourcePerformance });
  })
);

// GET /api/reports/sales
router.get(
  '/sales',
  requireFeature('reports.advanced'),
  asyncHandler(async (req, res) => {
    const tid = req.tenantId || (req.isSuperAdmin && req.query.tenant_id ? parseInt(req.query.tenant_id, 10) : null);
    const dtfAnd = tid ? `AND d.tenant_id = ${tid}` : '';
    const utfAnd = tid ? `AND u.tenant_id = ${tid}` : '';
    const ptfAnd = tid ? `AND p.tenant_id = ${tid}` : '';

    const byMonth = await many(`
      SELECT to_char(date_trunc('month', d.updated_at), 'YYYY-MM') AS month,
             COUNT(*)::int AS deals,
             COALESCE(SUM(d.value),0) AS value,
             COALESCE(SUM(d.commission),0) AS commission
      FROM deals d WHERE d.stage='closed_won' ${dtfAnd}
      GROUP BY 1 ORDER BY 1
    `);
    const byAgent = await many(`
      SELECT u.name,
             COUNT(d.id) FILTER (WHERE d.stage='closed_won')::int AS deals_closed,
             COALESCE(SUM(d.value) FILTER (WHERE d.stage='closed_won'),0) AS revenue
      FROM users u LEFT JOIN deals d ON d.agent_id=u.id
      WHERE u.role IN ('agent','manager','admin') ${utfAnd}
      GROUP BY u.name ORDER BY revenue DESC
    `);
    const byType = await many(`
      SELECT p.type, COUNT(d.id)::int AS deals, COALESCE(SUM(d.value),0) AS value
      FROM deals d JOIN properties p ON p.id=d.property_id
      WHERE d.stage='closed_won' ${dtfAnd} GROUP BY p.type ORDER BY value DESC
    `);
    const byProperty = await many(`
      SELECT p.id, p.title, p.type, p.location,
             COUNT(d.id)::int AS deals,
             COALESCE(SUM(d.value), 0) AS revenue,
             COALESCE(SUM(d.commission), 0) AS commission
      FROM properties p
      JOIN deals d ON d.property_id = p.id
      WHERE d.stage = 'closed_won' ${ptfAnd}
      GROUP BY p.id, p.title, p.type, p.location
      ORDER BY revenue DESC
      LIMIT 10
    `);
    res.json({ byMonth, byAgent, byType, byProperty });
  })
);

// GET /api/reports/financial — monthly P&L breakdown table
router.get(
  '/financial',
  requireFeature('reports.advanced', 'finance.all'),
  asyncHandler(async (req, res) => {
    const tid = req.tenantId || (req.isSuperAdmin && req.query.tenant_id ? parseInt(req.query.tenant_id, 10) : null);
    const tAnd = tid ? `AND t.tenant_id = ${tid}` : '';

    const months = await many(`
      SELECT to_char(d.month, 'YYYY-MM') AS month,
             to_char(d.month, 'FMMonth YYYY') AS label,
             COALESCE(SUM(t.amount) FILTER (WHERE t.kind = 'income'), 0) AS revenue,
             COALESCE(SUM(t.amount) FILTER (WHERE t.kind = 'expense'), 0) AS expenses,
             COALESCE(SUM(t.amount) FILTER (WHERE t.kind = 'income' AND (t.category ILIKE '%commission%')), 0) AS commission,
             COALESCE(SUM(t.amount) FILTER (WHERE t.kind = 'income'), 0) -
             COALESCE(SUM(t.amount) FILTER (WHERE t.kind = 'expense'), 0) AS net_profit
      FROM generate_series(
        date_trunc('month', CURRENT_DATE - INTERVAL '11 months'),
        date_trunc('month', CURRENT_DATE),
        INTERVAL '1 month'
      ) AS d(month)
      LEFT JOIN transactions t ON date_trunc('month', t.date) = d.month ${tAnd}
      GROUP BY d.month
      ORDER BY d.month DESC
    `);
    res.json({ months });
  })
);

export default router;
