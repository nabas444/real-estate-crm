import { Router } from 'express';
import { one, many, query } from '../db.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { asyncHandler, logActivity } from '../util/helpers.js';

const router = Router();
router.use(authRequired);

// GET /api/partners — list all partners for admin
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const items = await many(
      `SELECT id, name, logo_url, website_url, category, display_order, visible, created_at, updated_at
       FROM partners
       ORDER BY display_order ASC, id ASC`
    );
    res.json({ items });
  })
);

// POST /api/partners — create new partner
router.post(
  '/',
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    const { name, logo_url, website_url, category = 'agency', display_order = 0, visible = true } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Partner name is required.' });
    }

    const created = await one(
      `INSERT INTO partners (name, logo_url, website_url, category, display_order, visible)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [name.trim(), logo_url?.trim() || null, website_url?.trim() || null, category, Number(display_order) || 0, Boolean(visible)]
    );

    await logActivity({
      userId: req.user.id,
      action: 'partner.created',
      entityType: 'partner',
      entityId: created.id,
      description: `Partner "${created.name}" created by ${req.user.name}`,
    });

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

    const updated = await one(
      `UPDATE partners
       SET name = $1,
           logo_url = $2,
           website_url = $3,
           category = COALESCE($4, category),
           display_order = COALESCE($5, display_order),
           visible = COALESCE($6, visible),
           updated_at = now()
       WHERE id = $7
       RETURNING *`,
      [name.trim(), logo_url?.trim() || null, website_url?.trim() || null, category, Number(display_order) || 0, visible !== undefined ? Boolean(visible) : true, req.params.id]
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
    });

    res.json(updated);
  })
);

// DELETE /api/partners/:id — delete partner
router.delete(
  '/:id',
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    const deleted = await one('DELETE FROM partners WHERE id = $1 RETURNING id, name', [req.params.id]);
    if (!deleted) {
      return res.status(404).json({ error: 'Partner not found.' });
    }

    await logActivity({
      userId: req.user.id,
      action: 'partner.deleted',
      entityType: 'partner',
      entityId: req.params.id,
      description: `Partner "${deleted.name}" deleted`,
    });

    res.json({ ok: true, id: req.params.id });
  })
);

export default router;
