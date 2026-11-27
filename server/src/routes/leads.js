import { Router } from 'express';
import { one, many, query, withTransaction } from '../db.js';
import { authRequired, requirePermission, hasPermission } from '../middleware/auth.js';
import { asyncHandler, logActivity, notify, buildUpdate } from '../util/helpers.js';
import { validateTenantForeignKeys, verifyTenantOwnership } from '../util/tenantGuard.js';
import { isPrivilegedRole, assertCanReassignAgent } from '../util/roleGuard.js';
import { parsePagination } from '../util/pagination.js';

const router = Router();
router.use(authRequired);

const UPDATABLE = [
  'name', 'phone', 'email', 'source', 'interested_property_id', 'property_type',
  'budget_min', 'budget_max', 'preferred_location', 'intent', 'status', 'score',
  'assigned_agent_id', 'notes', 'last_contact', 'next_followup',
  'interest_type', 'interested_vehicle_id', 'trade_in_details', 'wants_financing',
];

const STAGES = ['new', 'contacted', 'interested', 'viewing', 'negotiation', 'converted', 'lost'];

// GET /api/leads — list with filters
router.get(
  '/',
  requirePermission('leads:read'),
  asyncHandler(async (req, res) => {
    const { q, status, source, intent, agent_id, interest_type } = req.query;
    const { limit, offset } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 200 });
    const conds = [];
    const vals = [];
    const add = (tpl, v) => { vals.push(v); conds.push(tpl.replace('?', `$${vals.length}`)); };

    if (req.tenantId) {
      add('l.tenant_id = ?', req.tenantId);
    } else if (req.isSuperAdmin && req.query.tenant_id) {
      add('l.tenant_id = ?', req.query.tenant_id);
    }

    if (q) { vals.push(`%${q}%`); conds.push(`(l.name ILIKE $${vals.length} OR l.phone ILIKE $${vals.length} OR l.email ILIKE $${vals.length})`); }
    if (status) add('l.status = ?', status);
    if (source) add('l.source = ?', source);
    if (intent) add('l.intent = ?', intent);
    if (interest_type) add('l.interest_type = ?', interest_type);
    if (!isPrivilegedRole(req.user) && !hasPermission(req.user, 'leads:view_all') && req.user.role === 'agent') {
      add('l.assigned_agent_id = ?', req.user.id);
    } else if (agent_id) {
      add('l.assigned_agent_id = ?', agent_id);
    }

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

    const countRow = await one(
      `SELECT COUNT(*)::int AS count FROM leads l ${where}`,
      vals
    );
    const total = countRow ? countRow.count : 0;

    const pageVals = [...vals, limit, offset];
    const items = await many(
      `SELECT l.*, u.name AS agent_name, p.title AS property_title,
              TRIM(CONCAT_WS(' ', v.year, vm.name, vmd.name, v.trim)) AS vehicle_title, v.stock_no AS vehicle_stock_no, v.year AS vehicle_year,
              vm.name AS vehicle_make_name, vmd.name AS vehicle_model_name
       FROM leads l
       LEFT JOIN users u ON u.id = l.assigned_agent_id
       LEFT JOIN properties p ON p.id = l.interested_property_id
       LEFT JOIN vehicles v ON v.id = l.interested_vehicle_id
       LEFT JOIN vehicle_makes vm ON vm.id = v.make_id
       LEFT JOIN vehicle_models vmd ON vmd.id = v.model_id
       ${where}
       ORDER BY l.created_at DESC
       LIMIT $${pageVals.length - 1} OFFSET $${pageVals.length}`,
      pageVals
    );
    res.json({ items, total, limit, offset });
  })
);

// GET /api/leads/pipeline — grouped by status for kanban
router.get(
  '/pipeline',
  requirePermission('leads:read'),
  asyncHandler(async (req, res) => {
    const vals = [];
    const conds = [];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`l.tenant_id = $${vals.length}`);
    }
    if (req.query.interest_type) {
      vals.push(req.query.interest_type);
      conds.push(`l.interest_type = $${vals.length}`);
    }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const rows = await many(
      `SELECT l.*, u.name AS agent_name, p.title AS property_title,
              TRIM(CONCAT_WS(' ', v.year, vm.name, vmd.name, v.trim)) AS vehicle_title, v.stock_no AS vehicle_stock_no, v.year AS vehicle_year,
              vm.name AS vehicle_make_name, vmd.name AS vehicle_model_name
       FROM leads l
       LEFT JOIN users u ON u.id = l.assigned_agent_id
       LEFT JOIN properties p ON p.id = l.interested_property_id
       LEFT JOIN vehicles v ON v.id = l.interested_vehicle_id
       LEFT JOIN vehicle_makes vm ON vm.id = v.make_id
       LEFT JOIN vehicle_models vmd ON vmd.id = v.model_id
       ${where}
       ORDER BY l.updated_at DESC`,
      vals
    );
    const pipeline = {};
    for (const s of STAGES) pipeline[s] = [];
    for (const r of rows) (pipeline[r.status] || (pipeline[r.status] = [])).push(r);
    res.json(pipeline);
  })
);

