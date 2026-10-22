import { Router } from 'express';
import { one, many, query, withTransaction } from '../db.js';
import { authRequired, requireRole, requirePermission } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';
import { requirePropertyQuota } from '../middleware/planLimits.js';
import { matchAndNotifyPropertyAlerts } from '../services/propertyAlertMatcher.js';
import { validateTenantForeignKeys } from '../util/tenantGuard.js';
import { isPrivilegedRole, assertCanReassignAgent } from '../util/roleGuard.js';

const router = Router();
router.use(authRequired);

const UPDATABLE = [
  'ref_code', 'title', 'type', 'listing_type', 'price', 'currency', 'location', 'address', 'neighborhood',
  'bedrooms', 'bathrooms', 'floor', 'size_sqft', 'year_built', 'parking', 'furnished',
  'description', 'features', 'status', 'featured', 'published', 'listing_expiry',
  'lead_source', 'latitude', 'longitude', 'agent_id', 'owner_id',
];

// GET /api/properties  — list with search + filters + pagination
router.get(
  '/',
  requirePermission('properties:read'),
  asyncHandler(async (req, res) => {
    const {
      q, type, status, listing_type, agent_id, owner_id, min_price, max_price,
      bedrooms, featured, published, sort = 'created_at', order = 'desc',
      limit = 50, offset = 0,
    } = req.query;

    const conds = [];
    const vals = [];
    // Each ? in the template consumes one value, in order.
    const add = (sqlTemplate, ...vs) => {
      let base = vals.length;
      let k = 0;
      conds.push(sqlTemplate.replace(/\?/g, () => `$${base + ++k}`));
      vals.push(...vs);
    };

    if (req.tenantId) {
      add('p.tenant_id = ?', req.tenantId);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      add('p.tenant_id = ?', req.query.tenant_id);
    }

    if (q)
      add(
        `(p.title || ' ' || COALESCE(p.location,'') || ' ' || COALESCE(p.address,'') || ' ' || COALESCE(p.ref_code,'')) ILIKE ?`,
        `%${q}%`
      );
    if (type) add('p.type = ?', type);
    if (status) add('p.status = ?', status);
    if (listing_type) add('p.listing_type = ?', listing_type);
    if (agent_id) add('p.agent_id = ?', agent_id);
    if (owner_id) add('p.owner_id = ?', owner_id);
    if (min_price) add('p.price >= ?', min_price);
    if (max_price) add('p.price <= ?', max_price);
    if (bedrooms) add('p.bedrooms >= ?', bedrooms);
    if (featured !== undefined) add('p.featured = ?', featured === 'true');
    if (published !== undefined) add('p.published = ?', published === 'true');

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const sortCol = UPDATABLE.includes(sort) || ['created_at', 'price', 'views'].includes(sort) ? sort : 'created_at';
    const sortDir = order === 'asc' ? 'ASC' : 'DESC';

    vals.push(limit); const limIdx = vals.length;
    vals.push(offset); const offIdx = vals.length;

    const items = await many(
      `SELECT p.*, u.name AS agent_name, u.avatar_url AS agent_avatar,
              c.name AS owner_name, c.phone AS owner_phone, c.email AS owner_email,
              (SELECT url FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo'
               ORDER BY f.sort_order LIMIT 1) AS cover,
              (SELECT COALESCE(thumbnail_url, variants->'thumbnail'->>'url', url) FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo'
               ORDER BY f.sort_order LIMIT 1) AS cover_thumbnail,
              (SELECT variants FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo'
               ORDER BY f.sort_order LIMIT 1) AS cover_variants
       FROM properties p
       LEFT JOIN users u ON u.id = p.agent_id
       LEFT JOIN clients c ON c.id = p.owner_id
       ${where}
       ORDER BY p.${sortCol} ${sortDir}
       LIMIT $${limIdx} OFFSET $${offIdx}`,
      vals
    );

    const countVals = vals.slice(0, vals.length - 2);
    const { rows: cr } = await query(`SELECT COUNT(*)::int AS total FROM properties p ${where}`, countVals);
    res.json({ items, total: cr[0].total });
  })
);

