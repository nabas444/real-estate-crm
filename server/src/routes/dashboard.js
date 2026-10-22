import { Router } from 'express';
import { one, many } from '../db.js';
import { authRequired } from '../middleware/auth.js';
import { asyncHandler } from '../util/helpers.js';

const router = Router();
router.use(authRequired);

// GET /api/dashboard — operational dashboard with role-gated financial blocks
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const rawTid = req.tenantId || (req.isSuperAdmin && req.query.tenant_id ? parseInt(req.query.tenant_id, 10) : null);
    const tid = rawTid && !isNaN(rawTid) ? Number(rawTid) : null;

    const hasFinancials = Boolean(
      req.isSuperAdmin ||
      req.user.role === 'admin' ||
      req.user.permissions?.includes('*') ||
      req.user.permissions?.includes('transactions:read')
    );

    const params = tid ? [tid] : [];
    const tPropWhere = tid ? 'WHERE tenant_id = $1' : '';
    const tPropAnd = tid ? 'AND tenant_id = $1' : '';

    let statsQuery = `
      SELECT
        (SELECT COUNT(*) FROM properties ${tPropWhere})                                      AS total_properties,
        (SELECT COUNT(*) FROM properties WHERE status='available' ${tPropAnd})               AS available,
        (SELECT COUNT(*) FROM properties WHERE status='sold' ${tPropAnd})                    AS sold,
        (SELECT COUNT(*) FROM properties WHERE status='rented' ${tPropAnd})                  AS rented,
        (SELECT COUNT(*) FROM properties WHERE status='reserved' ${tPropAnd})                AS reserved,
        (SELECT COUNT(*) FROM properties WHERE status='pending' ${tPropAnd})                 AS pending,
        (SELECT COUNT(*) FROM leads ${tPropWhere})                                           AS total_leads,
        (SELECT COUNT(*) FROM leads WHERE status='new' ${tPropAnd})                          AS new_leads,
        (SELECT COUNT(*) FROM clients ${tPropWhere})                                         AS active_clients,
        (SELECT COUNT(*) FROM deals WHERE stage NOT IN ('closed_won','closed_lost') ${tPropAnd}) AS active_deals,
        (SELECT COUNT(*) FROM tasks WHERE status='pending' AND due_date::date = CURRENT_DATE ${tPropAnd}) AS followups_today,
        (SELECT COUNT(*) FROM appointments WHERE starts_at >= now() AND starts_at < now() + INTERVAL '7 days' AND status IN ('scheduled','confirmed') ${tPropAnd}) AS upcoming_appointments
    `;

    if (hasFinancials) {
      statsQuery += `,
        (SELECT COALESCE(SUM(amount),0) FROM transactions WHERE kind='income'  AND date_trunc('month',date)=date_trunc('month',CURRENT_DATE) ${tPropAnd}) AS monthly_revenue,
        (SELECT COALESCE(SUM(amount),0) FROM transactions WHERE kind='expense' AND date_trunc('month',date)=date_trunc('month',CURRENT_DATE) ${tPropAnd}) AS monthly_expenses,
        (SELECT COALESCE(SUM(amount),0) FROM transactions WHERE kind='income' ${tPropAnd})  AS total_revenue,
        (SELECT COALESCE(SUM(amount),0) FROM transactions WHERE kind='expense' ${tPropAnd}) AS total_expenses,
        (SELECT COALESCE(SUM(amount),0) FROM payments WHERE status IN ('pending','partial') ${tPropAnd}) AS pending_payments,
        (SELECT COALESCE(SUM(amount),0) FROM payments WHERE status='overdue' ${tPropAnd})   AS overdue_payments
      `;
    }

    const stats = await one(statsQuery, params);

    if (hasFinancials) {
      stats.monthly_net_profit = Number(stats.monthly_revenue) - Number(stats.monthly_expenses);
      stats.net_profit = Number(stats.total_revenue) - Number(stats.total_expenses);

      // Weekly commission income (last 7 days)
      const weekly = await one(
        `SELECT COALESCE(SUM(amount),0) AS weekly_commissions
         FROM transactions WHERE kind='income' AND category='Commission' AND date >= CURRENT_DATE - INTERVAL '7 days' ${tPropAnd}`,
        params
      );
      stats.weekly_commissions = weekly?.weekly_commissions || 0;
    } else {
      stats.monthly_revenue = null;
      stats.monthly_expenses = null;
      stats.total_revenue = null;
      stats.total_expenses = null;
      stats.pending_payments = null;
      stats.overdue_payments = null;
      stats.monthly_net_profit = null;
      stats.net_profit = null;
      stats.weekly_commissions = null;
    }

    const featured = await one(
      `SELECT p.*, u.name AS agent_name, u.avatar_url AS agent_avatar,
              (SELECT url FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo' ORDER BY f.sort_order LIMIT 1) AS cover
       FROM properties p LEFT JOIN users u ON u.id=p.agent_id
       WHERE p.featured = true ${tid ? 'AND p.tenant_id = $1' : ''} ORDER BY p.created_at DESC LIMIT 1`,
      params
    );

    const recentProperties = await many(
      `SELECT p.id, p.title, p.price, p.status, p.type, p.views, p.inquiries, p.listing_type,
              (SELECT url FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo' ORDER BY f.sort_order LIMIT 1) AS cover
       FROM properties p ${tid ? 'WHERE p.tenant_id = $1' : ''} ORDER BY p.created_at DESC LIMIT 6`,
      params
    );

    const myListingsParams = [req.user.id];
    let myListingsQuery = `SELECT p.id, p.title, p.price, p.status, p.views, p.inquiries FROM properties p WHERE p.agent_id = $1`;
    if (tid) {
      myListingsParams.push(tid);
      myListingsQuery += ' AND p.tenant_id = $2';
    }
    myListingsQuery += ' ORDER BY p.created_at DESC LIMIT 5';
    const myListings = await many(myListingsQuery, myListingsParams);

    const topLeads = await many(
      `SELECT l.id, l.name, l.budget_max, l.score, l.status FROM leads l
       WHERE l.status NOT IN ('converted','lost') ${tid ? 'AND l.tenant_id = $1' : ''} ORDER BY l.score DESC NULLS LAST LIMIT 5`,
      params
    );

    const recentLeads = await many(
      `SELECT l.id, l.name, l.status, l.source, l.created_at, u.name AS agent_name
       FROM leads l LEFT JOIN users u ON u.id=l.assigned_agent_id
       ${tid ? 'WHERE l.tenant_id = $1' : ''} ORDER BY l.created_at DESC LIMIT 6`,
      params
    );

    const recentActivities = await many(
      `SELECT a.*, u.name AS user_name, u.avatar_url FROM activities a
       LEFT JOIN users u ON u.id=a.user_id
       ${tid ? 'WHERE a.tenant_id = $1' : ''} ORDER BY a.created_at DESC LIMIT 8`,
      params
    );

    let revenueTrend = [];
    if (hasFinancials) {
      revenueTrend = await many(
        `SELECT to_char(d.day, 'Dy') AS label, d.day::date AS day,
                COALESCE(SUM(t.amount) FILTER (WHERE t.kind='income'), 0) AS income
         FROM generate_series(CURRENT_DATE - INTERVAL '6 days', CURRENT_DATE, INTERVAL '1 day') AS d(day)
         LEFT JOIN transactions t ON t.date = d.day::date ${tid ? 'AND t.tenant_id = $1' : ''}
         GROUP BY d.day ORDER BY d.day`,
        params
      );
    }

    const leadsBySource = await many(
      `SELECT source, COUNT(*)::int AS count FROM leads ${tid ? 'WHERE tenant_id = $1' : ''} GROUP BY source ORDER BY count DESC`,
      params
    );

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
