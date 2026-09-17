import { Router } from 'express';
import { one, many } from '../db.js';
import { authRequired } from '../middleware/auth.js';
import { asyncHandler } from '../util/helpers.js';

const router = Router();
router.use(authRequired);

// GET /api/dashboard — all the cards in one payload
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const tid = req.tenantId || (req.isSuperAdmin && req.query.tenant_id ? parseInt(req.query.tenant_id, 10) : null);
    const tf = tid ? `WHERE tenant_id = ${tid}` : '';
    const tfAnd = tid ? `AND tenant_id = ${tid}` : '';

    const stats = await one(`
      SELECT
        (SELECT COUNT(*) FROM properties ${tf})                                   AS total_properties,
        (SELECT COUNT(*) FROM properties WHERE status='available' ${tfAnd})          AS available,
        (SELECT COUNT(*) FROM properties WHERE status='sold' ${tfAnd})               AS sold,
        (SELECT COUNT(*) FROM properties WHERE status='rented' ${tfAnd})             AS rented,
        (SELECT COUNT(*) FROM properties WHERE status='reserved' ${tfAnd})           AS reserved,
        (SELECT COUNT(*) FROM properties WHERE status='pending' ${tfAnd})            AS pending,
        (SELECT COUNT(*) FROM leads ${tf})                                        AS total_leads,
        (SELECT COUNT(*) FROM leads WHERE status='new' ${tfAnd})                     AS new_leads,
        (SELECT COUNT(*) FROM clients ${tf})                                      AS active_clients,
        (SELECT COUNT(*) FROM deals WHERE stage NOT IN ('closed_won','closed_lost') ${tfAnd}) AS active_deals,
        (SELECT COUNT(*) FROM tasks WHERE status='pending' AND due_date::date = CURRENT_DATE ${tfAnd}) AS followups_today,
        (SELECT COUNT(*) FROM appointments WHERE starts_at >= now() AND starts_at < now() + INTERVAL '7 days' AND status IN ('scheduled','confirmed') ${tfAnd}) AS upcoming_appointments,
        (SELECT COALESCE(SUM(amount),0) FROM transactions WHERE kind='income'  AND date_trunc('month',date)=date_trunc('month',CURRENT_DATE) ${tfAnd}) AS monthly_revenue,
        (SELECT COALESCE(SUM(amount),0) FROM transactions WHERE kind='expense' AND date_trunc('month',date)=date_trunc('month',CURRENT_DATE) ${tfAnd}) AS monthly_expenses,
        (SELECT COALESCE(SUM(amount),0) FROM transactions WHERE kind='income' ${tfAnd})  AS total_revenue,
        (SELECT COALESCE(SUM(amount),0) FROM transactions WHERE kind='expense' ${tfAnd}) AS total_expenses,
        (SELECT COALESCE(SUM(amount),0) FROM payments WHERE status IN ('pending','partial') ${tfAnd}) AS pending_payments,
        (SELECT COALESCE(SUM(amount),0) FROM payments WHERE status='overdue' ${tfAnd})   AS overdue_payments
    `);
    stats.monthly_net_profit = Number(stats.monthly_revenue) - Number(stats.monthly_expenses);
    stats.net_profit = Number(stats.total_revenue) - Number(stats.total_expenses);

    // Weekly commission income (last 7 days)
    const weekly = await one(`
      SELECT COALESCE(SUM(amount),0) AS weekly_commissions
      FROM transactions WHERE kind='income' AND category='Commission' AND date >= CURRENT_DATE - INTERVAL '7 days' ${tfAnd}
    `);
    stats.weekly_commissions = weekly?.weekly_commissions || 0;

    const featured = await one(`
      SELECT p.*, u.name AS agent_name, u.avatar_url AS agent_avatar,
             (SELECT url FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo' ORDER BY f.sort_order LIMIT 1) AS cover
      FROM properties p LEFT JOIN users u ON u.id=p.agent_id
      WHERE p.featured = true ${tid ? `AND p.tenant_id = ${tid}` : ''} ORDER BY p.created_at DESC LIMIT 1
    `);

    const recentProperties = await many(`
      SELECT p.id, p.title, p.price, p.status, p.type, p.views, p.inquiries, p.listing_type,
             (SELECT url FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo' ORDER BY f.sort_order LIMIT 1) AS cover
      FROM properties p ${tf} ORDER BY p.created_at DESC LIMIT 6
    `);

    const myListings = await many(`
      SELECT p.id, p.title, p.price, p.status, p.views, p.inquiries
      FROM properties p WHERE p.agent_id = $1 ${tfAnd} ORDER BY p.created_at DESC LIMIT 5
    `, [req.user.id]);

    const topLeads = await many(`
      SELECT l.id, l.name, l.budget_max, l.score, l.status FROM leads l
      WHERE l.status NOT IN ('converted','lost') ${tfAnd} ORDER BY l.score DESC NULLS LAST LIMIT 5
    `);

    const recentLeads = await many(`
      SELECT l.id, l.name, l.status, l.source, l.created_at, u.name AS agent_name
      FROM leads l LEFT JOIN users u ON u.id=l.assigned_agent_id
      ${tid ? `WHERE l.tenant_id = ${tid}` : ''} ORDER BY l.created_at DESC LIMIT 6
    `);

    const recentActivities = await many(`
      SELECT a.*, u.name AS user_name, u.avatar_url FROM activities a
      LEFT JOIN users u ON u.id=a.user_id
      ${tid ? `WHERE a.tenant_id = ${tid}` : ''} ORDER BY a.created_at DESC LIMIT 8
    `);

    const revenueTrend = await many(`
      SELECT to_char(d.day, 'Dy') AS label, d.day::date AS day,
             COALESCE(SUM(t.amount) FILTER (WHERE t.kind='income'), 0) AS income
      FROM generate_series(CURRENT_DATE - INTERVAL '6 days', CURRENT_DATE, INTERVAL '1 day') AS d(day)
      LEFT JOIN transactions t ON t.date = d.day::date ${tfAnd}
      GROUP BY d.day ORDER BY d.day
    `);

    const leadsBySource = await many(`
      SELECT source, COUNT(*)::int AS count FROM leads ${tf} GROUP BY source ORDER BY count DESC
    `);

    res.json({
      stats,
      featured,
      recentProperties,
      myListings,
      topLeads,
      recentLeads,
      recentActivities,
      revenueTrend,
      leadsBySource,
    });
  })
);

export default router;