// GET /api/properties/map  — lightweight list for the map view
router.get(
  '/map',
  requirePermission('properties:read'),
  asyncHandler(async (req, res) => {
    const conds = ['p.latitude IS NOT NULL', 'p.longitude IS NOT NULL'];
    const vals = [];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`p.tenant_id = $${vals.length}`);
    }
    const where = `WHERE ${conds.join(' AND ')}`;
    const rows = await many(
      `SELECT p.id, p.title, p.price, p.type, p.status, p.listing_type, p.location,
              p.latitude, p.longitude, u.name AS agent_name,
              (SELECT url FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo'
               ORDER BY f.sort_order LIMIT 1) AS cover,
              (SELECT COALESCE(thumbnail_url, variants->'thumbnail'->>'url', url) FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo'
               ORDER BY f.sort_order LIMIT 1) AS cover_thumbnail
        FROM properties p LEFT JOIN users u ON u.id = p.agent_id
        ${where}`,
      vals
    );
    res.json(rows);
  })
);

// GET /api/properties/:id — full details incl. media & documents
router.get(
  '/:id',
  requirePermission('properties:read'),
  asyncHandler(async (req, res) => {
    const conds = ['p.id = $1'];
    const vals = [req.params.id];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`p.tenant_id = $${vals.length}`);
    }

    const property = await one(
      `SELECT p.*, u.name AS agent_name, u.avatar_url AS agent_avatar, u.email AS agent_email,
              c.name AS owner_name, c.phone AS owner_phone, c.email AS owner_email
       FROM properties p
       LEFT JOIN users u ON u.id = p.agent_id
       LEFT JOIN clients c ON c.id = p.owner_id
       WHERE ${conds.join(' AND ')}`,
      vals
    );
    if (!property) return res.status(404).json({ error: 'Property not found' });

    const files = await many(
      `SELECT * FROM files WHERE entity_type='property' AND entity_id=$1 AND (tenant_id = $2 OR tenant_id IS NULL) ORDER BY category, sort_order, created_at`,
      [req.params.id, property.tenant_id]
    );
    property.photos = files.filter((f) => f.category === 'photo');
    property.videos = files.filter((f) => f.category === 'video');
    property.floorplans = files.filter((f) => f.category === 'floorplan');
    property.documents = files.filter((f) => f.category === 'document');
    res.json(property);
  })
);