// GET /api/leads/:id
router.get(
  '/:id',
  requirePermission('leads:read'),
  asyncHandler(async (req, res) => {
    const conds = ['l.id = $1'];
    const vals = [req.params.id];
    if (req.tenantId) {
      vals.push(req.tenantId);
      conds.push(`l.tenant_id = $${vals.length}`);
    }
    const lead = await one(
      `SELECT l.*, u.name AS agent_name, p.title AS property_title,
              TRIM(CONCAT_WS(' ', v.year, vm.name, vmd.name, v.trim)) AS vehicle_title, v.stock_no AS vehicle_stock_no, v.year AS vehicle_year,
              vm.name AS vehicle_make_name, vmd.name AS vehicle_model_name
       FROM leads l
       LEFT JOIN users u ON u.id = l.assigned_agent_id
       LEFT JOIN properties p ON p.id = l.interested_property_id
       LEFT JOIN vehicles v ON v.id = l.interested_vehicle_id
       LEFT JOIN vehicle_makes vm ON vm.id = v.make_id
       LEFT JOIN vehicle_models vmd ON vmd.id = v.model_id
       WHERE ${conds.join(' AND ')}`,
      vals
    );
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    if (!isPrivilegedRole(req.user) && !hasPermission(req.user, 'leads:view_all') && req.user.role === 'agent') {
      if (lead.assigned_agent_id && Number(lead.assigned_agent_id) !== Number(req.user.id)) {
        return res.status(404).json({ error: 'Lead not found' });
      }
    }
    lead.communications = await many(
      `SELECT c.*, u.name AS user_name FROM communications c
       LEFT JOIN users u ON u.id = c.user_id
       WHERE c.lead_id = $1 ORDER BY c.occurred_at DESC`,
      [req.params.id]
    );
    res.json(lead);
  })
);

// GET /api/leads/:id/matches — smart property matching engine
router.get(
  '/:id/matches',
  requirePermission('leads:read'),
  asyncHandler(async (req, res) => {
    const lead = await one('SELECT * FROM leads WHERE id = $1', [req.params.id]);
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    if (!isPrivilegedRole(req.user) && !hasPermission(req.user, 'leads:view_all') && req.user.role === 'agent') {
      if (lead.assigned_agent_id && Number(lead.assigned_agent_id) !== Number(req.user.id)) {
        return res.status(404).json({ error: 'Lead not found' });
      }
    }
    if (req.tenantId && !req.isSuperAdmin && lead.tenant_id !== req.tenantId) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    const listingType = lead.intent === 'rent' ? 'rent' : 'sale';
    const propConds = ['p.status = $1', 'p.listing_type = $2'];
    const propVals = ['available', listingType];
    if (lead.tenant_id) {
      propVals.push(lead.tenant_id);
      propConds.push(`p.tenant_id = $${propVals.length}`);
    }
    const properties = await many(
      `SELECT p.*, u.name AS agent_name,
              (SELECT url FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo'
               ORDER BY f.sort_order LIMIT 1) AS cover
       FROM properties p
       LEFT JOIN users u ON u.id = p.agent_id
       WHERE ${propConds.join(' AND ')}
       ORDER BY p.created_at DESC`,
      propVals
    );

    const scored = properties.map((p) => {
      let score = 30; // base listing_type match
      const reasons = [`Listing type matches (${listingType})`];

      // Budget check
      if (lead.budget_max && p.price) {
        if (p.price <= lead.budget_max && (!lead.budget_min || p.price >= lead.budget_min)) {
          score += 35;
          reasons.push('Price falls within lead budget range');
        } else if (p.price <= lead.budget_max * 1.1) {
          score += 15;
          reasons.push('Price slightly above lead budget (+10%)');
        }
      }

      // Property type match
      if (lead.property_type && p.type && lead.property_type.toLowerCase() === p.type.toLowerCase()) {
        score += 20;
        reasons.push(`Type matches ${p.type}`);
      }

      // Location match
      if (lead.preferred_location) {
        const pref = lead.preferred_location.toLowerCase();
        const loc = `${p.location || ''} ${p.neighborhood || ''} ${p.address || ''}`.toLowerCase();
        if (loc.includes(pref) || pref.includes((p.neighborhood || '').toLowerCase())) {
          score += 15;
          reasons.push(`Location matches ${p.location || p.neighborhood}`);
        }
      }

      return {
        ...p,
        match_score: Math.min(score, 100),
        match_reasons: reasons,
      };
    });

    scored.sort((a, b) => b.match_score - a.match_score);
    res.json({ lead, matches: scored });
  })
);

