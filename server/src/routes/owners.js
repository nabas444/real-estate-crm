import { Router } from 'express';
import { one, many, query } from '../db.js';
import { authRequired, requirePermission } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';
import { verifyTenantOwnership } from '../util/tenantGuard.js';

const router = Router();
router.use(authRequired);

const UPDATABLE = ['name', 'type', 'phone', 'email', 'address', 'company', 'notes', 'assigned_agent_id'];

// GET /api/owners — list all property owners and landlords with portfolio metrics
router.get(
  '/',
  requirePermission('clients:read'),
  asyncHandler(async (req, res) => {
    const { q, type, agent_id } = req.query;
    const conds = ["c.type IN ('owner', 'landlord', 'investor')"];
    const vals = [];

    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`c.tenant_id = $${vals.length}`);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      vals.push(req.query.tenant_id);
      conds.push(`c.tenant_id = $${vals.length}`);
    }

    if (q) {
      vals.push(`%${q}%`);
      conds.push(`(c.name ILIKE $${vals.length} OR c.phone ILIKE $${vals.length} OR c.email ILIKE $${vals.length})`);
    }
    if (type) {
      vals.push(type);
      conds.push(`c.type = $${vals.length}`);
    }
    if (agent_id) {
      vals.push(agent_id);
      conds.push(`c.assigned_agent_id = $${vals.length}`);
    }

    const where = `WHERE ${conds.join(' AND ')}`;

    const items = await many(
      `SELECT c.*, u.name AS agent_name,
              COALESCE(prop_stats.property_count, 0)::int AS property_count,
              COALESCE(prop_stats.total_portfolio_value, 0)::numeric AS total_portfolio_value,
              COALESCE(prop_stats.monthly_rental_income, 0)::numeric AS monthly_rental_income,
              COALESCE(maint_stats.active_maintenance, 0)::int AS active_maintenance
       FROM clients c
       LEFT JOIN users u ON u.id = c.assigned_agent_id
       LEFT JOIN (
         SELECT owner_id,
                COUNT(*)::int AS property_count,
                SUM(price)::numeric AS total_portfolio_value,
                SUM(CASE WHEN listing_type = 'rent' THEN price ELSE 0 END)::numeric AS monthly_rental_income
         FROM properties
         WHERE owner_id IS NOT NULL
         GROUP BY owner_id
       ) prop_stats ON prop_stats.owner_id = c.id
       LEFT JOIN (
         SELECT p.owner_id, COUNT(m.id)::int AS active_maintenance
         FROM maintenance m
         JOIN properties p ON p.id = m.property_id
         WHERE m.status NOT IN ('completed') AND p.owner_id IS NOT NULL
         GROUP BY p.owner_id
       ) maint_stats ON maint_stats.owner_id = c.id
       ${where}
       ORDER BY c.created_at DESC`,
      vals
    );

    res.json({ items });
  })
);