// POST /api/properties
router.post(
  '/',
  requirePermission('properties:write'),
  requirePropertyQuota,
  asyncHandler(async (req, res) => {
    const b = req.body;
    const tenantId = req.tenantId || b.tenant_id;
    if (!tenantId) return res.status(400).json({ error: 'Tenant organization is required' });

    // Operational roles (e.g. agents) cannot assign listings to other agents or set featured
    let agentId = b.agent_id;
    if (!isPrivilegedRole(req.user)) {
      if (b.agent_id && Number(b.agent_id) !== Number(req.user.id)) {
        return res.status(403).json({ error: 'Agents cannot assign property listings to another agent' });
      }
      agentId = req.user.role === 'agent' ? req.user.id : (b.agent_id || null);
      if (b.featured === true) {
        return res.status(403).json({ error: 'Only administrators can mark properties as featured' });
      }
    } else {
      agentId = b.agent_id || null;
    }

    await validateTenantForeignKeys({
      owner_id: ['owner', b.owner_id],
      agent_id: ['agent', agentId],
      project_id: ['project', b.project_id]
    }, tenantId);

    const ownerId = b.owner_id || null;

    if (b.ref_code && typeof b.ref_code === 'string' && b.ref_code.trim()) {
      const existing = await one(
        'SELECT id FROM properties WHERE tenant_id = $1 AND ref_code = $2',
        [tenantId, b.ref_code.trim()]
      );
      if (existing) {
        return res.status(400).json({
          error: `Reference code "${b.ref_code.trim()}" is already in use for this organization.`
        });
      }
    }

    let property;
    try {
      property = await withTransaction(async (client) => {
        const { rows } = await client.query(
          `INSERT INTO properties
            (title,type,listing_type,price,currency,location,address,neighborhood,bedrooms,bathrooms,floor,
             size_sqft,year_built,parking,furnished,description,features,status,featured,published,
             listing_expiry,lead_source,latitude,longitude,agent_id,owner_id,tenant_id,ref_code)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28)
           RETURNING *`,
          [
            b.title, b.type || 'house', b.listing_type || 'sale', b.price || 0, b.currency || 'ETB', b.location, b.address,
            b.neighborhood, b.bedrooms || 0, b.bathrooms || 0, b.floor || null, b.size_sqft || null,
            b.year_built || null, b.parking || 0, b.furnished || false, b.description,
            Array.isArray(b.features) ? b.features : [], b.status || 'available', b.featured || false,
            b.published !== undefined ? b.published : true, b.listing_expiry || null, b.lead_source,
            b.latitude || null, b.longitude || null, agentId, ownerId, tenantId,
            b.ref_code && typeof b.ref_code === 'string' && b.ref_code.trim() ? b.ref_code.trim() : null
          ]
        );
        let inserted = rows[0];
        if (!inserted.ref_code) {
          const autoRef = `HV-${1000 + inserted.id}`;
          const updatedRes = await client.query(
            'UPDATE properties SET ref_code = $1 WHERE id = $2 RETURNING *',
            [autoRef, inserted.id]
          );
          inserted = updatedRes.rows[0];
        }
        return inserted;
      });
    } catch (err) {
      if (err.code === '23505' && (err.constraint === 'properties_tenant_ref_code_idx' || err.constraint === 'properties_ref_code_key')) {
        return res.status(400).json({
          error: `Reference code is already in use for this organization.`
        });
      }
      throw err;
    }

    await logActivity(req.user.id, 'create', 'property', property.id, `${req.user.name} added property ${property.title}`, null, tenantId);

    // If published, trigger property alert matching for subscribed clients
    if (property.published) {
      matchAndNotifyPropertyAlerts(property).catch((err) =>
        console.error('Property alert matcher error on create:', err.message)
      );
    }

    res.status(201).json(property);
  })
);

// PUT /api/properties/:id
router.put(
  '/:id',
  requirePermission('properties:write'),
  asyncHandler(async (req, res) => {
    const existing = await one('SELECT id, agent_id, featured, tenant_id FROM properties WHERE id = $1', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Property not found' });
    if (req.tenantId && existing.tenant_id !== req.tenantId) {
      return res.status(404).json({ error: 'Property not found' });
    }

    // Role hierarchy: agents cannot reassign listings to another agent
    assertCanReassignAgent({
      caller: req.user,
      currentAgentId: existing.agent_id,
      newAgentId: req.body.agent_id,
      entityName: 'property'
    });

    // Role hierarchy: only admin/manager can toggle featured status
    if (req.body.featured !== undefined && !isPrivilegedRole(req.user)) {
      if (Boolean(req.body.featured) !== Boolean(existing.featured)) {
        return res.status(403).json({ error: 'Only administrators can change the featured status of a property' });
      }
    }

    if (req.body.owner_id !== undefined || req.body.agent_id !== undefined || req.body.project_id !== undefined) {
      await validateTenantForeignKeys({
        owner_id: ['owner', req.body.owner_id],
        agent_id: ['agent', req.body.agent_id],
        project_id: ['project', req.body.project_id]
      }, req.tenantId);
    }

    if (req.body.ref_code !== undefined && req.body.ref_code !== null && String(req.body.ref_code).trim()) {
      const cleanRefCode = String(req.body.ref_code).trim();
      const targetTenantId = req.tenantId || (await one('SELECT tenant_id FROM properties WHERE id = $1', [req.params.id]))?.tenant_id;
      if (targetTenantId) {
        const existing = await one(
          'SELECT id FROM properties WHERE tenant_id = $1 AND ref_code = $2 AND id != $3',
          [targetTenantId, cleanRefCode, req.params.id]
        );
        if (existing) {
          return res.status(400).json({
            error: `Reference code "${cleanRefCode}" is already in use for this organization.`
          });
        }
      }
    }

    const body = { ...req.body };
    if (body.features && !Array.isArray(body.features)) delete body.features;
    const { clause, values, nextIndex } = buildUpdate(body, UPDATABLE);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });
    
    values.push(req.params.id);
    let tenantScope = '';
    if (req.tenantId) {
      values.push(req.tenantId);
      tenantScope = `AND tenant_id = $${nextIndex + 1}`;
    }

    let property;
    try {
      property = await one(
        `UPDATE properties SET ${clause} WHERE id = $${nextIndex} ${tenantScope} RETURNING *`,
        values
      );
    } catch (err) {
      if (err.code === '23505' && (err.constraint === 'properties_tenant_ref_code_idx' || err.constraint === 'properties_ref_code_key')) {
        return res.status(400).json({
          error: `Reference code is already in use for this organization.`
        });
      }
      throw err;
    }
    if (!property) return res.status(404).json({ error: 'Property not found' });
    await logActivity(req.user.id, 'update', 'property', property.id, `${req.user.name} updated ${property.title}`, null, property.tenant_id);

    // If published, trigger property alert matching for subscribed clients
    if (property.published) {
      matchAndNotifyPropertyAlerts(property).catch((err) =>
        console.error('Property alert matcher error on update:', err.message)
      );
    }

    res.json(property);
  })
);

