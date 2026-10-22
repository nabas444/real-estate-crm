import { Router } from 'express';
import { one, many, query, withTransaction } from '../db.js';
import { authRequired, requireRole, requirePermission } from '../middleware/auth.js';
import { requirePropertyQuota, getTenantPlanAndQuotas } from '../middleware/planLimits.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';
import { validateTenantForeignKeys, verifyTenantOwnership } from '../util/tenantGuard.js';
import { isPrivilegedRole, assertCanReassignAgent, assertCanModifyAdminField } from '../util/roleGuard.js';

const router = Router();
router.use(authRequired);

// Ensure any route referencing :id belongs to caller's tenant
router.param('id', async (req, res, next, id) => {
  const numId = parseInt(id, 10);
  if (isNaN(numId)) {
    return res.status(400).json({ error: 'Invalid project ID' });
  }
  try {
    const conds = ['id = $1'];
    const vals = [numId];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push('tenant_id = $2');
    }
    const project = await one(`SELECT * FROM development_projects WHERE ${conds.join(' AND ')}`, vals);
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }
    req.project = project;
    next();
  } catch (err) {
    next(err);
  }
});

// Helper to sanitize slug
function slugify(text) {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/--+/g, '-');
}

// ----------------------------------------------------------------------------
// GET /api/projects — list projects with dynamic inventory metrics
// ----------------------------------------------------------------------------
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const {
      q,
      status,
      project_type,
      featured,
      sort = 'created_at',
      order = 'desc',
      limit = 50,
      offset = 0
    } = req.query;

    const conds = [];
    const vals = [];

    const add = (sqlTemplate, ...vs) => {
      let base = vals.length;
      let k = 0;
      conds.push(sqlTemplate.replace(/\?/g, () => `$${base + ++k}`));
      vals.push(...vs);
    };

    if (req.tenantId) {
      add('p.tenant_id = ?', req.tenantId);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      add('p.tenant_id = ?', parseInt(req.query.tenant_id, 10));
    }

    if (q) {
      add(
        `(p.name || ' ' || COALESCE(p.location,'') || ' ' || COALESCE(p.developer,'') || ' ' || COALESCE(p.description,'')) ILIKE ?`,
        `%${q}%`
      );
    }
    if (status && status !== 'all') add('p.status = ?', status);
    if (project_type && project_type !== 'all') add('p.project_type = ?', project_type);
    if (featured !== undefined && featured !== '') add('p.featured = ?', featured === 'true');

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const safeSortCols = ['created_at', 'name', 'construction_progress', 'starting_price', 'status'];
    const sortCol = safeSortCols.includes(sort) ? sort : 'created_at';
    const sortDir = order === 'asc' ? 'ASC' : 'DESC';

    vals.push(Number(limit) || 50); const limIdx = vals.length;
    vals.push(Number(offset) || 0); const offIdx = vals.length;

    const items = await many(
      `SELECT 
        p.*,
        u.name AS lead_agent_name,
        u.avatar_url AS lead_agent_avatar,
        -- Calculated dynamic unit inventory
        COUNT(u_prop.id)::int AS total_units_count,
        COUNT(u_prop.id) FILTER (WHERE u_prop.status = 'available')::int AS available_units_count,
        COUNT(u_prop.id) FILTER (WHERE u_prop.status = 'reserved')::int AS reserved_units_count,
        COUNT(u_prop.id) FILTER (WHERE u_prop.status = 'sold')::int AS sold_units_count,
        -- Financial aggregate calculations
        COALESCE(SUM(u_prop.price), 0)::numeric AS total_project_value,
        COALESCE(SUM(u_prop.price) FILTER (WHERE u_prop.status = 'sold'), 0)::numeric AS sold_value,
        COALESCE(SUM(u_prop.price) FILTER (WHERE u_prop.status = 'reserved'), 0)::numeric AS reserved_value,
        COALESCE(SUM(u_prop.price) FILTER (WHERE u_prop.status = 'available'), 0)::numeric AS available_value,
        -- Buildings count
        (SELECT COUNT(*)::int FROM development_buildings b WHERE b.project_id = p.id) AS buildings_count,
        -- Phases count
        (SELECT COUNT(*)::int FROM development_phases ph WHERE ph.project_id = p.id) AS phases_count
       FROM development_projects p
       LEFT JOIN users u ON u.id = p.lead_agent_id
       LEFT JOIN properties u_prop ON u_prop.project_id = p.id
       ${where}
       GROUP BY p.id, u.name, u.avatar_url
       ORDER BY p.${sortCol} ${sortDir}
       LIMIT $${limIdx} OFFSET $${offIdx}`,
      vals
    );

    const countVals = vals.slice(0, vals.length - 2);
    const { rows: cr } = await query(
      `SELECT COUNT(*)::int AS total FROM development_projects p ${where}`,
      countVals
    );

    res.json({ items, total: cr[0]?.total || 0 });
  })
);

