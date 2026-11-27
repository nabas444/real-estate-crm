import { Router } from 'express';
import config from '../config.js';
import { one, many, query, withTransaction } from '../db.js';
import { authRequired, requirePermission } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';
import { upload } from '../middleware/upload.js';
import { uploadFile, deleteStoredFile } from '../services/storageService.js';
import {
  generateStockNo,
  generateVehicleSlug,
  handlePriceUpdate,
  calculateVehicleMargin,
  executeSoldFlow
} from '../services/vehicleService.js';

const router = Router();
router.use(authRequired);

const UPDATABLE_FIELDS = [
  'stock_no', 'slug', 'vin', 'plate_number', 'plate_region',
  'make_id', 'model_id', 'trim', 'year', 'body_type', 'condition', 'origin',
  'mileage_km', 'fuel_type', 'transmission', 'drivetrain', 'engine_cc', 'power_hp',
  'battery_kwh', 'range_km', 'charge_type', 'seats', 'doors', 'steering',
  'color_exterior', 'color_interior', 'duty_status', 'ownership_doc_status',
  'inspection_sticker_until', 'accident_history', 'owners_count',
  'price', 'currency', 'original_price', 'price_negotiable', 'min_price', 'purchase_price',
  'acquisition_type', 'consignor_id', 'consignment_commission',
  'description', 'highlights', 'features', 'video_url',
  'location', 'latitude', 'longitude', 'status', 'published', 'featured', 'featured_until',
  'agent_id', 'sold_price', 'sold_at'
];

/**
 * Filter sensitive financial data based on user permissions
 */
function sanitizeVehicleForUser(vehicle, user) {
  if (!vehicle) return null;
  const canSeeFinance = user.role === 'admin' || user.role === 'accountant' || user.role === 'manager';
  if (!canSeeFinance) {
    const copy = { ...vehicle };
    delete copy.purchase_price;
    delete copy.min_price;
    delete copy.consignor_id;
    delete copy.consignment_commission;
    return copy;
  }
  return vehicle;
}

