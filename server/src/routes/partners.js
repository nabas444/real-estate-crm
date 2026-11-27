import { Router } from 'express';
import config from '../config.js';
import { one, many } from '../db.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { asyncHandler, logActivity } from '../util/helpers.js';

const router = Router();
router.use(authRequired);

// GET /api/partners — list all partners for agency
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const tid = req.tenantId || config.agencyId || 1;
    const items = await many(
      `SELECT id, name, logo_url, website_url, category, display_order, visible, tenant_id, created_at, updated_at
       FROM partners
       WHERE tenant_id = $1
       ORDER BY display_order ASC, id ASC`,
      [tid]
    );
    res.json({ items });
  })
);

// POST /api/partners — create new partner (scoped to agency)
router.post(
  '/',
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    const { name, logo_url, website_url, category = 'agency', display_order = 0, visible = true } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Partner name is required.' });
    }

    const tid = req.tenantId || config.agencyId || 1;

    const created = await one(
      `INSERT INTO partners (tenant_id, name, logo_url, website_url, category, display_order, visible)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [tid, name.trim(), logo_url?.trim() || null, website_url?.trim() || null, category, Number(display_order) || 0, Boolean(visible)]
    );

    await logActivity({
      userId: req.user.id,
      action: 'partner.created',
      entityType: 'partner',
      entityId: created.id,
      description: `Partner "${created.name}" created by ${req.user.name}`,
      tenantId: tid,
    }).catch(() => {});

    res.status(201).json(created);
  })
);

// PUT /api/partners/:id — update partner
router.put(
  '/:id',
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    const { name, logo_url, website_url, category, display_order, visible } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Partner name is required.' });
    }

    const tid = req.tenantId || config.agencyId || 1;
    const params = [
      name.trim(),
      logo_url?.trim() || null,
      website_url?.trim() || null,
      category,
      Number(display_order) || 0,
      visible !== undefined ? Boolean(visible) : true,
      req.params.id,
      tid
    ];

    const updated = await one(
      `UPDATE partners
       SET name = $1, logo_url = $2, website_url = $3, category = $4,
           display_order = $5, visible = $6, updated_at = now()
       WHERE id = $7 AND tenant_id = $8
       RETURNING *`,
      params
    );

    if (!updated) {
      return res.status(404).json({ error: 'Partner not found.' });
    }

    await logActivity({
      userId: req.user.id,
      action: 'partner.updated',
      entityType: 'partner',
      entityId: updated.id,
      description: `Partner "${updated.name}" updated by ${req.user.name}`,
      tenantId: tid,
    }).catch(() => {});

    res.json(updated);
  })
);

// DELETE /api/partners/:id — delete partner
router.delete(
  '/:id',
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    const tid = req.tenantId || config.agencyId || 1;
    const deleted = await one(
      `DELETE FROM partners WHERE id = $1 AND tenant_id = $2 RETURNING *`,
      [req.params.id, tid]
    );

    if (!deleted) {
      return res.status(404).json({ error: 'Partner not found.' });
    }

    await logActivity({
      userId: req.user.id,
      action: 'partner.deleted',
      entityType: 'partner',
      entityId: deleted.id,
      description: `Partner "${deleted.name}" deleted by ${req.user.name}`,
      tenantId: tid,
    }).catch(() => {});

    res.json({ success: true, message: 'Partner removed.' });
  })
);

export default router;
