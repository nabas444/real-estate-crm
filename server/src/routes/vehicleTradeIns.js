import { Router } from 'express';
import config from '../config.js';
import { one, many, query } from '../db.js';
import { authRequired, requirePermission } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';

const router = Router();
router.use(authRequired);

// GET /api/vehicle-trade-ins — list valuation and trade-in requests
router.get(
  '/',
  requirePermission('vehicles:read'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const { status, limit = 50, offset = 0 } = req.query;

    const conds = ['t.tenant_id = $1'];
    const vals = [tenantId];

    if (status) {
      vals.push(status);
      conds.push(`t.status = $${vals.length}`);
    }

    vals.push(parseInt(limit, 10) || 50);
    const limIdx = vals.length;
    vals.push(parseInt(offset, 10) || 0);
    const offIdx = vals.length;

    const items = await many(`
      SELECT t.*,
             u.name AS assigned_agent_name,
             v.stock_no AS interested_vehicle_stock_no,
             v.year AS interested_vehicle_year,
             (SELECT json_agg(json_build_object('id', f.id, 'url', f.url, 'name', f.original_name))
              FROM files f WHERE f.entity_type = 'trade_in_request' AND f.entity_id = t.id) AS photos
      FROM vehicle_trade_in_requests t
      LEFT JOIN users u ON u.id = t.assigned_agent_id
      LEFT JOIN vehicles v ON v.id = t.interested_vehicle_id
      WHERE ${conds.join(' AND ')}
      ORDER BY t.created_at DESC
      LIMIT $${limIdx} OFFSET $${offIdx}
    `, vals);

    const countVals = vals.slice(0, vals.length - 2);
    const countRes = await one(`
      SELECT COUNT(*)::int AS total
      FROM vehicle_trade_in_requests t
      WHERE ${conds.slice(0, countVals.length).join(' AND ')}
    `, countVals);

    res.json({
      items,
      total: countRes ? countRes.total : 0,
      limit: parseInt(limit, 10) || 50,
      offset: parseInt(offset, 10) || 0
    });
  })
);

// GET /api/vehicle-trade-ins/:id — single trade-in details
router.get(
  '/:id',
  requirePermission('vehicles:read'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const id = parseInt(req.params.id, 10);

    const item = await one(`
      SELECT t.*,
             u.name AS assigned_agent_name,
             v.stock_no AS interested_vehicle_stock_no,
             (SELECT json_agg(json_build_object('id', f.id, 'url', f.url, 'name', f.original_name))
              FROM files f WHERE f.entity_type = 'trade_in_request' AND f.entity_id = t.id) AS photos
      FROM vehicle_trade_in_requests t
      LEFT JOIN users u ON u.id = t.assigned_agent_id
      LEFT JOIN vehicles v ON v.id = t.interested_vehicle_id
      WHERE t.id = $1 AND t.tenant_id = $2
    `, [id, tenantId]);

    if (!item) return res.status(404).json({ error: 'Trade-in request not found' });
    res.json(item);
  })
);

// PATCH /api/vehicle-trade-ins/:id — update status, valuation, or convert to lead
router.patch(
  '/:id',
  requirePermission('vehicles:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const id = parseInt(req.params.id, 10);
    const { status, valuation_amount, assigned_agent_id, notes, convertToLead } = req.body;

    const existing = await one('SELECT * FROM vehicle_trade_in_requests WHERE id = $1 AND tenant_id = $2', [id, tenantId]);
    if (!existing) return res.status(404).json({ error: 'Trade-in request not found' });

    let leadId = existing.lead_id;

    // Convert to Lead flow
    if (convertToLead && !leadId) {
      const lead = await one(`
        INSERT INTO leads (
          tenant_id, name, phone, email, interest_type, interested_vehicle_id, source, notes, trade_in_details, status, created_at, updated_at
        )
        VALUES (
          $1, $2, $3, $4, 'vehicle', $5, 'trade_in', $6, $7, 'new', now(), now()
        )
        RETURNING id
      `, [
        tenantId,
        existing.name,
        existing.phone,
        existing.email || null,
        existing.interested_vehicle_id || null,
        `Trade-in request: ${existing.year || ''} ${existing.make} ${existing.model}. Notes: ${existing.notes || 'None'}`,
        JSON.stringify({
          make: existing.make,
          model: existing.model,
          year: existing.year,
          mileage_km: existing.mileage_km,
          condition: existing.condition,
          expected_price: existing.expected_price,
          valuation_amount: valuation_amount !== undefined ? valuation_amount : existing.valuation_amount
        })
      ]);

      leadId = lead.id;
    }

    const { clause, values, nextIndex } = buildUpdate({
      status: convertToLead ? 'converted' : status,
      valuation_amount,
      assigned_agent_id,
      notes,
      lead_id: leadId
    }, ['status', 'valuation_amount', 'assigned_agent_id', 'notes', 'lead_id']);

    if (!clause) return res.status(400).json({ error: 'No fields to update' });

    values.push(id);
    values.push(tenantId);

    const updated = await one(`
      UPDATE vehicle_trade_in_requests SET ${clause}, updated_at = now()
      WHERE id = $${nextIndex} AND tenant_id = $${nextIndex + 1}
      RETURNING *
    `, values);

    await logActivity(
      req.user.id,
      'update_trade_in',
      'trade_in_request',
      id,
      `${req.user.name} updated trade-in request #${id} (Status: ${updated.status}${leadId ? ', Converted to Lead #' + leadId : ''})`,
      { status: updated.status, leadId },
      tenantId
    );

    res.json(updated);
  })
);

export default router;