// ============================================================================
// 1. LIST VEHICLES (Inventory + Search + Filters + Sort + CSV Export)
// ============================================================================
router.get(
  '/',
  requirePermission('vehicles:read'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const {
      q, make_id, model_id, body_type, fuel_type, transmission, condition,
      status, agent_id, min_price, max_price, min_year, max_year,
      published, featured, aging_bucket, format,
      sort = 'created_at', order = 'desc',
      limit = 50, offset = 0
    } = req.query;

    const conds = ['v.tenant_id = $1'];
    const vals = [tenantId];
    const addCond = (clause, val) => {
      vals.push(val);
      conds.push(clause.replace(/\?/g, `$${vals.length}`));
    };

    if (q) {
      addCond(
        `(v.stock_no ILIKE ? OR v.trim ILIKE ? OR v.vin ILIKE ? OR v.plate_number ILIKE ? OR m.name ILIKE ? OR mo.name ILIKE ? OR v.search_tsv @@ plainto_tsquery('simple', ?))`,
        `%${q}%`
      );
    }

    if (make_id) addCond('v.make_id = ?', parseInt(make_id, 10));
    if (model_id) addCond('v.model_id = ?', parseInt(model_id, 10));
    if (body_type) addCond('v.body_type = ?', body_type);
    if (fuel_type) addCond('v.fuel_type = ?', fuel_type);
    if (transmission) addCond('v.transmission = ?', transmission);
    if (condition) addCond('v.condition = ?', condition);
    if (status) addCond('v.status = ?', status);
    if (agent_id) addCond('v.agent_id = ?', parseInt(agent_id, 10));
    if (min_price) addCond('v.price >= ?', Number(min_price));
    if (max_price) addCond('v.price <= ?', Number(max_price));
    if (min_year) addCond('v.year >= ?', parseInt(min_year, 10));
    if (max_year) addCond('v.year <= ?', parseInt(max_year, 10));
    if (published !== undefined) addCond('v.published = ?', published === 'true');
    if (featured !== undefined) addCond('v.featured = ?', featured === 'true');

    // Aging filter: 0-30, 31-60, 61-90, 90+ days
    if (aging_bucket) {
      if (aging_bucket === '0-30') conds.push('(CURRENT_DATE - v.created_at::date) <= 30');
      else if (aging_bucket === '31-60') conds.push('(CURRENT_DATE - v.created_at::date) BETWEEN 31 AND 60');
      else if (aging_bucket === '61-90') conds.push('(CURRENT_DATE - v.created_at::date) BETWEEN 61 AND 90');
      else if (aging_bucket === '90+') conds.push('(CURRENT_DATE - v.created_at::date) > 90');
    }

    const where = `WHERE ${conds.join(' AND ')}`;
    const allowedSortCols = ['created_at', 'price', 'year', 'mileage_km', 'views', 'inquiries', 'stock_no'];
    const sortCol = allowedSortCols.includes(sort) ? `v.${sort}` : 'v.created_at';
    const sortDir = String(order).toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    // Handle CSV export request
    if (format === 'csv') {
      const allRows = await many(`
        SELECT v.stock_no, m.name AS make, mo.name AS model, v.trim, v.year, v.body_type,
               v.fuel_type, v.transmission, v.mileage_km, v.price, v.currency, v.status,
               v.published, v.condition, v.views, v.inquiries,
               (CURRENT_DATE - v.created_at::date) AS days_in_stock,
               u.name AS agent_name, v.created_at
        FROM vehicles v
        LEFT JOIN vehicle_makes m ON m.id = v.make_id
        LEFT JOIN vehicle_models mo ON mo.id = v.model_id
        LEFT JOIN users u ON u.id = v.agent_id
        ${where}
        ORDER BY ${sortCol} ${sortDir}
      `, vals);

      const headers = ['Stock No', 'Make', 'Model', 'Trim', 'Year', 'Body', 'Fuel', 'Transmission', 'Mileage (km)', 'Price', 'Currency', 'Status', 'Published', 'Condition', 'Views', 'Inquiries', 'Days in Stock', 'Agent', 'Created At'];
      const csvLines = [headers.join(',')];

      for (const r of allRows) {
        const row = [
          `"${r.stock_no || ''}"`,
          `"${(r.make || '').replace(/"/g, '""')}"`,
          `"${(r.model || '').replace(/"/g, '""')}"`,
          `"${(r.trim || '').replace(/"/g, '""')}"`,
          r.year || '',
          `"${r.body_type || ''}"`,
          `"${r.fuel_type || ''}"`,
          `"${r.transmission || ''}"`,
          r.mileage_km || 0,
          r.price || 0,
          r.currency || 'ETB',
          r.status || '',
          r.published ? 'Yes' : 'No',
          r.condition || '',
          r.views || 0,
          r.inquiries || 0,
          r.days_in_stock || 0,
          `"${(r.agent_name || '').replace(/"/g, '""')}"`,
          `"${new Date(r.created_at).toISOString()}"`
        ];
        csvLines.push(row.join(','));
      }

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="vehicles_export_${new Date().toISOString().slice(0, 10)}.csv"`);
      return res.send(csvLines.join('\n'));
    }

    // Standard paginated JSON response
    vals.push(parseInt(limit, 10) || 50);
    const limIdx = vals.length;
    vals.push(parseInt(offset, 10) || 0);
    const offIdx = vals.length;

    const items = await many(`
      SELECT v.*,
             m.name AS make_name, m.slug AS make_slug,
             mo.name AS model_name, mo.slug AS model_slug,
             u.name AS agent_name, u.avatar_url AS agent_avatar,
             (CURRENT_DATE - v.created_at::date) AS days_in_stock,
             (SELECT url FROM files f WHERE f.entity_type = 'vehicle' AND f.entity_id = v.id AND f.category = 'photo'
              ORDER BY f.sort_order ASC, f.id ASC LIMIT 1) AS cover,
             (SELECT COALESCE(thumbnail_url, variants->'thumbnail'->>'url', url)
              FROM files f WHERE f.entity_type = 'vehicle' AND f.entity_id = v.id AND f.category = 'photo'
              ORDER BY f.sort_order ASC, f.id ASC LIMIT 1) AS cover_thumbnail,
             (SELECT variants FROM files f WHERE f.entity_type = 'vehicle' AND f.entity_id = v.id AND f.category = 'photo'
              ORDER BY f.sort_order ASC, f.id ASC LIMIT 1) AS cover_variants
      FROM vehicles v
      LEFT JOIN vehicle_makes m ON m.id = v.make_id
      LEFT JOIN vehicle_models mo ON mo.id = v.model_id
      LEFT JOIN users u ON u.id = v.agent_id
      ${where}
      ORDER BY ${sortCol} ${sortDir}
      LIMIT $${limIdx} OFFSET $${offIdx}
    `, vals);

    const countVals = vals.slice(0, vals.length - 2);
    const countRes = await one(`
      SELECT COUNT(*)::int AS total
      FROM vehicles v
      LEFT JOIN vehicle_makes m ON m.id = v.make_id
      LEFT JOIN vehicle_models mo ON mo.id = v.model_id
      ${where}
    `, countVals);

    const sanitizedItems = items.map((veh) => sanitizeVehicleForUser(veh, req.user));

    res.json({
      items: sanitizedItems,
      total: countRes ? countRes.total : 0,
      limit: parseInt(limit, 10) || 50,
      offset: parseInt(offset, 10) || 0
    });
  })
);

// ============================================================================
// 2. CREATE VEHICLE
// ============================================================================
router.post(
  '/',
  requirePermission('vehicles:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const data = req.body;

    // 1. Generate stock_no if missing
    const stockNo = data.stock_no ? data.stock_no.trim() : await generateStockNo(tenantId);

    // 2. Resolve make and model names for slug generation
    let makeName = '';
    let modelName = '';
    if (data.make_id) {
      const mk = await one('SELECT name FROM vehicle_makes WHERE id = $1', [data.make_id]);
      if (mk) makeName = mk.name;
    }
    if (data.model_id) {
      const md = await one('SELECT name FROM vehicle_models WHERE id = $1', [data.model_id]);
      if (md) modelName = md.name;
    }

    // 3. Generate SEO slug
    const slug = data.slug
      ? await generateVehicleSlug(tenantId, { year: data.year, makeName, modelName, trim: data.slug, stockNo })
      : await generateVehicleSlug(tenantId, { year: data.year, makeName, modelName, trim: data.trim, stockNo });

    // 4. Insert into database
    const newVehicle = await one(`
      INSERT INTO vehicles (
        tenant_id, stock_no, slug, vin, plate_number, plate_region,
        make_id, model_id, trim, year, body_type, condition, origin,
        mileage_km, fuel_type, transmission, drivetrain, engine_cc, power_hp,
        battery_kwh, range_km, charge_type, seats, doors, steering,
        color_exterior, color_interior, duty_status, ownership_doc_status,
        inspection_sticker_until, accident_history, owners_count,
        price, currency, original_price, price_negotiable, min_price, purchase_price,
        acquisition_type, consignor_id, consignment_commission,
        description, highlights, features, video_url,
        location, latitude, longitude, status, published, featured, featured_until,
        agent_id, created_at, updated_at
      )
      VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11, COALESCE($12, 'used'), COALESCE($13, 'local'),
        COALESCE($14, 0), $15, $16, $17, $18, $19,
        $20, $21, $22, $23, $24, COALESCE($25, 'lhd'),
        $26, $27, COALESCE($28, 'tax_paid'), $29,
        $30, COALESCE($31, 'none'), COALESCE($32, 1),
        COALESCE($33, 0), COALESCE($34, 'ETB'), $35, COALESCE($36, true), $37, $38,
        COALESCE($39, 'owned'), $40, $41,
        $42, COALESCE($43::text[], ARRAY[]::text[]), COALESCE($44::text[], ARRAY[]::text[]), $45,
        $46, $47, $48, COALESCE($49, 'draft'), COALESCE($50, false), COALESCE($51, false), $52,
        $53, now(), now()
      )
      RETURNING *
    `, [
      tenantId, stockNo, slug, data.vin || null, data.plate_number || null, data.plate_region || null,
      data.make_id || null, data.model_id || null, data.trim || null, data.year || null, data.body_type || null, data.condition, data.origin,
      data.mileage_km, data.fuel_type || null, data.transmission || null, data.drivetrain || null, data.engine_cc || null, data.power_hp || null,
      data.battery_kwh || null, data.range_km || null, data.charge_type || null, data.seats || null, data.doors || null, data.steering,
      data.color_exterior || null, data.color_interior || null, data.duty_status, data.ownership_doc_status || null,
      data.inspection_sticker_until || null, data.accident_history, data.owners_count,
      data.price, data.currency, data.original_price || null, data.price_negotiable, data.min_price || null, data.purchase_price || null,
      data.acquisition_type, data.consignor_id || null, data.consignment_commission || null,
      data.description || null, Array.isArray(data.highlights) ? data.highlights : [], Array.isArray(data.features) ? data.features : [], data.video_url || null,
      data.location || null, data.latitude || null, data.longitude || null, data.status, data.published, data.featured, data.featured_until || null,
      data.agent_id || req.user.id
    ]);

    await logActivity(
      req.user.id,
      'create',
      'vehicle',
      newVehicle.id,
      `${req.user.name} added vehicle ${newVehicle.stockNo || newVehicle.stock_no} (${yearDesc(newVehicle, makeName, modelName)})`,
      null,
      tenantId
    );

    res.status(201).json(sanitizeVehicleForUser(newVehicle, req.user));
  })
);

function yearDesc(v, make, model) {
  return `${v.year || ''} ${make || ''} ${model || ''} ${v.trim || ''}`.trim();
}

// ============================================================================
// REPORTS & ANALYTICS (Mounted before /:id)
// ============================================================================
router.get(
  '/reports/summary',
  requirePermission('vehicle_reports:read'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;

    const stats = await one(`
      SELECT 
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'available')::int AS available,
        COUNT(*) FILTER (WHERE status = 'reserved')::int AS reserved,
        COUNT(*) FILTER (WHERE status = 'sold')::int AS sold,
        COUNT(*) FILTER (WHERE status = 'sold' AND date_trunc('month', sold_at) = date_trunc('month', CURRENT_DATE))::int AS sold_month,
        COALESCE(SUM(price) FILTER (WHERE status IN ('available', 'reserved')), 0)::numeric(14,2) AS total_stock_value,
        COALESCE(SUM(sold_price) FILTER (WHERE status = 'sold'), 0)::numeric(14,2) AS total_sold_volume,
        ROUND(AVG(sold_at::date - created_at::date) FILTER (WHERE status = 'sold' AND sold_at IS NOT NULL))::int AS avg_days_to_sell,
        COUNT(*) FILTER (WHERE status = 'available' AND (CURRENT_DATE - created_at::date) > 90)::int AS stale_stock_count
      FROM vehicles
      WHERE tenant_id = $1
    `, [tenantId]);

    res.json(stats);
  })
);

router.get(
  '/reports/aging',
  requirePermission('vehicle_reports:read'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;

    const vehicles = await many(`
      SELECT v.id, v.stock_no, v.year, v.trim, v.price, v.currency, v.created_at,
             m.name AS make_name, mo.name AS model_name,
             (CURRENT_DATE - v.created_at::date) AS days_in_stock
      FROM vehicles v
      LEFT JOIN vehicle_makes m ON m.id = v.make_id
      LEFT JOIN vehicle_models mo ON mo.id = v.model_id
      WHERE v.tenant_id = $1 AND v.status IN ('available', 'reserved')
      ORDER BY days_in_stock DESC
    `, [tenantId]);

    const buckets = {
      '0_30': { count: 0, totalValue: 0, vehicles: [] },
      '31_60': { count: 0, totalValue: 0, vehicles: [] },
      '61_90': { count: 0, totalValue: 0, vehicles: [] },
      '90_plus': { count: 0, totalValue: 0, vehicles: [] }
    };

    for (const veh of vehicles) {
      const days = Number(veh.days_in_stock || 0);
      const price = Number(veh.price || 0);
      let key = '0_30';
      if (days > 90) key = '90_plus';
      else if (days > 60) key = '61_90';
      else if (days > 30) key = '31_60';

      buckets[key].count++;
      buckets[key].totalValue += price;
      buckets[key].vehicles.push(veh);
    }

    res.json({
      buckets,
      staleSuggestions: buckets['90_plus'].vehicles.map(v => ({
        ...v,
        suggestedDiscountPct: 5,
        suggestedPrice: Math.round(Number(v.price) * 0.95)
      }))
    });
  })
);

router.get(
  '/reports/margins',
  requirePermission('vehicle_reports:read'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;

    const soldVehicles = await many(`
      SELECT v.id, v.stock_no, v.year, v.trim, v.price, v.sold_price, v.purchase_price,
             v.acquisition_type, v.consignment_commission, v.sold_at, v.currency,
             m.name AS make_name, mo.name AS model_name,
             COALESCE((SELECT SUM(amount) FROM vehicle_expenses e WHERE e.vehicle_id = v.id), 0)::numeric AS total_expenses
      FROM vehicles v
      LEFT JOIN vehicle_makes m ON m.id = v.make_id
      LEFT JOIN vehicle_models mo ON mo.id = v.model_id
      WHERE v.tenant_id = $1 AND v.status = 'sold'
      ORDER BY v.sold_at DESC NULLS LAST
    `, [tenantId]);

    let totalRevenue = 0;
    let totalCost = 0;
    let totalGrossMargin = 0;

    const items = soldVehicles.map(veh => {
      const soldPrice = Number(veh.sold_price || 0);
      const purchasePrice = Number(veh.purchase_price || 0);
      const expenses = Number(veh.total_expenses || 0);

      let grossMargin = 0;
      if (veh.acquisition_type === 'consignment') {
        grossMargin = (soldPrice * Number(veh.consignment_commission || 0)) / 100;
      } else {
        grossMargin = soldPrice - purchasePrice - expenses;
      }

      const marginPct = soldPrice > 0 ? (grossMargin / soldPrice) * 100 : 0;

      totalRevenue += soldPrice;
      totalCost += (purchasePrice + expenses);
      totalGrossMargin += grossMargin;

      return {
        id: veh.id,
        stock_no: veh.stock_no,
        title: `${veh.year || ''} ${veh.make_name || ''} ${veh.model_name || ''}`.trim(),
        soldPrice,
        purchasePrice,
        totalExpenses: expenses,
        grossMargin: Number(grossMargin.toFixed(2)),
        marginPercentage: Number(marginPct.toFixed(2)),
        soldAt: veh.sold_at
      };
    });

    const overallMarginPct = totalRevenue > 0 ? (totalGrossMargin / totalRevenue) * 100 : 0;

    res.json({
      items,
      summary: {
        soldCount: items.length,
        totalRevenue: Number(totalRevenue.toFixed(2)),
        totalCost: Number(totalCost.toFixed(2)),
        totalGrossMargin: Number(totalGrossMargin.toFixed(2)),
        averageMarginPercentage: Number(overallMarginPct.toFixed(2))
      }
    });
  })
);

router.get(
  '/reports/funnel',
  requirePermission('vehicle_reports:read'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;

    const [inquiries, testDrives, negotiations, deposits, sold] = await Promise.all([
      one(`SELECT COUNT(*)::int AS count FROM leads WHERE tenant_id = $1 AND interest_type = 'vehicle'`, [tenantId]),
      one(`SELECT COUNT(*)::int AS count FROM appointments WHERE tenant_id = $1 AND type = 'test_drive'`, [tenantId]),
      one(`SELECT COUNT(*)::int AS count FROM deals WHERE tenant_id = $1 AND pipeline = 'vehicle' AND stage = 'negotiation'`, [tenantId]),
      one(`SELECT COUNT(*)::int AS count FROM deals WHERE tenant_id = $1 AND pipeline = 'vehicle' AND stage = 'deposit_received'`, [tenantId]),
      one(`SELECT COUNT(*)::int AS count FROM vehicles WHERE tenant_id = $1 AND status = 'sold'`, [tenantId])
    ]);

    res.json({
      stages: [
        { name: 'Inquiries', count: inquiries?.count || 0 },
        { name: 'Test Drives', count: testDrives?.count || 0 },
        { name: 'Negotiations', count: negotiations?.count || 0 },
        { name: 'Deposits', count: deposits?.count || 0 },
        { name: 'Sold', count: sold?.count || 0 }
      ]
    });
  })
);

router.get(
  '/reports/sources',
  requirePermission('vehicle_reports:read'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;

    const sources = await many(`
      SELECT COALESCE(source, 'website') AS source, COUNT(*)::int AS count
      FROM leads
      WHERE tenant_id = $1 AND interest_type = 'vehicle'
      GROUP BY source
      ORDER BY count DESC
    `, [tenantId]);

    res.json(sources);
  })
);

// ============================================================================
// 3. GET VEHICLE DETAIL (Full record with expenses, inspections, files, margin)
// ============================================================================
router.get(
  '/:id',
  requirePermission('vehicles:read'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const vehicleId = parseInt(req.params.id, 10);

    const vehicle = await one(`
      SELECT v.*,
             m.name AS make_name, m.slug AS make_slug,
             mo.name AS model_name, mo.slug AS model_slug,
             u.name AS agent_name, u.avatar_url AS agent_avatar, u.phone AS agent_phone, u.email AS agent_email,
             c.name AS consignor_name, c.phone AS consignor_phone, c.email AS consignor_email,
             (CURRENT_DATE - v.created_at::date) AS days_in_stock
      FROM vehicles v
      LEFT JOIN vehicle_makes m ON m.id = v.make_id
      LEFT JOIN vehicle_models mo ON mo.id = v.model_id
      LEFT JOIN users u ON u.id = v.agent_id
      LEFT JOIN clients c ON c.id = v.consignor_id
      WHERE v.id = $1 AND v.tenant_id = $2
    `, [vehicleId, tenantId]);

    if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });

    // Fetch photos
    const photos = await many(`
      SELECT id, original_name, stored_name, url, thumbnail_url, optimized_url, variants, sort_order, size, mime_type
      FROM files
      WHERE entity_type = 'vehicle' AND entity_id = $1 AND category = 'photo'
      ORDER BY sort_order ASC, id ASC
    `, [vehicleId]);

    // Fetch documents (only authorized staff can view documents list)
    const documents = await many(`
      SELECT id, original_name, stored_name, url, doc_type, expiry_date, notes, size, mime_type, is_private, created_at
      FROM files
      WHERE entity_type = 'vehicle' AND entity_id = $1 AND category = 'document'
      ORDER BY created_at DESC
    `, [vehicleId]);

    // Fetch inspections
    const inspections = await many(`
      SELECT i.*, u.name AS inspector_name
      FROM vehicle_inspections i
      LEFT JOIN users u ON u.id = i.inspected_by
      WHERE i.vehicle_id = $1 AND i.tenant_id = $2
      ORDER BY i.inspected_at DESC
    `, [vehicleId, tenantId]);

    // Fetch expenses & calculate margin (guarded by permission)
    let expenses = [];
    let marginSummary = null;
    const canSeeFinance = req.user.role === 'admin' || req.user.role === 'accountant' || req.user.role === 'manager';

    if (canSeeFinance) {
      expenses = await many(`
        SELECT e.*, u.name AS created_by_name
        FROM vehicle_expenses e
        LEFT JOIN users u ON u.id = e.created_by
        WHERE e.vehicle_id = $1 AND e.tenant_id = $2
        ORDER BY e.paid_at DESC, e.id DESC
      `, [vehicleId, tenantId]);
      marginSummary = calculateVehicleMargin(vehicle, expenses);
    }

    // Price history
    const priceHistory = await many(`
      SELECT ph.*, u.name AS changed_by_name
      FROM vehicle_price_history ph
      LEFT JOIN users u ON u.id = ph.changed_by
      WHERE ph.vehicle_id = $1 AND ph.tenant_id = $2
      ORDER BY ph.changed_at DESC
    `, [vehicleId, tenantId]);

    // Associated leads and test drives summary
    const leadsCount = await one(`SELECT COUNT(*)::int AS count FROM leads WHERE interested_vehicle_id = $1`, [vehicleId]);
    const testDrivesCount = await one(`SELECT COUNT(*)::int AS count FROM appointments WHERE vehicle_id = $1 AND type = 'test_drive'`, [vehicleId]);

    const sanitizedVehicle = sanitizeVehicleForUser(vehicle, req.user);

    res.json({
      ...sanitizedVehicle,
      photos,
      documents: canSeeFinance || req.user.permissions.includes('files:read') ? documents : [],
      inspections,
      expenses: canSeeFinance ? expenses : [],
      margin: marginSummary,
      priceHistory,
      stats: {
        leads: leadsCount ? leadsCount.count : 0,
        testDrives: testDrivesCount ? testDrivesCount.count : 0
      }
    });
  })
);

// ============================================================================
// 4. UPDATE VEHICLE
// ============================================================================
router.put(
  '/:id',
  requirePermission('vehicles:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const vehicleId = parseInt(req.params.id, 10);

    const existing = await one(`SELECT * FROM vehicles WHERE id = $1 AND tenant_id = $2`, [vehicleId, tenantId]);
    if (!existing) return res.status(404).json({ error: 'Vehicle not found' });

    // Handle price change history
    if (req.body.price !== undefined && req.body.price !== null) {
      await handlePriceUpdate(tenantId, vehicleId, existing.price, req.body.price, req.body.currency || existing.currency, req.user.id);
    }

    const { clause, values, nextIndex } = buildUpdate(req.body, UPDATABLE_FIELDS);
    if (!clause) return res.status(400).json({ error: 'No valid fields provided for update' });

    values.push(vehicleId);
    values.push(tenantId);

    const updated = await one(`
      UPDATE vehicles
      SET ${clause}, updated_at = now()
      WHERE id = $${nextIndex} AND tenant_id = $${nextIndex + 1}
      RETURNING *
    `, values);

    await logActivity(
      req.user.id,
      'update',
      'vehicle',
      vehicleId,
      `${req.user.name} updated vehicle ${updated.stock_no}`,
      null,
      tenantId
    );

    res.json(sanitizeVehicleForUser(updated, req.user));
  })
);

// ============================================================================
// 5. STATUS CHANGE
// ============================================================================
router.patch(
  '/:id/status',
  requirePermission('vehicles:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const vehicleId = parseInt(req.params.id, 10);
    const { status, soldPrice, notes } = req.body;

    const validStatuses = ['draft', 'available', 'reserved', 'sold', 'on_hold', 'in_transit', 'archived'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
    }

    if (status === 'sold') {
      const soldResult = await executeSoldFlow(tenantId, vehicleId, { soldPrice, notes }, req.user);
      return res.json(soldResult);
    }

    const updated = await one(`
      UPDATE vehicles
      SET status = $1, updated_at = now()
      WHERE id = $2 AND tenant_id = $3
      RETURNING *
    `, [status, vehicleId, tenantId]);

    if (!updated) return res.status(404).json({ error: 'Vehicle not found' });

    await logActivity(
      req.user.id,
      'update_status',
      'vehicle',
      vehicleId,
      `${req.user.name} changed vehicle ${updated.stock_no} status to ${status}`,
      { status },
      tenantId
    );

    res.json(sanitizeVehicleForUser(updated, req.user));
  })
);

// ============================================================================
// 6. PUBLISH / UNPUBLISH / FEATURE
// ============================================================================
router.patch(
  '/:id/publish',
  requirePermission('vehicles:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const vehicleId = parseInt(req.params.id, 10);
    const { published, featured, featured_until } = req.body;

    const updates = [];
    const vals = [];

    if (published !== undefined) {
      vals.push(Boolean(published));
      updates.push(`published = $${vals.length}`);
      if (published) {
        updates.push(`listed_at = COALESCE(listed_at, now())`);
      }
    }

    if (featured !== undefined) {
      vals.push(Boolean(featured));
      updates.push(`featured = $${vals.length}`);
      if (featured_until !== undefined) {
        vals.push(featured_until ? new Date(featured_until) : null);
        updates.push(`featured_until = $${vals.length}`);
      }
    }

    if (!updates.length) {
      return res.status(400).json({ error: 'Provide published or featured boolean' });
    }

    vals.push(vehicleId);
    vals.push(tenantId);

    const updated = await one(`
      UPDATE vehicles
      SET ${updates.join(', ')}, updated_at = now()
      WHERE id = $${vals.length - 1} AND tenant_id = $${vals.length}
      RETURNING *
    `, vals);

    if (!updated) return res.status(404).json({ error: 'Vehicle not found' });

    await logActivity(
      req.user.id,
      'publish',
      'vehicle',
      vehicleId,
      `${req.user.name} updated visibility for ${updated.stock_no} (Published: ${updated.published}, Featured: ${updated.featured})`,
      { published: updated.published, featured: updated.featured },
      tenantId
    );

    res.json(sanitizeVehicleForUser(updated, req.user));
  })
);

// ============================================================================
// 7. SOLD FLOW
// ============================================================================
router.patch(
  '/:id/sold',
  requirePermission('vehicles:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const vehicleId = parseInt(req.params.id, 10);
    const { soldPrice, soldAt, clientId, notes } = req.body;

    const result = await executeSoldFlow(tenantId, vehicleId, { soldPrice, soldAt, clientId, notes }, req.user);
    res.json(result);
  })
);

// ============================================================================
// 8. DUPLICATE VEHICLE (Clone as Draft)
// ============================================================================
router.post(
  '/:id/duplicate',
  requirePermission('vehicles:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const sourceId = parseInt(req.params.id, 10);

    const source = await one(`SELECT * FROM vehicles WHERE id = $1 AND tenant_id = $2`, [sourceId, tenantId]);
    if (!source) return res.status(404).json({ error: 'Source vehicle not found' });

    const newStockNo = await generateStockNo(tenantId);
    const newSlug = await generateVehicleSlug(tenantId, {
      year: source.year,
      trim: `${source.trim || ''} copy`,
      stockNo: newStockNo
    });

    const cloned = await one(`
      INSERT INTO vehicles (
        tenant_id, stock_no, slug, make_id, model_id, trim, year, body_type, condition, origin,
        mileage_km, fuel_type, transmission, drivetrain, engine_cc, power_hp,
        battery_kwh, range_km, charge_type, seats, doors, steering,
        color_exterior, color_interior, duty_status, price, currency, price_negotiable,
        purchase_price, acquisition_type, description, highlights, features,
        location, status, published, featured, agent_id, created_at, updated_at
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
        $11, $12, $13, $14, $15, $16,
        $17, $18, $19, $20, $21, $22,
        $23, $24, $25, $26, $27, $28,
        $29, $30, $31, COALESCE($32::text[], ARRAY[]::text[]), COALESCE($33::text[], ARRAY[]::text[]),
        $34, 'draft', false, false, $35, now(), now()
      )
      RETURNING *
    `, [
      tenantId, newStockNo, newSlug, source.make_id, source.model_id, `${source.trim || ''} (Copy)`.trim(), source.year, source.body_type, source.condition, source.origin,
      source.mileage_km, source.fuel_type, source.transmission, source.drivetrain, source.engine_cc, source.power_hp,
      source.battery_kwh, source.range_km, source.charge_type, source.seats, source.doors, source.steering,
      source.color_exterior, source.color_interior, source.duty_status, source.price, source.currency, source.price_negotiable,
      source.purchase_price, source.acquisition_type, source.description, Array.isArray(source.highlights) ? source.highlights : [], Array.isArray(source.features) ? source.features : [],
      source.location, req.user.id
    ]);

    await logActivity(
      req.user.id,
      'duplicate',
      'vehicle',
      cloned.id,
      `${req.user.name} duplicated vehicle ${source.stock_no} into new draft ${cloned.stock_no}`,
      { sourceId },
      tenantId
    );

    res.status(201).json(sanitizeVehicleForUser(cloned, req.user));
  })
);

// ============================================================================
// 9. DELETE VEHICLE (Admin only)
// ============================================================================
router.delete(
  '/:id',
  requirePermission('vehicles:delete'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const vehicleId = parseInt(req.params.id, 10);

    const deleted = await one(`
      DELETE FROM vehicles
      WHERE id = $1 AND tenant_id = $2
      RETURNING id, stock_no
    `, [vehicleId, tenantId]);

    if (!deleted) return res.status(404).json({ error: 'Vehicle not found' });

    await logActivity(
      req.user.id,
      'delete',
      'vehicle',
      vehicleId,
      `${req.user.name} deleted vehicle ${deleted.stock_no}`,
      null,
      tenantId
    );

    res.json({ success: true, message: `Vehicle ${deleted.stock_no} deleted successfully` });
  })
);

// ============================================================================
// 10. BULK ACTIONS
// ============================================================================
router.post(
  '/bulk',
  requirePermission('vehicles:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const { ids, action, value } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'ids must be a non-empty array of vehicle IDs' });
    }

    const safeIds = ids.map((id) => parseInt(id, 10)).filter(Boolean);
    let affected = 0;

    switch (action) {
      case 'publish':
        const pubRes = await query(`
          UPDATE vehicles SET published = true, listed_at = COALESCE(listed_at, now()), updated_at = now()
          WHERE id = ANY($1) AND tenant_id = $2
        `, [safeIds, tenantId]);
        affected = pubRes.rowCount;
        break;

      case 'unpublish':
        const unpubRes = await query(`
          UPDATE vehicles SET published = false, updated_at = now()
          WHERE id = ANY($1) AND tenant_id = $2
        `, [safeIds, tenantId]);
        affected = unpubRes.rowCount;
        break;

      case 'feature':
        const featRes = await query(`
          UPDATE vehicles SET featured = true, updated_at = now()
          WHERE id = ANY($1) AND tenant_id = $2
        `, [safeIds, tenantId]);
        affected = featRes.rowCount;
        break;

      case 'unfeature':
        const unfeatRes = await query(`
          UPDATE vehicles SET featured = false, updated_at = now()
          WHERE id = ANY($1) AND tenant_id = $2
        `, [safeIds, tenantId]);
        affected = unfeatRes.rowCount;
        break;

      case 'status':
        if (!value) return res.status(400).json({ error: 'value required for status change' });
        const stRes = await query(`
          UPDATE vehicles SET status = $1, updated_at = now()
          WHERE id = ANY($2) AND tenant_id = $3
        `, [value, safeIds, tenantId]);
        affected = stRes.rowCount;
        break;

      case 'assign_agent':
        const agRes = await query(`
          UPDATE vehicles SET agent_id = $1, updated_at = now()
          WHERE id = ANY($2) AND tenant_id = $3
        `, [value || null, safeIds, tenantId]);
        affected = agRes.rowCount;
        break;

      case 'delete':
        if (!req.user.permissions.includes('*') && !req.user.permissions.includes('vehicles:delete')) {
          return res.status(403).json({ error: 'Missing permission vehicles:delete' });
        }
        const delRes = await query(`
          DELETE FROM vehicles WHERE id = ANY($1) AND tenant_id = $2
        `, [safeIds, tenantId]);
        affected = delRes.rowCount;
        break;

      default:
        return res.status(400).json({ error: `Unknown bulk action: ${action}` });
    }

    await logActivity(
      req.user.id,
      'bulk_action',
      'vehicle',
      null,
      `${req.user.name} performed bulk ${action} on ${affected} vehicle(s)`,
      { action, count: affected },
      tenantId
    );

    res.json({ success: true, affected, action });
  })
);

// ============================================================================
// 11. SUB-RESOURCES: EXPENSES
// ============================================================================
router.get(
  '/:id/expenses',
  requirePermission('vehicle_expenses:read'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const vehicleId = parseInt(req.params.id, 10);

    const rows = await many(`
      SELECT e.*, u.name AS created_by_name
      FROM vehicle_expenses e
      LEFT JOIN users u ON u.id = e.created_by
      WHERE e.vehicle_id = $1 AND e.tenant_id = $2
      ORDER BY e.paid_at DESC, e.id DESC
    `, [vehicleId, tenantId]);

    res.json(rows);
  })
);

router.post(
  '/:id/expenses',
  requirePermission('vehicle_expenses:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const vehicleId = parseInt(req.params.id, 10);
    const { category, amount, currency, paid_at, vendor, notes, receipt_file_id } = req.body;

    if (!category || amount === undefined) {
      return res.status(400).json({ error: 'category and amount are required' });
    }

    const expense = await one(`
      INSERT INTO vehicle_expenses (
        tenant_id, vehicle_id, category, amount, currency, paid_at, vendor, notes, receipt_file_id, created_by, created_at, updated_at
      )
      VALUES ($1, $2, $3, $4, COALESCE($5, 'ETB'), COALESCE($6, CURRENT_DATE), $7, $8, $9, $10, now(), now())
      RETURNING *
    `, [
      tenantId, vehicleId, category, Number(amount), currency, paid_at, vendor || null, notes || null, receipt_file_id || null, req.user.id
    ]);

    await logActivity(
      req.user.id,
      'create_expense',
      'vehicle',
      vehicleId,
      `${req.user.name} logged expense of ${amount} for ${category}`,
      { expenseId: expense.id, amount, category },
      tenantId
    );

    res.status(201).json(expense);
  })
);

router.delete(
  '/:id/expenses/:expenseId',
  requirePermission('vehicle_expenses:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const expenseId = parseInt(req.params.expenseId, 10);

    const deleted = await one(`
      DELETE FROM vehicle_expenses WHERE id = $1 AND tenant_id = $2 RETURNING id, amount, category
    `, [expenseId, tenantId]);

    if (!deleted) return res.status(404).json({ error: 'Expense not found' });
    res.json({ success: true, deleted });
  })
);

// ============================================================================
// 12. SUB-RESOURCES: INSPECTIONS
// ============================================================================
router.get(
  '/:id/inspections',
  requirePermission('vehicles:read'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const vehicleId = parseInt(req.params.id, 10);

    const rows = await many(`
      SELECT i.*, u.name AS inspector_name
      FROM vehicle_inspections i
      LEFT JOIN users u ON u.id = i.inspected_by
      WHERE i.vehicle_id = $1 AND i.tenant_id = $2
      ORDER BY i.inspected_at DESC
    `, [vehicleId, tenantId]);

    res.json(rows);
  })
);

router.post(
  '/:id/inspections',
  requirePermission('vehicles:write'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const vehicleId = parseInt(req.params.id, 10);
    const { overall_score, checklist, notes, show_publicly, report_file_id, inspected_at } = req.body;

    const inspection = await one(`
      INSERT INTO vehicle_inspections (
        tenant_id, vehicle_id, inspected_by, inspected_at, overall_score, checklist, notes, show_publicly, report_file_id, created_at, updated_at
      )
      VALUES ($1, $2, $3, COALESCE($4, now()), $5, COALESCE($6::jsonb, '{}'::jsonb), $7, COALESCE($8, false), $9, now(), now())
      RETURNING *
    `, [
      tenantId, vehicleId, req.user.id, inspected_at, overall_score || null,
      typeof checklist === 'object' ? JSON.stringify(checklist) : '{}',
      notes || null, Boolean(show_publicly), report_file_id || null
    ]);

    await logActivity(
      req.user.id,
      'create_inspection',
      'vehicle',
      vehicleId,
      `${req.user.name} created inspection report (Score: ${overall_score || 'N/A'})`,
      { inspectionId: inspection.id },
      tenantId
    );

    res.status(201).json(inspection);
  })
);

// ============================================================================
// 13. SUB-RESOURCES: PRICE HISTORY
// ============================================================================
router.get(
  '/:id/price-history',
  requirePermission('vehicles:read'),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId || config.agencyId || 1;
    const vehicleId = parseInt(req.params.id, 10);

    const rows = await many(`
      SELECT ph.*, u.name AS changed_by_name
      FROM vehicle_price_history ph
      LEFT JOIN users u ON u.id = ph.changed_by
      WHERE ph.vehicle_id = $1 AND ph.tenant_id = $2
      ORDER BY ph.changed_at DESC
    `, [vehicleId, tenantId]);

    res.json(rows);
  })
);

// ============================================================================
// 14. SUB-RESOURCES: MEDIA REORDERING & COVER
// ============================================================================
router.patch(
  '/:id/files/reorder',
  requirePermission('vehicles:write'),
  asyncHandler(async (req, res) => {
    const vehicleId = parseInt(req.params.id, 10);
    const { fileIds } = req.body; // array of file IDs in new sort order

    if (!Array.isArray(fileIds) || !fileIds.length) {
      return res.status(400).json({ error: 'fileIds must be an array of IDs' });
    }

    for (let i = 0; i < fileIds.length; i++) {
      await query(`
        UPDATE files SET sort_order = $1
        WHERE id = $2 AND entity_type = 'vehicle' AND entity_id = $3
      `, [i, parseInt(fileIds[i], 10), vehicleId]);
    }

    res.json({ success: true, count: fileIds.length });
  })
);

export default router;