// POST /api/leads
router.post(
  '/',
  requirePermission('leads:write'),
  asyncHandler(async (req, res) => {
    const b = req.body;
    if (!b.name) return res.status(400).json({ error: 'Name is required' });
    const tenantId = req.tenantId || b.tenant_id;

    // Operational roles (e.g. agents) cannot assign leads to other agents
    let agentId = b.assigned_agent_id;
    if (!isPrivilegedRole(req.user)) {
      if (b.assigned_agent_id && Number(b.assigned_agent_id) !== Number(req.user.id)) {
        return res.status(403).json({ error: 'Agents cannot assign leads to other agents' });
      }
      agentId = b.assigned_agent_id || (req.user.role === 'agent' ? req.user.id : null);
    } else {
      agentId = b.assigned_agent_id || null;
    }

    await validateTenantForeignKeys({
      interested_property_id: ['property', b.interested_property_id],
      interested_vehicle_id: ['vehicle', b.interested_vehicle_id],
      assigned_agent_id: ['agent', agentId]
    }, tenantId);

    const lead = await one(
      `INSERT INTO leads
        (name,phone,email,source,interested_property_id,property_type,budget_min,budget_max,
         preferred_location,intent,status,score,assigned_agent_id,notes,next_followup,tenant_id,
         interest_type,interested_vehicle_id,trade_in_details,wants_financing)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING *`,
      [
        b.name, b.phone, b.email, b.source || 'website', b.interested_property_id || null,
        b.property_type, b.budget_min || null, b.budget_max || null, b.preferred_location,
        b.intent || 'buy', b.status || 'new', b.score || 0, agentId, b.notes, b.next_followup || null,
        tenantId,
        b.interest_type || (b.interested_vehicle_id ? 'vehicle' : 'property'),
        b.interested_vehicle_id || null,
        b.trade_in_details ? JSON.stringify(b.trade_in_details) : null,
        b.wants_financing ? true : false
      ]
    );
    await logActivity({
      userId: req.user.id,
      action: 'create',
      entityType: 'lead',
      entityId: lead.id,
      description: `${req.user.name} added lead ${lead.name}`,
      tenantId
    });
    if (agentId && agentId !== req.user.id) {
      notify({
        userId: agentId,
        type: 'lead',
        title: 'New lead assigned',
        body: `${lead.name} was assigned to you`,
        link: '/leads',
        tenantId
      });
    }
    res.status(201).json(lead);
  })
);

