import { Router } from 'express';
import { many } from '../db.js';
import { authRequired } from '../middleware/auth.js';
import { asyncHandler } from '../util/helpers.js';

const router = Router();
router.use(authRequired);

// GET /api/activities?limit=&entity_type=&user_id=&q=
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { limit = 100, entity_type, user_id, q } = req.query;
    const conds = [];
    const vals = [];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`a.tenant_id = $${vals.length}`);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      vals.push(req.query.tenant_id);
      conds.push(`a.tenant_id = $${vals.length}`);
    }
    if (entity_type) { vals.push(entity_type); conds.push(`a.entity_type = $${vals.length}`); }
    if (user_id) { vals.push(user_id); conds.push(`a.user_id = $${vals.length}`); }
    if (q) { vals.push(`%${q}%`); conds.push(`(a.description ILIKE $${vals.length} OR a.action ILIKE $${vals.length})`); }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    vals.push(limit);
    const items = await many(
      `SELECT a.*, u.name AS user_name, u.avatar_url FROM activities a
       LEFT JOIN users u ON u.id = a.user_id ${where}
       ORDER BY a.created_at DESC LIMIT $${vals.length}`,
      vals
    );
    res.json({ items });
  })
);

export default router;