// GET /api/owners/:id — 360° owner view (properties, rental income, payments, maintenance, agreements)
router.get(
  '/:id',
  requirePermission('clients:read'),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const conds = ['c.id = $1'];
    const vals = [id];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`c.tenant_id = $${vals.length}`);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      vals.push(req.query.tenant_id);
      conds.push(`c.tenant_id = $${vals.length}`);
    }

    const owner = await one(
      `SELECT c.*, u.name AS agent_name
       FROM clients c
       LEFT JOIN users u ON u.id = c.assigned_agent_id
       WHERE ${conds.join(' AND ')}`,
      vals
    );
    if (!owner) return res.status(404).json({ error: 'Owner not found' });

    const tenantFilter = req.tenantId ? 'AND p.tenant_id = $2' : '';
    const subParams = req.tenantId ? [id, req.tenantId] : [id];

    // Properties owned
    owner.properties = await many(
      `SELECT p.*,
              (SELECT url FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo'
               ORDER BY f.sort_order LIMIT 1) AS cover
       FROM properties p
       WHERE p.owner_id = $1 ${tenantFilter}
       ORDER BY p.created_at DESC`,
      subParams
    );

    // Maintenance requests across their properties
    owner.maintenance = await many(
      `SELECT m.*, p.title AS property_title, u.name AS assignee_name
       FROM maintenance m
       JOIN properties p ON p.id = m.property_id
       LEFT JOIN users u ON u.id = m.assigned_to
       WHERE p.owner_id = $1 ${tenantFilter}
       ORDER BY m.created_at DESC`,
      subParams
    );

    // Payments associated with their properties or client id
    const pmTenantFilter = req.tenantId ? 'AND (pm.tenant_id = $2 OR pm.tenant_id IS NULL)' : '';
    owner.payments = await many(
      `SELECT pm.*, p.title AS property_title, c.name AS tenant_name
       FROM payments pm
       LEFT JOIN properties p ON p.id = pm.property_id
       LEFT JOIN clients c ON c.id = pm.client_id
       WHERE (p.owner_id = $1 OR pm.client_id = $1) ${pmTenantFilter}
       ORDER BY pm.created_at DESC`,
      subParams
    );

    // Documents (contracts, ownership deeds, agreements)
    const fileTenantFilter = req.tenantId ? 'AND f.tenant_id = $2' : '';
    owner.documents = await many(
      `SELECT f.*,
              CASE
                WHEN f.entity_type = 'client' THEN 'Owner Record'
                WHEN f.entity_type = 'property' THEN (SELECT title FROM properties WHERE id = f.entity_id)
                ELSE f.entity_type
              END AS entity_name
       FROM files f
       WHERE ((f.entity_type = 'client' AND f.entity_id = $1)
          OR (f.entity_type = 'property' AND f.entity_id IN (SELECT id FROM properties WHERE owner_id = $1)))
          ${fileTenantFilter}
       ORDER BY f.created_at DESC`,
      subParams
    );

    // Communications history
    const commTenantFilter = req.tenantId ? 'AND c.tenant_id = $2' : '';
    owner.communications = await many(
      `SELECT c.*, u.name AS user_name
       FROM communications c
       LEFT JOIN users u ON u.id = c.user_id
       WHERE c.client_id = $1 ${commTenantFilter}
       ORDER BY c.occurred_at DESC`,
      subParams
    );

    res.json(owner);
  })
);

// POST /api/owners — create owner/landlord contact
router.post(
  '/',
  requirePermission('clients:write'),
  asyncHandler(async (req, res) => {
    const b = req.body;
    if (!b.name) return res.status(400).json({ error: 'Name is required' });
    const tenantId = req.tenantId || (req.isSuperAdmin && b.tenant_id ? Number(b.tenant_id) : null);
    if (!tenantId && !req.isSuperAdmin) {
      return res.status(403).json({ error: 'Tenant context required' });
    }

    if (b.assigned_agent_id) {
      await verifyTenantOwnership('agent', b.assigned_agent_id, tenantId);
    }

    const owner = await one(
      `INSERT INTO clients (name, type, phone, email, address, company, notes, assigned_agent_id, tenant_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [b.name, b.type || 'owner', b.phone, b.email, b.address, b.company, b.notes, b.assigned_agent_id || null, tenantId]
    );
    await logActivity(req.user.id, 'create', 'owner', owner.id, `${req.user.name} added property owner ${owner.name}`, null, tenantId);
    res.status(201).json(owner);
  })
);

// PUT /api/owners/:id
router.put(
  '/:id',
  requirePermission('clients:write'),
  asyncHandler(async (req, res) => {
    const { clause, values, nextIndex } = buildUpdate(req.body, UPDATABLE);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });

    if (req.body.assigned_agent_id && req.tenantId) {
      await verifyTenantOwnership('agent', req.body.assigned_agent_id, req.tenantId);
    }

    values.push(req.params.id);
    let tenantScope = '';
    if (req.tenantId) {
      values.push(req.tenantId);
      tenantScope = `AND tenant_id = $${nextIndex + 1}`;
    }
    const owner = await one(`UPDATE clients SET ${clause} WHERE id = $${nextIndex} ${tenantScope} RETURNING *`, values);
    if (!owner) return res.status(404).json({ error: 'Owner not found' });
    await logActivity(req.user.id, 'update', 'owner', owner.id, `${req.user.name} updated owner ${owner.name}`, null, owner.tenant_id);
    res.json(owner);
  })
);

export default router;