// ----------------------------------------------------------------------------
// GET /api/projects/:id — 360° comprehensive project details
// ----------------------------------------------------------------------------
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const conds = ['p.id = $1'];
    const vals = [id];

    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push('p.tenant_id = $2');
    }

    const project = await one(
      `SELECT 
        p.*,
        u.name AS lead_agent_name,
        u.avatar_url AS lead_agent_avatar,
        u.email AS lead_agent_email,
        u.phone AS lead_agent_phone,
        o.name AS organization_name,
        -- Calculated dynamic inventory
        COUNT(u_prop.id)::int AS total_units_count,
        COUNT(u_prop.id) FILTER (WHERE u_prop.status = 'available')::int AS available_units_count,
        COUNT(u_prop.id) FILTER (WHERE u_prop.status = 'reserved')::int AS reserved_units_count,
        COUNT(u_prop.id) FILTER (WHERE u_prop.status = 'sold')::int AS sold_units_count,
        -- Financial aggregate calculations
        COALESCE(SUM(u_prop.price), 0)::numeric AS total_project_value,
        COALESCE(SUM(u_prop.price) FILTER (WHERE u_prop.status = 'sold'), 0)::numeric AS sold_value,
        COALESCE(SUM(u_prop.price) FILTER (WHERE u_prop.status = 'reserved'), 0)::numeric AS reserved_value,
        COALESCE(SUM(u_prop.price) FILTER (WHERE u_prop.status = 'available'), 0)::numeric AS available_value
       FROM development_projects p
       LEFT JOIN organizations o ON o.id = p.tenant_id
       LEFT JOIN users u ON u.id = p.lead_agent_id
       LEFT JOIN properties u_prop ON u_prop.project_id = p.id
       WHERE ${conds.join(' AND ')}
       GROUP BY p.id, u.name, u.avatar_url, u.email, u.phone, o.name`,
      vals
    );

    if (!project) {
      return res.status(404).json({ error: 'Development project not found' });
    }

    // Parallel retrieval of related structures
    const [phases, buildings, units, updates, assignedAgents, paymentPlans, reservations, reviews, media] =
      await Promise.all([
        // Phases
        many(
          `SELECT * FROM development_phases WHERE project_id = $1 ORDER BY start_date ASC NULLS LAST, id ASC`,
          [id]
        ),
        // Buildings with unit statistics
        many(
          `SELECT b.*,
                  COUNT(p.id)::int AS units_count,
                  COUNT(p.id) FILTER (WHERE p.status = 'available')::int AS available_units,
                  COUNT(p.id) FILTER (WHERE p.status = 'reserved')::int AS reserved_units,
                  COUNT(p.id) FILTER (WHERE p.status = 'sold')::int AS sold_units
           FROM development_buildings b
           LEFT JOIN properties p ON p.building_id = b.id
           WHERE b.project_id = $1
           GROUP BY b.id
           ORDER BY b.id ASC`,
          [id]
        ),
        // Units
        many(
          `SELECT p.id, p.ref_code, p.title, p.price, p.status, p.unit_number, p.unit_type,
                  p.floor, p.bedrooms, p.bathrooms, p.size_sqft, p.description, p.features,
                  p.building_id, b.name AS building_name, b.building_code,
                  p.phase_id, ph.name AS phase_name,
                  (SELECT url FROM files f WHERE f.entity_type = 'property' AND f.entity_id = p.id AND f.category = 'photo' LIMIT 1) AS cover
           FROM properties p
           LEFT JOIN development_buildings b ON b.id = p.building_id
           LEFT JOIN development_phases ph ON ph.id = p.phase_id
           WHERE p.project_id = $1
           ORDER BY p.floor ASC NULLS LAST, p.unit_number ASC, p.id ASC`,
          [id]
        ),
        // Construction Updates / Timeline
        many(
          `SELECT cu.*, u.name AS author_name, u.avatar_url AS author_avatar
           FROM construction_updates cu
           LEFT JOIN users u ON u.id = cu.created_by
           WHERE cu.project_id = $1
           ORDER BY cu.update_date DESC, cu.created_at DESC`,
          [id]
        ),
        // Assigned agents
        many(
          `SELECT pa.id AS assignment_id, pa.role AS assignment_role, pa.created_at AS assigned_at,
                  u.id, u.name, u.email, u.phone, u.title, u.avatar_url, u.role
           FROM project_agents pa
           JOIN users u ON u.id = pa.user_id
           WHERE pa.project_id = $1
           ORDER BY pa.role = 'lead_agent' DESC, u.name ASC`,
          [id]
        ),
        // Payment plans
        many(
          `SELECT * FROM payment_plans WHERE project_id = $1 ORDER BY is_default DESC, id ASC`,
          [id]
        ),
        // Reservations
        many(
          `SELECT r.*,
                  p.unit_number, p.title AS property_title,
                  c.name AS client_name, c.email AS client_email, c.phone AS client_phone,
                  l.name AS lead_name,
                  u.name AS agent_name
           FROM unit_reservations r
           JOIN properties p ON p.id = r.property_id
           LEFT JOIN clients c ON c.id = r.client_id
           LEFT JOIN leads l ON l.id = r.lead_id
           LEFT JOIN users u ON u.id = r.agent_id
           WHERE r.project_id = $1
           ORDER BY r.created_at DESC`,
          [id]
        ),
        // Reviews
        many(
          `SELECT * FROM reviews 
           WHERE target_type = 'project' AND target_id = $1
           ORDER BY created_at DESC`,
          [id]
        ),
        // Project Media & Docs
        many(
          `SELECT * FROM files 
           WHERE entity_type = 'project' AND entity_id = $1 AND (tenant_id = $2 OR tenant_id IS NULL)
           ORDER BY sort_order ASC, created_at DESC`,
          [id, project.tenant_id]
        )
      ]);

    res.json({
      project,
      phases,
      buildings,
      units,
      updates,
      assignedAgents,
      paymentPlans,
      reservations,
      reviews,
      media
    });
  })
);

