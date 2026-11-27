import { Router } from 'express';
import config from '../config.js';
import { one, many, query } from '../db.js';
import { authRequired, requirePermission } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';

const router = Router();
router.use(authRequired);

// ============================================================================
// 1. VEHICLE MAKES
// ============================================================================
router.get(
  '/makes',
  requirePermission('vehicles:read'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const makes = await many(`
      SELECT m.*,
             COUNT(DISTINCT mo.id)::int AS models_count,
             COUNT(DISTINCT v.id)::int AS vehicles_count,
             COUNT(DISTINCT v.id) FILTER (WHERE v.status = 'available' AND v.published = true)::int AS available_count
      FROM vehicle_makes m
      LEFT JOIN vehicle_models mo ON mo.make_id = m.id AND mo.tenant_id = m.tenant_id
      LEFT JOIN vehicles v ON v.make_id = m.id AND v.tenant_id = m.tenant_id
      WHERE m.tenant_id = $1
      GROUP BY m.id
      ORDER BY m.sort_order ASC, m.name ASC
    `, [tenantId]);

    res.json(makes);
  })
);

router.post(
  '/makes',
  requirePermission('vehicle_catalog:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const { name, logo_url, sort_order, active } = req.body;

    if (!name || !name.trim()) return res.status(400).json({ error: 'Make name is required' });

    const slug = req.body.slug ? req.body.slug.trim().toLowerCase() : name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');

    const created = await one(`
      INSERT INTO vehicle_makes (tenant_id, name, slug, logo_url, sort_order, active, created_at)
      VALUES ($1, $2, $3, $4, COALESCE($5, 0), COALESCE($6, true), now())
      ON CONFLICT (tenant_id, slug) DO UPDATE
        SET name = EXCLUDED.name, logo_url = EXCLUDED.logo_url, sort_order = EXCLUDED.sort_order, active = EXCLUDED.active
      RETURNING *
    `, [tenantId, name.trim(), slug, logo_url || null, sort_order, active]);

    await logActivity(req.user.id, 'create_make', 'vehicle_catalog', created.id, `${req.user.name} added make ${created.name}`, null, tenantId);
    res.status(201).json(created);
  })
);

router.put(
  '/makes/:id',
  requirePermission('vehicle_catalog:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const id = parseInt(req.params.id, 10);
    const { name, slug, logo_url, sort_order, active } = req.body;

    const { clause, values, nextIndex } = buildUpdate({ name, slug, logo_url, sort_order, active }, ['name', 'slug', 'logo_url', 'sort_order', 'active']);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });

    values.push(id);
    values.push(tenantId);

    const updated = await one(`
      UPDATE vehicle_makes SET ${clause}
      WHERE id = $${nextIndex} AND tenant_id = $${nextIndex + 1}
      RETURNING *
    `, values);

    if (!updated) return res.status(404).json({ error: 'Make not found' });
    res.json(updated);
  })
);

router.delete(
  '/makes/:id',
  requirePermission('vehicle_catalog:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const id = parseInt(req.params.id, 10);

    const vehiclesCount = await one('SELECT COUNT(*)::int AS count FROM vehicles WHERE make_id = $1 AND tenant_id = $2', [id, tenantId]);
    if (vehiclesCount && vehiclesCount.count > 0) {
      return res.status(400).json({ error: `Cannot delete make: ${vehiclesCount.count} vehicles exist for this make.` });
    }

    const deleted = await one('DELETE FROM vehicle_makes WHERE id = $1 AND tenant_id = $2 RETURNING id, name', [id, tenantId]);
    if (!deleted) return res.status(404).json({ error: 'Make not found' });

    await logActivity(req.user.id, 'delete_make', 'vehicle_catalog', id, `${req.user.name} deleted make ${deleted.name}`, null, tenantId);
    res.json({ success: true, deleted });
  })
);