// PUT /api/leads/:id
router.put(
  '/:id',
  requirePermission('leads:write'),
  asyncHandler(async (req, res) => {
    const existing = await one('SELECT id, assigned_agent_id, tenant_id FROM leads WHERE id = $1', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'Lead not found' });
    if (req.tenantId && existing.tenant_id !== req.tenantId) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    // Role hierarchy: agents and subordinate roles cannot override admin-assigned agent
    assertCanReassignAgent({
      caller: req.user,
      currentAgentId: existing.assigned_agent_id,
      newAgentId: req.body.assigned_agent_id,
      entityName: 'lead'
    });

    if (req.body.interested_property_id !== undefined || req.body.interested_vehicle_id !== undefined || req.body.assigned_agent_id !== undefined) {
      await validateTenantForeignKeys({
        interested_property_id: ['property', req.body.interested_property_id],
        interested_vehicle_id: ['vehicle', req.body.interested_vehicle_id],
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
    const lead = await one(`UPDATE leads SET ${clause} WHERE id = $${nextIndex} ${tenantScope} RETURNING *`, values);
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    if (!isPrivilegedRole(req.user) && !hasPermission(req.user, 'leads:view_all') && req.user.role === 'agent') {
      if (lead.assigned_agent_id && Number(lead.assigned_agent_id) !== Number(req.user.id)) {
        return res.status(404).json({ error: 'Lead not found' });
      }
    }
    await logActivity(req.user.id, 'update', 'lead', lead.id, `${req.user.name} updated lead ${lead.name}`, null, lead.tenant_id);
    res.json(lead);
  })
);

// PATCH /api/leads/:id/status — pipeline move
router.patch(
  '/:id/status',
  requirePermission('leads:write'),
  asyncHandler(async (req, res) => {
    const { status } = req.body;
    if (!STAGES.includes(status)) return res.status(400).json({ error: 'Invalid status' });
    const vals = [status, req.params.id];
    let tenantScope = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $3';
    }
    const lead = await one(`UPDATE leads SET status = $1 WHERE id = $2 ${tenantScope} RETURNING *`, vals);
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    if (!isPrivilegedRole(req.user) && !hasPermission(req.user, 'leads:view_all') && req.user.role === 'agent') {
      if (lead.assigned_agent_id && Number(lead.assigned_agent_id) !== Number(req.user.id)) {
        return res.status(404).json({ error: 'Lead not found' });
      }
    }
    await logActivity(req.user.id, 'update', 'lead', lead.id, `${req.user.name} moved ${lead.name} to ${status}`, null, lead.tenant_id);
    res.json(lead);
  })
);

// POST /api/leads/:id/convert — turn a lead into a client
router.post(
  '/:id/convert',
  requirePermission('leads:write'),
  asyncHandler(async (req, res) => {
    const result = await withTransaction(async (client) => {
      const leadConds = ['id = $1'];
      const leadVals = [req.params.id];
      if (req.tenantId) {
        leadVals.push(req.tenantId);
        leadConds.push('tenant_id = $2');
      }
      // Row lock to prevent double-conversion race conditions
      const leadRes = await client.query(
        `SELECT * FROM leads WHERE ${leadConds.join(' AND ')} FOR UPDATE`,
        leadVals
      );
      const lead = leadRes.rows[0];
      if (!lead) return { status: 404, error: 'Lead not found' };
      if (lead.status === 'converted') {
        return { status: 400, error: 'Lead has already been converted to a client' };
      }

      const clientRes = await client.query(
        `INSERT INTO clients (name, type, phone, email, notes, assigned_agent_id, tenant_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [lead.name, lead.intent === 'rent' ? 'tenant' : 'buyer', lead.phone, lead.email, lead.notes, lead.assigned_agent_id, lead.tenant_id]
      );
      await client.query(`UPDATE leads SET status = 'converted', updated_at = now() WHERE id = $1`, [lead.id]);
      return { client: clientRes.rows[0], lead };
    });

    if (result.error) {
      return res.status(result.status).json({ error: result.error });
    }

    await logActivity({
      userId: req.user.id,
      action: 'convert',
      entityType: 'lead',
      entityId: result.lead.id,
      description: `${req.user.name} converted lead ${result.lead.name} to a client`,
      tenantId: result.lead.tenant_id
    });
    res.status(201).json({ client: result.client });
  })
);

// POST /api/leads/:id/communications — log an interaction
router.post(
  '/:id/communications',
  requirePermission('leads:write'),
  asyncHandler(async (req, res) => {
    const lead = await one('SELECT id, tenant_id FROM leads WHERE id = $1', [req.params.id]);
    if (!lead) return res.status(404).json({ error: 'Lead not found' });
    if (!isPrivilegedRole(req.user) && !hasPermission(req.user, 'leads:view_all') && req.user.role === 'agent') {
      if (lead.assigned_agent_id && Number(lead.assigned_agent_id) !== Number(req.user.id)) {
        return res.status(404).json({ error: 'Lead not found' });
      }
    }
    if (req.tenantId && !req.isSuperAdmin && lead.tenant_id !== req.tenantId) {
      return res.status(404).json({ error: 'Lead not found' });
    }

    const { type = 'note', direction = 'outbound', subject, body, occurred_at } = req.body;
    const row = await one(
      `INSERT INTO communications (lead_id, type, direction, subject, body, occurred_at, user_id, tenant_id)
       VALUES ($1,$2,$3,$4,$5,COALESCE($6, now()),$7,$8) RETURNING *`,
      [req.params.id, type, direction, subject, body, occurred_at || null, req.user.id, req.tenantId]
    );
    await query('UPDATE leads SET last_contact = now() WHERE id = $1', [req.params.id]);
    res.status(201).json(row);
  })
);

// DELETE /api/leads/:id
router.delete(
  '/:id',
  requirePermission('leads:delete'),
  asyncHandler(async (req, res) => {
    const vals = [req.params.id];
    let tenantScope = '';
    if (req.tenantId) {
      vals.push(req.tenantId);
      tenantScope = 'AND tenant_id = $2';
    }
    const deleted = await one(`DELETE FROM leads WHERE id = $1 ${tenantScope} RETURNING id, name, tenant_id`, vals);
    if (!deleted) return res.status(404).json({ error: 'Lead not found or unauthorized' });
    await logActivity(req.user.id, 'delete', 'lead', req.params.id, `${req.user.name} deleted a lead`, null, deleted.tenant_id);
    res.json({ ok: true });
  })
);

export default router;