// ----------------------------------------------------------------------------
// POST /api/projects — create new development project
// ----------------------------------------------------------------------------
router.post(
  '/',
  requirePermission('projects:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || (req.isSuperAdmin && req.body.tenant_id) || 1;
    const {
      name,
      description,
      project_type = 'residential',
      status = 'planning',
      developer,
      location,
      address,
      latitude,
      longitude,
      total_area,
      total_buildings = 1,
      total_units = 0,
      construction_progress = 0,
      start_date,
      expected_completion_date,
      starting_price = 0,
      currency = 'USD',
      featured = false,
      published = true,
      lead_agent_id,
      amenities = [],
      cover_image
    } = req.body;

    let targetLeadAgentId = lead_agent_id;
    if (!isPrivilegedRole(req.user)) {
      if (lead_agent_id && Number(lead_agent_id) !== Number(req.user.id)) {
        return res.status(403).json({ error: 'Agents cannot assign other users as project lead agents' });
      }
      if (featured) {
        return res.status(403).json({ error: 'Only administrators and managers can mark projects as featured' });
      }
      targetLeadAgentId = lead_agent_id || req.user.id;
    }

    if (targetLeadAgentId) {
      await verifyTenantOwnership('agent', targetLeadAgentId, tenantId);
    }

    if (!name?.trim()) {
      return res.status(400).json({ error: 'Project name is required' });
    }

    const baseSlug = slugify(name);
    let slug = baseSlug;
    let counter = 1;
    while (true) {
      const existing = await one(
        'SELECT id FROM development_projects WHERE tenant_id = $1 AND slug = $2',
        [tenantId, slug]
      );
      if (!existing) break;
      slug = `${baseSlug}-${counter++}`;
    }

    const created = await one(
      `INSERT INTO development_projects (
        tenant_id, name, slug, description, project_type, status, developer,
        location, address, latitude, longitude, total_area, total_buildings,
        total_units, construction_progress, start_date, expected_completion_date,
        starting_price, currency, featured, published, lead_agent_id,
        amenities, cover_image
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12, $13,
        $14, $15, $16, $17,
        $18, $19, $20, $21, $22,
        $23, $24
      ) RETURNING *`,
      [
        tenantId,
        name.trim(),
        slug,
        description || '',
        project_type,
        status,
        developer || '',
        location || '',
        address || '',
        latitude ? parseFloat(latitude) : null,
        longitude ? parseFloat(longitude) : null,
        total_area ? parseFloat(total_area) : null,
        parseInt(total_buildings, 10) || 1,
        parseInt(total_units, 10) || 0,
        Math.min(100, Math.max(0, parseInt(construction_progress, 10) || 0)),
        start_date || null,
        expected_completion_date || null,
        parseFloat(starting_price) || 0,
        currency || 'USD',
        Boolean(featured),
        Boolean(published),
        targetLeadAgentId ? parseInt(targetLeadAgentId, 10) : null,
        Array.isArray(amenities) ? amenities : [],
        cover_image || null
      ]
    );

    // If lead agent was specified, assign to project_agents
    if (targetLeadAgentId) {
      await query(
        `INSERT INTO project_agents (tenant_id, project_id, user_id, role)
         VALUES ($1, $2, $3, 'lead_agent')
         ON CONFLICT (project_id, user_id) DO NOTHING`,
        [tenantId, created.id, targetLeadAgentId]
      );
    }

    await logActivity({
      userId: req.user?.id,
      action: 'create',
      entityType: 'development_project',
      entityId: created.id,
      description: `Created development project "${created.name}"`,
      tenantId,
    });

    res.status(201).json(created);
  })
);

// ----------------------------------------------------------------------------
// PUT /api/projects/:id — update project information
// ----------------------------------------------------------------------------
router.put(
  '/:id',
  requirePermission('projects:write'),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const conds = ['id = $1'];
    const checkVals = [id];
    if (req.tenantId) {
      checkVals.push(req.tenantId);
      conds.push('tenant_id = $2');
    }

    const existing = await one(`SELECT * FROM development_projects WHERE ${conds.join(' AND ')}`, checkVals);
    if (!existing) {
      return res.status(404).json({ error: 'Project not found' });
    }

    // Role hierarchy: agents cannot reassign project lead agent or featured status
    assertCanReassignAgent({
      caller: req.user,
      currentAgentId: existing.lead_agent_id,
      newAgentId: req.body.lead_agent_id,
      entityName: 'project'
    });
    assertCanModifyAdminField({
      caller: req.user,
      fieldName: 'featured status',
      currentValue: existing.featured,
      newValue: req.body.featured,
      allowedRoles: ['admin', 'manager'],
      message: 'Only administrators and managers can modify project featured status'
    });

    const UPDATABLE = [
      'name', 'description', 'project_type', 'status', 'developer', 'location',
      'address', 'latitude', 'longitude', 'total_area', 'total_buildings', 'total_units',
      'construction_progress', 'start_date', 'expected_completion_date', 'actual_completion_date',
      'starting_price', 'currency', 'featured', 'published', 'lead_agent_id', 'amenities', 'cover_image'
    ];

    const fields = {};
    for (const key of UPDATABLE) {
      if (req.body[key] !== undefined) {
        fields[key] = req.body[key];
      }
    }

    if (fields.construction_progress !== undefined) {
      fields.construction_progress = Math.min(100, Math.max(0, parseInt(fields.construction_progress, 10) || 0));
    }

    if (fields.lead_agent_id !== undefined && fields.lead_agent_id !== null) {
      await verifyTenantOwnership('agent', fields.lead_agent_id, req.tenantId || existing.tenant_id);
    }

    const { clause, values } = buildUpdate(fields);
    if (!clause) {
      return res.json(existing);
    }

    values.push(id);
    const updated = await one(
      `UPDATE development_projects SET ${clause} WHERE id = $${values.length} RETURNING *`,
      values
    );

    // If construction progress changed, log update if not explicitly done
    if (
      fields.construction_progress !== undefined &&
      fields.construction_progress !== existing.construction_progress
    ) {
      await query(
        `INSERT INTO construction_updates (
          tenant_id, project_id, title, description, progress_percentage, previous_percentage, update_date, created_by
        ) VALUES ($1, $2, $3, $4, $5, $6, CURRENT_DATE, $7)`,
        [
          existing.tenant_id,
          id,
          `Construction Progress Adjusted: ${fields.construction_progress}%`,
          `Updated by ${req.user.name}`,
          fields.construction_progress,
          existing.construction_progress,
          req.user.id
        ]
      );
    }

    await logActivity({
      userId: req.user?.id,
      action: 'update',
      entityType: 'development_project',
      entityId: id,
      description: `Updated development project "${updated.name}"`,
      tenantId: req.tenantId || updated.tenant_id,
    });

    res.json(updated);
  })
);

