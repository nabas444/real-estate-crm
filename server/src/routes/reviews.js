import { Router } from 'express';
import { one, many, query } from '../db.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { asyncHandler, logActivity } from '../util/helpers.js';

const router = Router();
router.use(authRequired);

// GET /api/reviews/stats — status breakdown for moderation badge counts
router.get(
  '/stats',
  asyncHandler(async (req, res) => {
    const tid = req.tenantId || (req.isSuperAdmin && req.query.tenant_id ? parseInt(req.query.tenant_id, 10) : null);
    let countsQuery = 'SELECT status, COUNT(*)::int AS count FROM reviews GROUP BY status';
    let avgQuery = "SELECT COALESCE(ROUND(AVG(rating)::numeric, 1), 5.0)::float AS avg_rating FROM reviews WHERE status = 'approved'";
    const params = [];

    if (tid) {
      params.push(tid);
      countsQuery = 'SELECT status, COUNT(*)::int AS count FROM reviews WHERE tenant_id = $1 GROUP BY status';
      avgQuery = "SELECT COALESCE(ROUND(AVG(rating)::numeric, 1), 5.0)::float AS avg_rating FROM reviews WHERE status = 'approved' AND tenant_id = $1";
    }

    const counts = await many(countsQuery, params);
    const summary = { pending: 0, approved: 0, rejected: 0, hidden: 0, total: 0 };
    counts.forEach((c) => {
      summary[c.status] = c.count;
      summary.total += c.count;
    });

    const avgRow = await one(avgQuery, params);
    summary.average_rating = avgRow?.avg_rating || 5.0;

    res.json(summary);
  })
);

// GET /api/reviews — list reviews with filtering
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { status, target_type, q } = req.query;
    const conds = [];
    const vals = [];

    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`tenant_id = $${vals.length}`);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      vals.push(req.query.tenant_id);
      conds.push(`tenant_id = $${vals.length}`);
    }

    if (status && status !== 'all') {
      vals.push(status);
      conds.push(`status = $${vals.length}`);
    }
    if (target_type && target_type !== 'all') {
      vals.push(target_type);
      conds.push(`target_type = $${vals.length}`);
    }
    if (q) {
      vals.push(`%${q}%`);
      conds.push(`(reviewer_name ILIKE $${vals.length} OR comment ILIKE $${vals.length} OR target_title ILIKE $${vals.length})`);
    }

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const items = await many(
      `SELECT * FROM reviews
       ${where}
       ORDER BY (status = 'pending') DESC, created_at DESC`,
      vals
    );

    res.json({ items });
  })
);

// PATCH /api/reviews/:id/status — moderate review status
router.patch(
  '/:id/status',
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    const { status } = req.body;
    const validStatuses = ['pending', 'approved', 'rejected', 'hidden'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status value.' });
    }

    let tenantScope = '';
    const vals = [status, req.params.id];
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $3';
    }

    const updated = await one(
      `UPDATE reviews
       SET status = $1, updated_at = now()
       WHERE id = $2 ${tenantScope}
       RETURNING *`,
      vals
    );

    if (!updated) {
      return res.status(404).json({ error: 'Review not found.' });
    }

    await logActivity(
      req.user.id,
      'update',
      'review',
      updated.id,
      `Review #${updated.id} status changed to ${status} by ${req.user.name}`,
      null,
      updated.tenant_id
    );

    res.json(updated);
  })
);

// PATCH /api/reviews/:id/featured — toggle featured status
router.patch(
  '/:id/featured',
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    const { featured } = req.body;
    let tenantScope = '';
    const vals = [Boolean(featured), req.params.id];
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $3';
    }
    const updated = await one(
      `UPDATE reviews
       SET featured = $1, updated_at = now()
       WHERE id = $2 ${tenantScope}
       RETURNING *`,
      vals
    );

    if (!updated) {
      return res.status(404).json({ error: 'Review not found.' });
    }

    res.json(updated);
  })
);

// PUT /api/reviews/:id — update review details
router.put(
  '/:id',
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    const { reviewer_name, reviewer_type, rating, comment, target_title, status, featured, verified } = req.body;
    let tenantScope = '';
    const vals = [reviewer_name, reviewer_type, rating, comment, target_title, status, featured, verified, req.params.id];
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $10';
    }

    const updated = await one(
      `UPDATE reviews
       SET reviewer_name = COALESCE($1, reviewer_name),
           reviewer_type = COALESCE($2, reviewer_type),
           rating = COALESCE($3, rating),
           comment = COALESCE($4, comment),
           target_title = COALESCE($5, target_title),
           status = COALESCE($6, status),
           featured = COALESCE($7, featured),
           verified = COALESCE($8, verified),
           updated_at = now()
       WHERE id = $9 ${tenantScope}
       RETURNING *`,
      vals
    );

    if (!updated) {
      return res.status(404).json({ error: 'Review not found.' });
    }

    res.json(updated);
  })
);

// DELETE /api/reviews/:id — delete review
router.delete(
  '/:id',
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    let tenantScope = '';
    const vals = [req.params.id];
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $2';
    }
    const deleted = await one(`DELETE FROM reviews WHERE id = $1 ${tenantScope} RETURNING id, reviewer_name, tenant_id`, vals);
    if (!deleted) {
      return res.status(404).json({ error: 'Review not found.' });
    }

    await logActivity(
      req.user.id,
      'delete',
      'review',
      req.params.id,
      `Review #${req.params.id} from ${deleted.reviewer_name} deleted`,
      null,
      deleted.tenant_id
    );

    res.json({ ok: true, id: req.params.id });
  })
);

export default router;
