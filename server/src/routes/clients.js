import { Router } from 'express';
import { one, many, query } from '../db.js';
import { authRequired, requirePermission, hasPermission } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';
import { validateTenantForeignKeys, verifyTenantOwnership } from '../util/tenantGuard.js';
import { isPrivilegedRole, assertCanReassignAgent } from '../util/roleGuard.js';
import { parsePagination } from '../util/pagination.js';

const router = Router();
router.use(authRequired);

const UPDATABLE = ['name', 'type', 'phone', 'email', 'address', 'company', 'notes', 'assigned_agent_id'];

// GET /api/clients
router.get(
  '/',
  requirePermission('clients:read'),
  asyncHandler(async (req, res) => {
    const { q, type, agent_id } = req.query;
    const { limit, offset } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 200 });
    const conds = [];
    const vals = [];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`c.tenant_id = $${vals.length}`);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      vals.push(req.query.tenant_id);
      conds.push(`c.tenant_id = $${vals.length}`);
    }
    if (q) { vals.push(`%${q}%`); conds.push(`(c.name ILIKE $${vals.length} OR c.phone ILIKE $${vals.length} OR c.email ILIKE $${vals.length})`); }
    if (type) { vals.push(type); conds.push(`c.type = $${vals.length}`); }
    if (!isPrivilegedRole(req.user) && !hasPermission(req.user, 'clients:view_all') && req.user.role === 'agent') {
      vals.push(req.user.id);
      conds.push(`c.assigned_agent_id = $${vals.length}`);
    } else if (agent_id) {
      vals.push(agent_id);
      conds.push(`c.assigned_agent_id = $${vals.length}`);
    }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

    const countRow = await one(
      `SELECT COUNT(*)::int AS count FROM clients c ${where}`,
      vals
    );
    const total = countRow ? countRow.count : 0;

    const pageVals = [...vals, limit, offset];
    const items = await many(
      `SELECT c.*, u.name AS agent_name,
              (SELECT COUNT(*) FROM deals d WHERE d.client_id = c.id)::int AS deal_count
       FROM clients c LEFT JOIN users u ON u.id = c.assigned_agent_id
       ${where} ORDER BY c.created_at DESC
       LIMIT $${pageVals.length - 1} OFFSET $${pageVals.length}`,
      pageVals
    );
    res.json({ items, total, limit, offset });
  })
);

// GET /api/clients/:id — full 360° view
router.get(
  '/:id',
  requirePermission('clients:read'),
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    const conds = ['c.id = $1'];
    const vals = [id];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`c.tenant_id = $${vals.length}`);
    }
    const client = await one(
      `SELECT c.*, u.name AS agent_name FROM clients c
       LEFT JOIN users u ON u.id = c.assigned_agent_id WHERE ${conds.join(' AND ')}`,
      vals
    );
    if (!client) return res.status(404).json({ error: 'Client not found' });
    if (!isPrivilegedRole(req.user) && !hasPermission(req.user, 'clients:view_all') && req.user.role === 'agent') {
      if (client.assigned_agent_id && Number(client.assigned_agent_id) !== Number(req.user.id)) {
        return res.status(404).json({ error: 'Client not found' });
      }
    }

    client.deals = await many(
      `SELECT d.*, p.title AS property_title FROM deals d
       LEFT JOIN properties p ON p.id = d.property_id WHERE d.client_id = $1 ORDER BY d.created_at DESC`,
      [id]
    );
    client.payments = await many('SELECT * FROM payments WHERE client_id = $1 ORDER BY created_at DESC', [id]);
    client.communications = await many(
      `SELECT c.*, u.name AS user_name FROM communications c
       LEFT JOIN users u ON u.id = c.user_id WHERE c.client_id = $1 ORDER BY c.occurred_at DESC`,
      [id]
    );
    client.documents = await many(
      `SELECT * FROM files WHERE entity_type = 'client' AND entity_id = $1 AND (tenant_id = $2 OR tenant_id IS NULL) ORDER BY created_at DESC`,
      [id, client.tenant_id]
    );
    client.appointments = await many(
      `SELECT a.*, p.title AS property_title FROM appointments a
       LEFT JOIN properties p ON p.id = a.property_id WHERE a.client_id = $1 ORDER BY a.starts_at DESC`,
      [id]
    );
    client.favorites = await many(
      `SELECT f.id AS favorite_id, f.note, p.* FROM favorites f
       JOIN properties p ON p.id = f.property_id WHERE f.client_id = $1`,
      [id]
    );
    res.json(client);
  })
);