// ----------------------------------------------------------------------------
// DELETE /api/projects/:id — delete project
// ----------------------------------------------------------------------------
router.delete(
  '/:id',
  requireRole('admin', 'super_admin'),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const conds = ['id = $1'];
    const vals = [id];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push('tenant_id = $2');
    }

    const existing = await one(`SELECT * FROM development_projects WHERE ${conds.join(' AND ')}`, vals);
    if (!existing) {
      return res.status(404).json({ error: 'Project not found' });
    }

    await query('DELETE FROM development_projects WHERE id = $1', [id]);
    await logActivity({
      userId: req.user?.id,
      action: 'delete',
      entityType: 'development_project',
      entityId: id,
      description: `Deleted project "${existing.name}"`,
      tenantId: req.tenantId || existing.tenant_id,
    });

    res.json({ ok: true, deleted: existing.name });
  })
);

// ----------------------------------------------------------------------------
// POST /api/projects/:id/progress — dedicated progress update with note
// ----------------------------------------------------------------------------
router.post(
  '/:id/progress',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { progress, title, description, images = [] } = req.body;

    const proj = await one('SELECT * FROM development_projects WHERE id = $1', [id]);
    if (!proj) return res.status(404).json({ error: 'Project not found' });

    const newProgress = Math.min(100, Math.max(0, parseInt(progress, 10)));
    const prevProgress = proj.construction_progress;

    // Update project progress and auto-transition status if 100%
    let nextStatus = proj.status;
    if (newProgress >= 100 && proj.status === 'under_development') {
      nextStatus = 'near_completion';
    }

    await query(
      `UPDATE development_projects SET construction_progress = $1, status = $2 WHERE id = $3`,
      [newProgress, nextStatus, id]
    );

    // Insert update record
    const updateRecord = await one(
      `INSERT INTO construction_updates (
        tenant_id, project_id, title, description, progress_percentage, previous_percentage, update_date, images, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, CURRENT_DATE, $7, $8) RETURNING *`,
      [
        proj.tenant_id,
        id,
        title || `Construction reached ${newProgress}%`,
        description || '',
        newProgress,
        prevProgress,
        Array.isArray(images) ? images : [],
        req.user.id
      ]
    );

    await logActivity({
      userId: req.user?.id,
      action: 'update',
      entityType: 'construction_update',
      entityId: updateRecord.id,
      description: `Logged construction update for "${proj.name}" (${prevProgress}% -> ${newProgress}%)`,
      tenantId: req.tenantId || proj.tenant_id,
    });

    res.json({ ok: true, progress: newProgress, update: updateRecord });
  })
);

// ----------------------------------------------------------------------------
// PHASES MANAGEMENT: /api/projects/:id/phases
// ----------------------------------------------------------------------------
router.post(
  '/:id/phases',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { name, description, status = 'planning', progress = 0, start_date, expected_completion_date } = req.body;

    const proj = await one('SELECT * FROM development_projects WHERE id = $1', [id]);
    if (!proj) return res.status(404).json({ error: 'Project not found' });

    const phase = await one(
      `INSERT INTO development_phases (
        tenant_id, project_id, name, description, status, progress, start_date, expected_completion_date
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [
        proj.tenant_id,
        id,
        name,
        description || '',
        status,
        Math.min(100, Math.max(0, parseInt(progress, 10) || 0)),
        start_date || null,
        expected_completion_date || null
      ]
    );

    res.status(201).json(phase);
  })
);

router.put(
  '/:id/phases/:phaseId',
  asyncHandler(async (req, res) => {
    const { phaseId, id } = req.params;
    const { name, description, status, progress, start_date, expected_completion_date } = req.body;

    const fields = {};
    if (name !== undefined) fields.name = name;
    if (description !== undefined) fields.description = description;
    if (status !== undefined) fields.status = status;
    if (progress !== undefined) fields.progress = Math.min(100, Math.max(0, parseInt(progress, 10) || 0));
    if (start_date !== undefined) fields.start_date = start_date || null;
    if (expected_completion_date !== undefined) fields.expected_completion_date = expected_completion_date || null;

    const { clause, values } = buildUpdate(fields);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });

    values.push(phaseId, id);
    const updated = await one(
      `UPDATE development_phases SET ${clause} WHERE id = $${values.length - 1} AND project_id = $${values.length} RETURNING *`,
      values
    );
    if (!updated) return res.status(404).json({ error: 'Phase not found' });

    res.json(updated);
  })
);

router.delete(
  '/:id/phases/:phaseId',
  asyncHandler(async (req, res) => {
    const { phaseId, id } = req.params;
    const deleted = await one('DELETE FROM development_phases WHERE id = $1 AND project_id = $2 RETURNING id', [phaseId, id]);
    if (!deleted) return res.status(404).json({ error: 'Phase not found' });
    res.json({ ok: true });
  })
);

// ----------------------------------------------------------------------------
// BUILDINGS MANAGEMENT: /api/projects/:id/buildings
// ----------------------------------------------------------------------------
router.post(
  '/:id/buildings',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { name, building_code, description, floors = 1, total_units = 0, status = 'under_development', construction_progress = 0, phase_id } = req.body;

    const proj = await one('SELECT * FROM development_projects WHERE id = $1', [id]);
    if (!proj) return res.status(404).json({ error: 'Project not found' });

    const building = await one(
      `INSERT INTO development_buildings (
        tenant_id, project_id, phase_id, name, building_code, description, floors, total_units, status, construction_progress
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
      [
        proj.tenant_id,
        id,
        phase_id || null,
        name,
        building_code || '',
        description || '',
        parseInt(floors, 10) || 1,
        parseInt(total_units, 10) || 0,
        status,
        Math.min(100, Math.max(0, parseInt(construction_progress, 10) || 0))
      ]
    );

    res.status(201).json(building);
  })
);

