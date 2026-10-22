import { Router } from 'express';
import { one, many } from '../db.js';
import { authRequired } from '../middleware/auth.js';
import { asyncHandler } from '../util/helpers.js';
import { parsePagination } from '../util/pagination.js';

const router = Router();
router.use(authRequired);

function requireAuditRead(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  if (
    req.isSuperAdmin ||
    req.user.role === 'admin' ||
    req.user.role === 'manager' ||
    req.user.permissions?.includes('*') ||
    req.user.permissions?.includes('team:read') ||
    req.user.permissions?.includes('audit:read')
  ) {
    return next();
  }
  return res.status(403).json({ error: 'Access restricted to administrators and managers' });
}

// GET /api/activities?limit=&entity_type=&user_id=&q=
router.get(
  '/',
  requireAuditRead,
  asyncHandler(async (req, res) => {
    const { entity_type, user_id, q } = req.query;
    const { limit, offset } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 200 });
    const conds = [];
    const vals = [];

    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`a.tenant_id = $${vals.length}`);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      vals.push(req.query.tenant_id);
      conds.push(`a.tenant_id = $${vals.length}`);
    }

    if (entity_type) {
      if (typeof entity_type !== 'string' || !/^[a-z0-9_-]{1,32}$/i.test(entity_type)) {
        return res.status(400).json({ error: 'Invalid entity_type parameter' });
      }
      vals.push(entity_type.toLowerCase());
      conds.push(`a.entity_type = $${vals.length}`);
    }

    if (user_id) {
      const uid = parseInt(user_id, 10);
      if (isNaN(uid) || uid <= 0) {
        return res.status(400).json({ error: 'Invalid user_id parameter' });
      }
      vals.push(uid);
      conds.push(`a.user_id = $${vals.length}`);
    }

    if (q) {
      vals.push(`%${q}%`);
      conds.push(`(a.description ILIKE $${vals.length} OR a.action ILIKE $${vals.length})`);
    }

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const countRow = await one(
      `SELECT COUNT(*)::int AS count FROM activities a ${where}`,
      vals
    );
    const total = countRow ? countRow.count : 0;

    const pageVals = [...vals, limit, offset];
    const items = await many(
      `SELECT a.*, u.name AS user_name, u.avatar_url FROM activities a
       LEFT JOIN users u ON u.id = a.user_id ${where}
       ORDER BY a.created_at DESC LIMIT $${pageVals.length - 1} OFFSET $${pageVals.length}`,
      pageVals
    );
    res.json({ items, total, limit, offset });
  })
);

export default router;