// PATCH /api/properties/:id/status
router.patch(
  '/:id/status',
  requirePermission('properties:write'),
  asyncHandler(async (req, res) => {
    const { status } = req.body;
    const vals = [status, req.params.id];
    let tenantScope = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $3';
    }
    const property = await one(`UPDATE properties SET status = $1 WHERE id = $2 ${tenantScope} RETURNING *`, vals);
    if (!property) return res.status(404).json({ error: 'Property not found' });
    await logActivity(req.user.id, 'update', 'property', property.id, `${req.user.name} changed ${property.title} status to ${status}`, null, property.tenant_id);
    res.json(property);
  })
);

// POST /api/properties/:id/view — increment view counter
router.post(
  '/:id/view',
  asyncHandler(async (req, res) => {
    const p = await one('UPDATE properties SET views = views + 1 WHERE id = $1 RETURNING views', [req.params.id]);
    res.json(p || { views: 0 });
  })
);

// DELETE /api/properties/:id
router.delete(
  '/:id',
  requirePermission('properties:delete'),
  asyncHandler(async (req, res) => {
    const vals = [req.params.id];
    let tenantScope = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $2';
    }
    const deleted = await one(`DELETE FROM properties WHERE id = $1 ${tenantScope} RETURNING id, title, tenant_id`, vals);
    if (!deleted) return res.status(404).json({ error: 'Property not found or unauthorized' });
    await logActivity(req.user.id, 'delete', 'property', req.params.id, `${req.user.name} deleted a property`, null, deleted.tenant_id);
    res.json({ ok: true });
  })
);

// POST /api/properties/:id/marketplace-request — agency submits property for public marketplace placement
router.post(
  '/:id/marketplace-request',
  requirePermission('properties:write'),
  asyncHandler(async (req, res) => {
    const { section = 'available', fee_offered = 0, notes = '' } = req.body;
    const vals = [req.params.id];
    let tenantScope = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $2';
    }

    const prop = await one(`SELECT * FROM properties WHERE id = $1 ${tenantScope}`, vals);
    if (!prop) return res.status(404).json({ error: 'Property not found' });

    const validSections = ['available', 'featured', 'projects'];
    const safeSection = validSections.includes(section) ? section : 'available';

    const updated = await one(
      `UPDATE properties
       SET marketplace_status = 'pending',
           marketplace_section = $1,
           marketplace_fee = $2,
           marketplace_notes = $3,
           marketplace_requested_at = NOW()
       WHERE id = $4
       RETURNING id, title, marketplace_status, marketplace_section, marketplace_fee, marketplace_requested_at`,
      [safeSection, Number(fee_offered) || 0, notes, prop.id]
    );

    await logActivity(
      req.user.id,
      'update',
      'property',
      prop.id,
      `${req.user.name} requested marketplace placement (${safeSection}) for "${prop.title}"`,
      null,
      prop.tenant_id
    );

    res.json({ ok: true, property: updated, message: 'Marketplace placement request submitted successfully' });
  })
);

export default router;