router.put(
  '/:id/buildings/:buildingId',
  asyncHandler(async (req, res) => {
    const { buildingId, id } = req.params;
    const { name, building_code, description, floors, total_units, status, construction_progress, phase_id } = req.body;

    const fields = {};
    if (name !== undefined) fields.name = name;
    if (building_code !== undefined) fields.building_code = building_code;
    if (description !== undefined) fields.description = description;
    if (floors !== undefined) fields.floors = parseInt(floors, 10) || 1;
    if (total_units !== undefined) fields.total_units = parseInt(total_units, 10) || 0;
    if (status !== undefined) fields.status = status;
    if (construction_progress !== undefined) fields.construction_progress = Math.min(100, Math.max(0, parseInt(construction_progress, 10) || 0));
    if (phase_id !== undefined) fields.phase_id = phase_id || null;

    const { clause, values } = buildUpdate(fields);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });

    values.push(buildingId, id);
    const updated = await one(
      `UPDATE development_buildings SET ${clause} WHERE id = $${values.length - 1} AND project_id = $${values.length} RETURNING *`,
      values
    );
    if (!updated) return res.status(404).json({ error: 'Building not found' });

    res.json(updated);
  })
);

router.delete(
  '/:id/buildings/:buildingId',
  asyncHandler(async (req, res) => {
    const { buildingId, id } = req.params;
    const deleted = await one('DELETE FROM development_buildings WHERE id = $1 AND project_id = $2 RETURNING id', [buildingId, id]);
    if (!deleted) return res.status(404).json({ error: 'Building not found' });
    res.json({ ok: true });
  })
);

// ----------------------------------------------------------------------------
// UNITS MANAGEMENT: /api/projects/:id/units
// ----------------------------------------------------------------------------
router.post(
  '/:id/units',
  requirePropertyQuota,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const {
      unit_number,
      building_id,
      phase_id,
      unit_type = 'apartment',
      floor = 1,
      bedrooms = 1,
      bathrooms = 1,
      size_sqft = 750,
      price = 100000,
      status = 'available',
      description,
      features = [],
      published = true
    } = req.body;

    const proj = await one('SELECT * FROM development_projects WHERE id = $1', [id]);
    if (!proj) return res.status(404).json({ error: 'Project not found' });

    const refCode = `PRJ-${id}-${unit_number}`;

    const unit = await one(
      `INSERT INTO properties (
        tenant_id, project_id, building_id, phase_id, unit_number, unit_type,
        ref_code, title, type, listing_type, price, location, address,
        bedrooms, bathrooms, floor, size_sqft, description, features,
        status, development_status, published, is_project_unit, agent_id
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, 'apartment', 'sale', $9, $10, $11,
        $12, $13, $14, $15, $16, $17,
        $18, 'under_construction', $19, true, $20
      ) RETURNING *`,
      [
        proj.tenant_id,
        id,
        building_id ? parseInt(building_id, 10) : null,
        phase_id ? parseInt(phase_id, 10) : null,
        unit_number,
        unit_type,
        refCode,
        `${proj.name} - Unit ${unit_number} (${unit_type.replace('_', ' ').toUpperCase()})`,
        parseFloat(price) || 0,
        proj.location || '',
        proj.address || '',
        parseInt(bedrooms, 10) || 0,
        parseFloat(bathrooms) || 1,
        parseInt(floor, 10) || 1,
        parseFloat(size_sqft) || null,
        description || '',
        Array.isArray(features) ? features : [],
        status,
        Boolean(published),
        proj.lead_agent_id
      ]
    );

    res.status(201).json(unit);
  })
);