// ============================================================================
// 2. VEHICLE MODELS
// ============================================================================
router.get(
  '/models',
  requirePermission('vehicles:read'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const { make_id } = req.query;

    const conds = ['mo.tenant_id = $1'];
    const vals = [tenantId];
    if (make_id) {
      vals.push(parseInt(make_id, 10));
      conds.push(`mo.make_id = $${vals.length}`);
    }

    const models = await many(`
      SELECT mo.*, m.name AS make_name, m.slug AS make_slug,
             COUNT(DISTINCT v.id)::int AS vehicles_count,
             COUNT(DISTINCT v.id) FILTER (WHERE v.status = 'available' AND v.published = true)::int AS available_count
      FROM vehicle_models mo
      JOIN vehicle_makes m ON m.id = mo.make_id AND m.tenant_id = mo.tenant_id
      LEFT JOIN vehicles v ON v.model_id = mo.id AND v.tenant_id = mo.tenant_id
      WHERE ${conds.join(' AND ')}
      GROUP BY mo.id, m.id
      ORDER BY m.sort_order ASC, mo.sort_order ASC, mo.name ASC
    `, vals);

    res.json(models);
  })
);

router.post(
  '/models',
  requirePermission('vehicle_catalog:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const { make_id, name, default_body_type, sort_order, active } = req.body;

    if (!make_id || !name || !name.trim()) {
      return res.status(400).json({ error: 'make_id and model name are required' });
    }

    const slug = req.body.slug ? req.body.slug.trim().toLowerCase() : name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');

    const created = await one(`
      INSERT INTO vehicle_models (tenant_id, make_id, name, slug, default_body_type, sort_order, active, created_at)
      VALUES ($1, $2, $3, $4, $5, COALESCE($6, 0), COALESCE($7, true), now())
      ON CONFLICT (tenant_id, make_id, slug) DO UPDATE
        SET name = EXCLUDED.name, default_body_type = EXCLUDED.default_body_type, sort_order = EXCLUDED.sort_order, active = EXCLUDED.active
      RETURNING *
    `, [tenantId, parseInt(make_id, 10), name.trim(), slug, default_body_type || null, sort_order, active]);

    await logActivity(req.user.id, 'create_model', 'vehicle_catalog', created.id, `${req.user.name} added model ${created.name}`, null, tenantId);
    res.status(201).json(created);
  })
);

router.put(
  '/models/:id',
  requirePermission('vehicle_catalog:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const id = parseInt(req.params.id, 10);
    const { make_id, name, slug, default_body_type, sort_order, active } = req.body;

    const { clause, values, nextIndex } = buildUpdate(
      { make_id, name, slug, default_body_type, sort_order, active },
      ['make_id', 'name', 'slug', 'default_body_type', 'sort_order', 'active']
    );
    if (!clause) return res.status(400).json({ error: 'No fields to update' });

    values.push(id);
    values.push(tenantId);

    const updated = await one(`
      UPDATE vehicle_models SET ${clause}
      WHERE id = $${nextIndex} AND tenant_id = $${nextIndex + 1}
      RETURNING *
    `, values);

    if (!updated) return res.status(404).json({ error: 'Model not found' });
    res.json(updated);
  })
);

router.delete(
  '/models/:id',
  requirePermission('vehicle_catalog:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const id = parseInt(req.params.id, 10);

    const vehiclesCount = await one('SELECT COUNT(*)::int AS count FROM vehicles WHERE model_id = $1 AND tenant_id = $2', [id, tenantId]);
    if (vehiclesCount && vehiclesCount.count > 0) {
      return res.status(400).json({ error: `Cannot delete model: ${vehiclesCount.count} vehicles exist for this model.` });
    }

    const deleted = await one('DELETE FROM vehicle_models WHERE id = $1 AND tenant_id = $2 RETURNING id, name', [id, tenantId]);
    if (!deleted) return res.status(404).json({ error: 'Model not found' });

    res.json({ success: true, deleted });
  })
);

// ============================================================================
// 3. MASTER FEATURES CATALOG
// ============================================================================
router.get(
  '/features',
  requirePermission('vehicles:read'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const rows = await many(`
      SELECT * FROM vehicle_feature_catalog
      WHERE tenant_id = $1
      ORDER BY category ASC, sort_order ASC, label ASC
    `, [tenantId]);

    res.json(rows);
  })
);

router.post(
  '/features',
  requirePermission('vehicle_catalog:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const { key, label, category, icon, sort_order, active } = req.body;

    if (!label || !label.trim()) return res.status(400).json({ error: 'Feature label is required' });
    const safeKey = key ? key.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_') : label.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');

    const created = await one(`
      INSERT INTO vehicle_feature_catalog (tenant_id, key, label, category, icon, sort_order, active, created_at)
      VALUES ($1, $2, $3, COALESCE($4, 'other'), $5, COALESCE($6, 0), COALESCE($7, true), now())
      ON CONFLICT (tenant_id, key) DO UPDATE
        SET label = EXCLUDED.label, category = EXCLUDED.category, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order, active = EXCLUDED.active
      RETURNING *
    `, [tenantId, safeKey, label.trim(), category, icon || null, sort_order, active]);

    res.status(201).json(created);
  })
);

