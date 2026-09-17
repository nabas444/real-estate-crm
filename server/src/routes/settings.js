import { Router } from 'express';
import { many, one } from '../db.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../util/helpers.js';

const router = Router();
router.use(authRequired);

// GET /api/settings — all settings as a keyed object (tenant scoped with global fallback)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const tid = req.tenantId;

    if (tid) {
      // 1. Fetch global settings first
      const globalRows = await many('SELECT key, value FROM settings WHERE tenant_id IS NULL');
      const out = {};
      for (const r of globalRows) {
        out[r.key] = r.value;
      }

      // 2. Fetch tenant-specific settings and override
      const tenantRows = await many('SELECT key, value FROM settings WHERE tenant_id = $1', [tid]);
      for (const r of tenantRows) {
        out[r.key] = r.value;
      }

      return res.json(out);
    }

    // Platform Super Admin without tenant context gets global settings
    const rows = await many('SELECT key, value FROM settings WHERE tenant_id IS NULL');
    const out = {};
    for (const r of rows) {
      out[r.key] = r.value;
    }
    res.json(out);
  })
);

// PUT /api/settings/:key — upsert a single setting (tenant-isolated for agencies)
router.put(
  '/:key',
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    const { key } = req.params;
    const value = req.body.value !== undefined ? req.body.value : req.body;
    const tid = req.tenantId;

    if (tid) {
      // Upsert tenant-scoped setting
      const row = await one(
        `INSERT INTO settings (tenant_id, key, value, updated_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (tenant_id, key) WHERE tenant_id IS NOT NULL
         DO UPDATE SET value = EXCLUDED.value, updated_at = now()
         RETURNING *`,
        [tid, key, JSON.stringify(value)]
      );
      return res.json(row);
    }

    if (req.isSuperAdmin) {
      // Super admin can update global platform settings
      const row = await one(
        `INSERT INTO settings (tenant_id, key, value, updated_at)
         VALUES (NULL, $1, $2, now())
         ON CONFLICT (key) WHERE tenant_id IS NULL
         DO UPDATE SET value = EXCLUDED.value, updated_at = now()
         RETURNING *`,
        [key, JSON.stringify(value)]
      );
      return res.json(row);
    }

    return res.status(403).json({ error: 'Tenant organization required to modify settings' });
  })
);

export default router;