// Batch unit generation for multi-floor buildings
router.post(
  '/:id/units/batch',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const {
      building_id,
      phase_id,
      from_floor = 1,
      to_floor = 5,
      units_per_floor = 4,
      unit_prefix = '',
      unit_type = '2_bedroom',
      bedrooms = 2,
      bathrooms = 2,
      size_sqft = 1100,
      base_price = 140000,
      price_per_floor_increment = 2000
    } = req.body;

    const proj = await one('SELECT * FROM development_projects WHERE id = $1', [id]);
    if (!proj) return res.status(404).json({ error: 'Project not found' });

    const fStart = parseInt(from_floor, 10);
    const fEnd = parseInt(to_floor, 10);
    const uPerFloor = parseInt(units_per_floor, 10);
    const requestedUnits = Math.max(0, (fEnd - fStart + 1) * uPerFloor);

    // Enforce listing quota for batch creation
    const quota = await getTenantPlanAndQuotas(proj.tenant_id);
    if (quota && !quota.isUnlimited && quota.properties.current + requestedUnits > quota.properties.limit) {
      return res.status(403).json({
        error: `Batch unit generation would exceed listing quota (${quota.properties.current} current + ${requestedUnits} requested > ${quota.properties.limit} limit). Upgrade your plan to add these units.`,
        code: 'PLAN_LIMIT_EXCEEDED',
        resource: 'properties',
        current: quota.properties.current,
        requested: requestedUnits,
        limit: quota.properties.limit
      });
    }

    let count = 0;

    for (let fl = fStart; fl <= fEnd; fl++) {
      for (let u = 1; u <= uPerFloor; u++) {
        const uNumStr = u < 10 ? `0${u}` : `${u}`;
        const unitNumber = `${unit_prefix ? unit_prefix + '-' : ''}${fl}${uNumStr}`;
        const unitPrice = parseFloat(base_price) + (fl - fStart) * parseFloat(price_per_floor_increment);
        const refCode = `PRJ-${id}-${unitNumber}`;

        await query(
          `INSERT INTO properties (
            tenant_id, project_id, building_id, phase_id, unit_number, unit_type,
            ref_code, title, type, listing_type, price, location, address,
            bedrooms, bathrooms, floor, size_sqft, description, features,
            status, development_status, published, is_project_unit, agent_id
          ) VALUES (
            $1, $2, $3, $4, $5, $6,
            $7, $8, 'apartment', 'sale', $9, $10, $11,
            $12, $13, $14, $15, $16, ARRAY['Modern Finishes', 'Central Air Conditioning', 'Balcony'],
            'available', 'under_construction', true, true, $17
          ) ON CONFLICT (tenant_id, ref_code) DO NOTHING`,
          [
            proj.tenant_id,
            id,
            building_id ? parseInt(building_id, 10) : null,
            phase_id ? parseInt(phase_id, 10) : null,
            unitNumber,
            unit_type,
            refCode,
            `${proj.name} - Unit ${unitNumber}`,
            unitPrice,
            proj.location || '',
            proj.address || '',
            parseInt(bedrooms, 10) || 1,
            parseFloat(bathrooms) || 1,
            fl,
            parseFloat(size_sqft) || 1000,
            `Premium off-plan residence on Floor ${fl}`,
            proj.lead_agent_id
          ]
        );
        count++;
      }
    }

    res.status(201).json({ ok: true, generated_count: count });
  })
);

router.put(
  '/:id/units/:unitId',
  asyncHandler(async (req, res) => {
    const { unitId, id } = req.params;
    const { unit_number, unit_type, price, status, floor, bedrooms, bathrooms, size_sqft, description, building_id, phase_id } = req.body;

    if (building_id) {
      await verifyTenantOwnership('building', building_id, req.tenantId || req.project?.tenant_id);
    }
    if (phase_id) {
      await verifyTenantOwnership('phase', phase_id, req.tenantId || req.project?.tenant_id);
    }

    const fields = {};
    if (unit_number !== undefined) fields.unit_number = unit_number;
    if (unit_type !== undefined) fields.unit_type = unit_type;
    if (price !== undefined) fields.price = parseFloat(price) || 0;
    if (status !== undefined) fields.status = status;
    if (floor !== undefined) fields.floor = parseInt(floor, 10) || 1;
    if (bedrooms !== undefined) fields.bedrooms = parseInt(bedrooms, 10) || 0;
    if (bathrooms !== undefined) fields.bathrooms = parseFloat(bathrooms) || 1;
    if (size_sqft !== undefined) fields.size_sqft = parseFloat(size_sqft) || null;
    if (description !== undefined) fields.description = description;
    if (building_id !== undefined) fields.building_id = building_id || null;
    if (phase_id !== undefined) fields.phase_id = phase_id || null;

    const { clause, values } = buildUpdate(fields);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });

    values.push(unitId, id);
    const updated = await one(
      `UPDATE properties SET ${clause} WHERE id = $${values.length - 1} AND project_id = $${values.length} RETURNING *`,
      values
    );
    if (!updated) return res.status(404).json({ error: 'Unit not found' });

    res.json(updated);
  })
);

router.delete(
  '/:id/units/:unitId',
  asyncHandler(async (req, res) => {
    const { unitId, id } = req.params;
    const deleted = await one('DELETE FROM properties WHERE id = $1 AND project_id = $2 RETURNING id', [unitId, id]);
    if (!deleted) return res.status(404).json({ error: 'Unit not found' });
    res.json({ ok: true });
  })
);