router.put(
  '/features/:id',
  requirePermission('vehicle_catalog:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const id = parseInt(req.params.id, 10);
    const { key, label, category, icon, sort_order, active } = req.body;

    const { clause, values, nextIndex } = buildUpdate(
      { key, label, category, icon, sort_order, active },
      ['key', 'label', 'category', 'icon', 'sort_order', 'active']
    );
    if (!clause) return res.status(400).json({ error: 'No fields to update' });

    values.push(id);
    values.push(tenantId);

    const updated = await one(`
      UPDATE vehicle_feature_catalog SET ${clause}
      WHERE id = $${nextIndex} AND tenant_id = $${nextIndex + 1}
      RETURNING *
    `, values);

    if (!updated) return res.status(404).json({ error: 'Feature not found' });
    res.json(updated);
  })
);

router.delete(
  '/features/:id',
  requirePermission('vehicle_catalog:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const id = parseInt(req.params.id, 10);

    const deleted = await one('DELETE FROM vehicle_feature_catalog WHERE id = $1 AND tenant_id = $2 RETURNING id, label', [id, tenantId]);
    if (!deleted) return res.status(404).json({ error: 'Feature not found' });
    res.json({ success: true, deleted });
  })
);

// ============================================================================
// 4. FINANCE PARTNERS
// ============================================================================
router.get(
  '/finance-partners',
  requirePermission('vehicles:read'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const partners = await many(`
      SELECT * FROM vehicle_finance_partners
      WHERE tenant_id = $1
      ORDER BY sort_order ASC, name ASC
    `, [tenantId]);

    res.json(partners);
  })
);

router.post(
  '/finance-partners',
  requirePermission('vehicle_catalog:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const { name, type, logo_url, min_down_payment_pct, max_term_months, interest_rate_pct, notes, sort_order, active } = req.body;

    if (!name || !name.trim()) return res.status(400).json({ error: 'Partner name is required' });

    const partner = await one(`
      INSERT INTO vehicle_finance_partners (
        tenant_id, name, type, logo_url, min_down_payment_pct, max_term_months, interest_rate_pct, notes, sort_order, active, created_at, updated_at
      )
      VALUES ($1, $2, COALESCE($3, 'bank'), $4, COALESCE($5, 20.00), COALESCE($6, 60), COALESCE($7, 18.00), $8, COALESCE($9, 0), COALESCE($10, true), now(), now())
      RETURNING *
    `, [
      tenantId, name.trim(), type, logo_url || null, min_down_payment_pct, max_term_months, interest_rate_pct, notes || null, sort_order, active
    ]);

    await logActivity(req.user.id, 'create_partner', 'finance_partner', partner.id, `${req.user.name} added finance partner ${partner.name}`, null, tenantId);
    res.status(201).json(partner);
  })
);

router.put(
  '/finance-partners/:id',
  requirePermission('vehicle_catalog:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const id = parseInt(req.params.id, 10);

    const { clause, values, nextIndex } = buildUpdate(req.body, [
      'name', 'type', 'logo_url', 'min_down_payment_pct', 'max_term_months', 'interest_rate_pct', 'notes', 'sort_order', 'active'
    ]);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });

    values.push(id);
    values.push(tenantId);

    const updated = await one(`
      UPDATE vehicle_finance_partners SET ${clause}, updated_at = now()
      WHERE id = $${nextIndex} AND tenant_id = $${nextIndex + 1}
      RETURNING *
    `, values);

    if (!updated) return res.status(404).json({ error: 'Finance partner not found' });
    res.json(updated);
  })
);

router.delete(
  '/finance-partners/:id',
  requirePermission('vehicle_catalog:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const id = parseInt(req.params.id, 10);

    const deleted = await one('DELETE FROM vehicle_finance_partners WHERE id = $1 AND tenant_id = $2 RETURNING id, name', [id, tenantId]);
    if (!deleted) return res.status(404).json({ error: 'Finance partner not found' });
    res.json({ success: true, deleted });
  })
);

export default router;
