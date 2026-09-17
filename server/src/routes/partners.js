import { Router } from 'express';
import { one, many } from '../db.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { asyncHandler, logActivity } from '../util/helpers.js';

const router = Router();
router.use(authRequired);

// GET /api/partners — list all partners for admin (tenant scoped with global fallback)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const tid = req.tenantId;

    if (tid) {
      // First try tenant-specific partners
      const tenantItems = await many(
        `SELECT id, name, logo_url, website_url, category, display_order, visible, tenant_id, created_at, updated_at
         FROM partners
         WHERE tenant_id = $1
         ORDER BY display_order ASC, id ASC`,
        [tid]
      );

      if (tenantItems.length > 0) {
        return res.json({ items: tenantItems });
      }

      // Fallback to global partners if tenant has none defined yet
      const globalItems = await many(
        `SELECT id, name, logo_url, website_url, category, display_order, visible, tenant_id, created_at, updated_at
         FROM partners
         WHERE tenant_id IS NULL
         ORDER BY display_order ASC, id ASC`
      );
      return res.json({ items: globalItems });
    }

    // Super Admin platform view (or global partners)
    const items = await many(
      `SELECT id, name, logo_url, website_url, category, display_order, visible, tenant_id, created_at, updated_at
       FROM partners
       WHERE tenant_id IS NULL
       ORDER BY display_order ASC, id ASC`
    );
    res.json({ items });
  })
);

// POST /api/partners — create new partner (scoped to tenant)
router.post(
  '/',
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    const { name, logo_url, website_url, category = 'agency', display_order = 0, visible = true } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Partner name is required.' });
    }

    const tid = req.tenantId || null;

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
    });

    res.status(201).json(created);
  })
);

// PUT /api/partners/:id — update partner (scoped to tenant)
router.put(
  '/:id',
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    const { name, logo_url, website_url, category, display_order, visible } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Partner name is required.' });
    }

    const tid = req.tenantId;
    let whereClause = 'WHERE id = $7';
    const params = [
      name.trim(),
      logo_url?.trim() || null,
      website_url?.trim() || null,
      category,
      Number(display_order) || 0,
      visible !== undefined ? Boolean(visible) : true,
      req.params.id,
    ];

    if (tid) {
      whereClause += ' AND tenant_id = $8';
      params.push(tid);
    } else if (!req.isSuperAdmin) {
      return res.status(403).json({ error: 'Tenant organization required' });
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
       ${whereClause}
       RETURNING *`,
      params
    );

    if (!updated) {
      return res.status(404).json({ error: 'Partner not found or unauthorized' });
    }

    await logActivity({
      userId: req.user.id,
      action: 'partner.updated',
      entityType: 'partner',
      entityId: updated.id,
      description: `Partner "${updated.name}" updated by ${req.user.name}`,
      tenantId: tid,
    });

    res.json(updated);
  })
);

// DELETE /api/partners/:id — delete partner (scoped to tenant)
router.delete(
  '/:id',
  requireRole('admin', 'manager'),
  asyncHandler(async (req, res) => {
    const tid = req.tenantId;
    let whereClause = 'WHERE id = $1';
    const params = [req.params.id];

    if (tid) {
      whereClause += ' AND tenant_id = $2';
      params.push(tid);
    } else if (!req.isSuperAdmin) {
      return res.status(403).json({ error: 'Tenant organization required' });
    }

    const deleted = await one(`DELETE FROM partners ${whereClause} RETURNING id, name`, params);
    if (!deleted) {
      return res.status(404).json({ error: 'Partner not found or unauthorized' });
    }

    await logActivity({
      userId: req.user.id,
      action: 'partner.deleted',
      entityType: 'partner',
      entityId: req.params.id,
      description: `Partner "${deleted.name}" deleted`,
      tenantId: tid,
    });

    res.json({ ok: true, id: req.params.id });
  })
);

export default router;