// ----------------------------------------------------------------------------
// PAYMENT PLANS: /api/projects/:id/payment-plans
// ----------------------------------------------------------------------------
router.post(
  '/:id/payment-plans',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { name, description, deposit_percentage, construction_percentage, handover_percentage, is_default, milestones } = req.body;

    const proj = await one('SELECT * FROM development_projects WHERE id = $1', [id]);
    if (!proj) return res.status(404).json({ error: 'Project not found' });

    const plan = await one(
      `INSERT INTO payment_plans (
        tenant_id, project_id, name, description, deposit_percentage, construction_percentage, handover_percentage, is_default, milestones
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [
        proj.tenant_id,
        id,
        name,
        description || '',
        parseFloat(deposit_percentage) || 10,
        parseFloat(construction_percentage) || 40,
        parseFloat(handover_percentage) || 50,
        Boolean(is_default),
        JSON.stringify(milestones || [])
      ]
    );

    res.status(201).json(plan);
  })
);

router.put(
  '/:id/payment-plans/:planId',
  asyncHandler(async (req, res) => {
    const { planId, id } = req.params;
    const { name, description, deposit_percentage, construction_percentage, handover_percentage, is_default, milestones } = req.body;

    const fields = {};
    if (name !== undefined) fields.name = name;
    if (description !== undefined) fields.description = description;
    if (deposit_percentage !== undefined) fields.deposit_percentage = parseFloat(deposit_percentage) || 0;
    if (construction_percentage !== undefined) fields.construction_percentage = parseFloat(construction_percentage) || 0;
    if (handover_percentage !== undefined) fields.handover_percentage = parseFloat(handover_percentage) || 0;
    if (is_default !== undefined) fields.is_default = Boolean(is_default);
    if (milestones !== undefined) fields.milestones = JSON.stringify(milestones);

    const { clause, values } = buildUpdate(fields);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });

    values.push(planId, id);
    const updated = await one(
      `UPDATE payment_plans SET ${clause} WHERE id = $${values.length - 1} AND project_id = $${values.length} RETURNING *`,
      values
    );
    if (!updated) return res.status(404).json({ error: 'Payment plan not found' });

    res.json(updated);
  })
);

router.delete(
  '/:id/payment-plans/:planId',
  asyncHandler(async (req, res) => {
    const { planId, id } = req.params;
    const deleted = await one('DELETE FROM payment_plans WHERE id = $1 AND project_id = $2 RETURNING id', [planId, id]);
    if (!deleted) return res.status(404).json({ error: 'Payment plan not found' });
    res.json({ ok: true });
  })
);

// ----------------------------------------------------------------------------
// RESERVATIONS & DEAL WORKFLOW: /api/projects/:id/reservations
// ----------------------------------------------------------------------------
router.post(
  '/:id/reservations',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const {
      property_id,
      client_id,
      lead_id,
      agent_id,
      agreed_price,
      reservation_fee = 5000,
      payment_plan_id,
      expires_in_days = 14,
      notes
    } = req.body;

    await validateTenantForeignKeys({
      property_id: ['property', property_id],
      client_id: ['client', client_id],
      lead_id: ['lead', lead_id],
      agent_id: ['agent', agent_id],
      payment_plan_id: ['payment_plan', payment_plan_id]
    }, req.tenantId || req.project?.tenant_id);

    const reservationResult = await withTransaction(async (client) => {
      const projRes = await client.query('SELECT * FROM development_projects WHERE id = $1', [id]);
      const proj = projRes.rows[0];
      if (!proj) return { error: 'Project not found', status: 404 };

      // Row lock unit to prevent concurrent double reservations
      const unitRes = await client.query('SELECT * FROM properties WHERE id = $1 AND project_id = $2 FOR UPDATE', [property_id, id]);
      const unit = unitRes.rows[0];
      if (!unit) return { error: 'Unit not found in this project', status: 404 };
      if (unit.status !== 'available') {
        return { error: `Unit is not available for reservation (current status: ${unit.status})`, status: 400 };
      }

      const effectivePrice = agreed_price ? parseFloat(agreed_price) : parseFloat(unit.price);

      // 1. Create reservation record
      const resResult = await client.query(
        `INSERT INTO unit_reservations (
          tenant_id, project_id, property_id, client_id, lead_id, agent_id,
          payment_plan_id, agreed_price, reservation_fee, status,
          reservation_date, expires_at, notes
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, 'reserved',
          CURRENT_DATE, CURRENT_DATE + ($10 || ' days')::interval, $11
        ) RETURNING *`,
        [
          proj.tenant_id,
          id,
          property_id,
          client_id || null,
          lead_id || null,
          agent_id || req.user.id,
          payment_plan_id || null,
          effectivePrice,
          parseFloat(reservation_fee) || 0,
          String(expires_in_days || 14),
          notes || 'Direct reservation through development portal'
        ]
      );
      const newReservation = resResult.rows[0];

      // 2. Mark unit as RESERVED in properties table
      await client.query('UPDATE properties SET status = $1 WHERE id = $2', ['reserved', property_id]);

      return { reservation: newReservation, unit, proj, effectivePrice };
    });

    if (reservationResult.error) {
      return res.status(reservationResult.status).json({ error: reservationResult.error });
    }

    const { reservation, unit, proj, effectivePrice } = reservationResult;

    // 3. Log activity
    await logActivity({
      userId: req.user?.id,
      action: 'create',
      entityType: 'unit_reservation',
      entityId: reservation.id,
      description: `Reserved Unit ${unit.unit_number || unit.id} in "${proj.name}" for $${effectivePrice}`,
      tenantId: req.tenantId || proj.tenant_id,
    });

    res.status(201).json(reservation);
  })
);

// Update reservation status (e.g. Convert to Sold / Deal or Cancel)
router.put(
  '/:id/reservations/:resId/status',
  asyncHandler(async (req, res) => {
    const { id, resId } = req.params;
    const { status, convert_to_deal = false } = req.body;

    const transitionResult = await withTransaction(async (client) => {
      // Row lock reservation to prevent concurrent status updates
      const resQuery = await client.query('SELECT * FROM unit_reservations WHERE id = $1 AND project_id = $2 FOR UPDATE', [resId, id]);
      const reservation = resQuery.rows[0];
      if (!reservation) return { error: 'Reservation not found', status: 404 };

      let dealId = reservation.deal_id;

      if (status === 'sold' || convert_to_deal) {
        // 1. Mark unit as SOLD in properties
        await client.query('UPDATE properties SET status = $1 WHERE id = $2', ['sold', reservation.property_id]);

        // 2. Create Deal if not already created
        if (!dealId) {
          const unitRes = await client.query('SELECT * FROM properties WHERE id = $1', [reservation.property_id]);
          const projRes = await client.query('SELECT * FROM development_projects WHERE id = $1', [id]);
          const unit = unitRes.rows[0];
          const proj = projRes.rows[0];

          const dealRes = await client.query(
            `INSERT INTO deals (
              tenant_id, title, client_id, property_id, project_id, unit_reservation_id,
              agent_id, stage, value, commission, payment_status, notes
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'closed_won', $8, $9, 'paid', $10) RETURNING id`,
            [
              reservation.tenant_id,
              `Sale: ${proj?.name || 'Project'} - Unit ${unit?.unit_number || unit?.id}`,
              reservation.client_id,
              reservation.property_id,
              id,
              resId,
              reservation.agent_id || req.user.id,
              reservation.agreed_price,
              reservation.agreed_price * 0.03, // standard 3% commission
              'Off-plan sale converted from reservation.'
            ]
          );
          dealId = dealRes.rows[0].id;

          // 3. Record transaction for revenue
          await client.query(
            `INSERT INTO transactions (
              tenant_id, kind, category, amount, date, description, deal_id, property_id, project_id, agent_id, created_by
            ) VALUES ($1, 'income', 'sales_commission', $2, CURRENT_DATE, $3, $4, $5, $6, $7, $8)
             ON CONFLICT (deal_id) WHERE category = 'sales_commission' AND deal_id IS NOT NULL DO NOTHING`,
            [
              reservation.tenant_id,
              reservation.agreed_price * 0.03,
              `Commission for Off-Plan Unit ${unit?.unit_number} (${proj?.name})`,
              dealId,
              reservation.property_id,
              id,
              reservation.agent_id || req.user.id,
              req.user.id
            ]
          );
        }
      } else if (status === 'cancelled' || status === 'expired') {
        // Return unit to AVAILABLE status
        await client.query('UPDATE properties SET status = $1 WHERE id = $2', ['available', reservation.property_id]);
      }

      const updateRes = await client.query(
        `UPDATE unit_reservations 
         SET status = $1, deal_id = $2, updated_at = now()
         WHERE id = $3 RETURNING *`,
        [status, dealId, resId]
      );
      return { updated: updateRes.rows[0], reservation };
    });

    if (transitionResult.error) {
      return res.status(transitionResult.status).json({ error: transitionResult.error });
    }

    const { updated, reservation } = transitionResult;

    await logActivity({
      userId: req.user?.id,
      action: 'update',
      entityType: 'unit_reservation',
      entityId: resId,
      description: `Updated reservation status to "${status}"`,
      tenantId: req.tenantId || reservation.tenant_id,
    });

    res.json(updated);
  })
);

// ----------------------------------------------------------------------------
// AGENT ASSIGNMENTS: /api/projects/:id/agents
// ----------------------------------------------------------------------------
router.post(
  '/:id/agents',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { user_id, role = 'sales_agent' } = req.body;

    const proj = req.project || await one('SELECT * FROM development_projects WHERE id = $1', [id]);
    if (!proj) return res.status(404).json({ error: 'Project not found' });

    await verifyTenantOwnership('agent', user_id, req.tenantId || proj.tenant_id);

    const assignment = await one(
      `INSERT INTO project_agents (tenant_id, project_id, user_id, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (project_id, user_id) 
       DO UPDATE SET role = EXCLUDED.role
       RETURNING *`,
      [proj.tenant_id, id, user_id, role]
    );

    res.json(assignment);
  })
);

router.delete(
  '/:id/agents/:userId',
  asyncHandler(async (req, res) => {
    const { id, userId } = req.params;
    const deleted = await one('DELETE FROM project_agents WHERE project_id = $1 AND user_id = $2 RETURNING id', [id, userId]);
    if (!deleted) return res.status(404).json({ error: 'Agent assignment not found' });
    res.json({ ok: true });
  })
);

// ----------------------------------------------------------------------------
// GET /api/projects/:id/analytics — dynamic real-time reporting metrics
// ----------------------------------------------------------------------------
router.get(
  '/:id/analytics',
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const [statusStats, typeStats, updatesTimeline, salesTrajectory] = await Promise.all([
      // Units by status
      many(
        `SELECT status, COUNT(*)::int AS count, COALESCE(SUM(price), 0)::numeric AS volume
         FROM properties
         WHERE project_id = $1
         GROUP BY status`,
        [id]
      ),
      // Units by type
      many(
        `SELECT unit_type, COUNT(*)::int AS count, AVG(price)::numeric AS avg_price
         FROM properties
         WHERE project_id = $1
         GROUP BY unit_type
         ORDER BY count DESC`,
        [id]
      ),
      // Construction updates trajectory
      many(
        `SELECT id, title, progress_percentage, update_date
         FROM construction_updates
         WHERE project_id = $1
         ORDER BY update_date ASC`,
        [id]
      ),
      // Deals closed
      many(
        `SELECT DATE_TRUNC('month', created_at) AS month, COUNT(*)::int AS count, SUM(value)::numeric AS volume
         FROM deals
         WHERE project_id = $1 AND stage = 'closed_won'
         GROUP BY DATE_TRUNC('month', created_at)
         ORDER BY month ASC`,
        [id]
      )
    ]);

    res.json({
      statusStats,
      typeStats,
      updatesTimeline,
      salesTrajectory
    });
  })
);

export default router;