// POST /api/clients
router.post(
  '/',
  requirePermission('clients:write'),
  asyncHandler(async (req, res) => {
    const b = req.body;
    if (!b.name) return res.status(400).json({ error: 'Name is required' });
    const tenantId = req.tenantId || b.tenant_id;

    // Operational roles (e.g. agents) cannot assign clients to other agents
    let assignedAgentId = b.assigned_agent_id || null;
    if (!isPrivilegedRole(req.user)) {
      if (b.assigned_agent_id && Number(b.assigned_agent_id) !== Number(req.user.id)) {
        return res.status(403).json({ error: 'Agents cannot assign clients to other agents' });
      }
      if (!assignedAgentId && req.user.role === 'agent') {
        assignedAgentId = req.user.id;
      }
    }

    await validateTenantForeignKeys({
      assigned_agent_id: ['agent', assignedAgentId]
    }, tenantId);

    const client = await one(
      `INSERT INTO clients (name,type,phone,email,address,company,notes,assigned_agent_id,tenant_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [b.name, b.type || 'buyer', b.phone, b.email, b.address, b.company, b.notes, assignedAgentId, tenantId]
    );
    await logActivity(req.user.id, 'create', 'client', client.id, `${req.user.name} added client ${client.name}`, null, tenantId);
    res.status(201).json(client);
  })
);

// PUT /api/clients/:id
router.put(
  '/:id',
  requirePermission('clients:write'),
  asyncHandler(async (req, res) => {
    const existing = await one('SELECT id, assigned_agent_id, tenant_id FROM clients WHERE id = $1', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Client not found' });
    if (req.tenantId && existing.tenant_id !== req.tenantId) {
      return res.status(404).json({ error: 'Client not found' });
    }

    // Role hierarchy: agents and subordinate roles cannot override admin-assigned agent
    assertCanReassignAgent({
      caller: req.user,
      currentAgentId: existing.assigned_agent_id,
      newAgentId: req.body.assigned_agent_id,
      entityName: 'client'
    });

    if (req.body.assigned_agent_id !== undefined && req.body.assigned_agent_id !== null) {
      await validateTenantForeignKeys({
        assigned_agent_id: ['agent', req.body.assigned_agent_id]
      }, req.tenantId);
    }

    const { clause, values, nextIndex } = buildUpdate(req.body, UPDATABLE);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });
    values.push(req.params.id);
    let tenantScope = '';
    if (req.tenantId) {
      values.push(req.tenantId);
      tenantScope = `AND tenant_id = $${nextIndex + 1}`;
    }
    const client = await one(`UPDATE clients SET ${clause} WHERE id = $${nextIndex} ${tenantScope} RETURNING *`, values);
    if (!client) return res.status(404).json({ error: 'Client not found' });
    if (!isPrivilegedRole(req.user) && !hasPermission(req.user, 'clients:view_all') && req.user.role === 'agent') {
      if (client.assigned_agent_id && Number(client.assigned_agent_id) !== Number(req.user.id)) {
        return res.status(404).json({ error: 'Client not found' });
      }
    }
    await logActivity(req.user.id, 'update', 'client', client.id, `${req.user.name} updated client ${client.name}`, null, client.tenant_id);
    res.json(client);
  })
);

// POST /api/clients/:id/communications
router.post(
  '/:id/communications',
  requirePermission('clients:write'),
  asyncHandler(async (req, res) => {
    await verifyTenantOwnership('client', req.params.id, req.tenantId, { status: 404 });
    const { type = 'note', direction = 'outbound', subject, body, occurred_at } = req.body;
    const row = await one(
      `INSERT INTO communications (client_id, type, direction, subject, body, occurred_at, user_id, tenant_id)
       VALUES ($1,$2,$3,$4,$5,COALESCE($6, now()),$7,$8) RETURNING *`,
      [req.params.id, type, direction, subject, body, occurred_at || null, req.user.id, req.tenantId]
    );
    res.status(201).json(row);
  })
);

// Favorites / shortlist -------------------------------------------------------
router.post(
  '/:id/favorites',
  requirePermission('clients:write'),
  asyncHandler(async (req, res) => {
    await verifyTenantOwnership('client', req.params.id, req.tenantId, { status: 404 });
    const { property_id, note } = req.body;
    await verifyTenantOwnership('property', property_id, req.tenantId, { status: 400 });

    const row = await one(
      `INSERT INTO favorites (client_id, property_id, note, tenant_id) VALUES ($1,$2,$3,$4)
       ON CONFLICT (client_id, property_id) DO UPDATE SET note = EXCLUDED.note RETURNING *`,
      [req.params.id, property_id, note || null, req.tenantId]
    );
    res.status(201).json(row);
  })
);

router.delete(
  '/:id/favorites/:propertyId',
  requirePermission('clients:write'),
  asyncHandler(async (req, res) => {
    await verifyTenantOwnership('client', req.params.id, req.tenantId, { status: 404 });
    await verifyTenantOwnership('property', req.params.propertyId, req.tenantId, { status: 400 });

    await query('DELETE FROM favorites WHERE client_id = $1 AND property_id = $2', [req.params.id, req.params.propertyId]);
    res.json({ ok: true });
  })
);

// DELETE /api/clients/:id
router.delete(
  '/:id',
  requirePermission('clients:delete'),
  asyncHandler(async (req, res) => {
    const vals = [req.params.id];
    let tenantScope = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $2';
    }
    const deleted = await one(`DELETE FROM clients WHERE id = $1 ${tenantScope} RETURNING id, name, tenant_id`, vals);
    if (!deleted) return res.status(404).json({ error: 'Client not found or unauthorized' });
    await logActivity(req.user.id, 'delete', 'client', req.params.id, `${req.user.name} deleted a client`, null, deleted.tenant_id);
    res.json({ ok: true });
  })
);

// ── AGENT-CLIENT MESSAGING ──────────────────────────────────────────────────
// GET /api/clients/:id/messages
router.get(
  '/:id/messages',
  requirePermission('clients:read'),
  asyncHandler(async (req, res) => {
    const clientId = req.params.id;
    await verifyTenantOwnership('client', clientId, req.tenantId, { status: 404 });
    let tenantScope = '';
    const vals = [clientId];
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND cm.tenant_id = $2';
    }
    const messages = await many(
      `SELECT cm.*, u.name AS agent_name, u.avatar_url AS agent_avatar
       FROM client_messages cm
       LEFT JOIN users u ON u.id = cm.agent_id
       WHERE cm.client_id = $1 ${tenantScope}
       ORDER BY cm.created_at ASC`,
      vals
    );
    res.json(messages);
  })
);

// POST /api/clients/:id/messages
router.post(
  '/:id/messages',
  requirePermission('clients:write'),
  asyncHandler(async (req, res) => {
    const clientId = req.params.id;
    const { message } = req.body;
    if (!message || message.trim().length === 0) {
      return res.status(400).json({ error: 'Message is required' });
    }

    const client = await one('SELECT id, name, email, tenant_id FROM clients WHERE id = $1', [clientId]);
    if (!client) return res.status(404).json({ error: 'Client not found' });
    if (!isPrivilegedRole(req.user) && !hasPermission(req.user, 'clients:view_all') && req.user.role === 'agent') {
      if (client.assigned_agent_id && Number(client.assigned_agent_id) !== Number(req.user.id)) {
        return res.status(404).json({ error: 'Client not found' });
      }
    }
    if (req.tenantId && !req.isSuperAdmin && client.tenant_id !== req.tenantId) {
      return res.status(404).json({ error: 'Client not found' });
    }

    const created = await one(
      `INSERT INTO client_messages (client_id, agent_id, tenant_id, sender_type, sender_name, message)
       VALUES ($1, $2, $3, 'agent', $4, $5)
       RETURNING *`,
      [clientId, req.user.id, client.tenant_id || req.tenantId, req.user.name, message.trim()]
    );

    await logActivity({
      userId: req.user.id,
      action: 'message',
      entityType: 'client',
      entityId: clientId,
      description: `${req.user.name} sent message to client ${client.name}`,
      tenantId: client.tenant_id || req.tenantId
    });

    res.status(201).json(created);
  })
);

export default router;
