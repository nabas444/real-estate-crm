import { Router } from 'express';
import { many, one, query } from '../db.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../util/helpers.js';

const router = Router();
router.use(authRequired);

// GET /api/settings — all settings as a keyed object
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const rows = await many('SELECT key, value FROM settings');
    const out = {};
    for (const r of rows) out[r.key] = r.value;
    res.json(out);
  })
);

// PUT /api/settings/:key — upsert a single setting (admin/manager)
router.put(
  '/:key',
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    const { key } = req.params;
    const value = req.body.value !== undefined ? req.body.value : req.body;
    const row = await one(
      `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
       RETURNING *`,
      [key, JSON.stringify(value)]
    );
    res.json(row);
  })
);

export default router;
