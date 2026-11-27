import { Router } from 'express';
import config from '../config.js';
import { many, one } from '../db.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';

const router = Router();
router.use(authRequired);

// GET /api/settings/agency-profile — single agency identity & contact details
router.get(
  '/agency-profile',
  asyncHandler(async (req, res) => {
    const agencyId = req.tenantId || config.agencyId || 1;
    let org = await one('SELECT * FROM organizations WHERE id = $1', [agencyId]);
    if (!org) {
      org = await one('SELECT * FROM organizations ORDER BY id ASC LIMIT 1');
    }
    if (!org) {
      return res.status(404).json({ error: 'Agency organization record not found' });
    }
    res.json(org);
  })
);

// PUT /api/settings/agency-profile — update agency identity & contact details (Admin only)
router.put(
  '/agency-profile',
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    const agencyId = req.tenantId || config.agencyId || 1;
    const allowed = ['name', 'phone', 'email', 'city', 'address', 'website', 'logo_url'];
    const { clause, values, nextIndex } = buildUpdate(req.body, allowed);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });

    values.push(agencyId);
    const updated = await one(`
      UPDATE organizations SET ${clause}, updated_at = now()
      WHERE id = $${nextIndex} RETURNING *
    `, values);

    await logActivity({
      userId: req.user.id,
      action: 'update',
      entityType: 'organization',
      entityId: agencyId,
      description: `${req.user.name} updated agency profile`,
      tenantId: agencyId
    }).catch(() => {});

    res.json(updated);
  })
);

// GET /api/settings — all settings as a keyed object
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const tid = req.tenantId || config.agencyId || 1;

    // 1. Fetch global default settings first
    const globalRows = await many('SELECT key, value FROM settings WHERE tenant_id IS NULL');
    const out = {};
    for (const r of globalRows) {
      out[r.key] = r.value;
    }

    // 2. Fetch agency-specific settings and override
    const tenantRows = await many('SELECT key, value FROM settings WHERE tenant_id = $1', [tid]);
    for (const r of tenantRows) {
      out[r.key] = r.value;
    }

    res.json(out);
  })
);

// PUT /api/settings/:key — upsert a single setting
router.put(
  '/:key',
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    const { key } = req.params;
    let value = req.body.value !== undefined ? req.body.value : req.body;
    const tid = req.tenantId || config.agencyId || 1;

    // Ensure social array format is preserved
    if (key === 'social' && value && !Array.isArray(value) && typeof value === 'object') {
      const vals = Object.values(value);
      if (vals.length > 0 && typeof vals[0] === 'object' && vals[0] !== null) {
        value = vals;
      }
    }

    // Upsert setting scoped to agency
    const row = await one(
      `INSERT INTO settings (tenant_id, key, value, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (tenant_id, key) WHERE tenant_id IS NOT NULL
       DO UPDATE SET value = EXCLUDED.value, updated_at = now()
       RETURNING *`,
      [tid, key, JSON.stringify(value)]
    );

    // Keep landing_page and social synchronized
    if (key === 'social' && Array.isArray(value)) {
      await one(
        `UPDATE settings 
         SET value = jsonb_set(COALESCE(value, '{}'::jsonb), '{social}', $2::jsonb), updated_at = now()
         WHERE tenant_id = $1 AND key = 'landing_page'`,
        [tid, JSON.stringify(value)]
      ).catch(() => {});
    } else if (key === 'landing_page' && value?.social && Array.isArray(value.social)) {
      await one(
        `INSERT INTO settings (tenant_id, key, value, updated_at)
         VALUES ($1, 'social', $2, now())
         ON CONFLICT (tenant_id, key) WHERE tenant_id IS NOT NULL
         DO UPDATE SET value = EXCLUDED.value, updated_at = now()
         RETURNING *`,
        [tid, JSON.stringify(value.social)]
      ).catch(() => {});
    }

    res.json(row);
  })
);

export default router;
