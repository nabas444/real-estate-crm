import { Router } from 'express';
import config from '../config.js';
import { one, many, query } from '../db.js';
import { asyncHandler, logActivity } from '../util/helpers.js';
import { verifyBotProtection } from '../middleware/botProtection.js';
import notificationService from '../services/notificationService.js';
import {
  buildVehicleSearchQuery,
  getVehicleFacets,
  getAutocompleteSuggestions
} from '../services/vehicleSearchService.js';

const router = Router();
const AGENCY_ID = config.agencyId || 1;

/**
 * Feature Flag Middleware:
 * Gated by setting 'modules.cars_enabled'. When disabled, return 404.
 */
async function requireCarsModuleEnabled(req, res, next) {
  try {
    const row = await one(`
      SELECT value FROM settings
      WHERE key = 'modules.cars_enabled' AND (tenant_id = $1 OR tenant_id IS NULL)
      ORDER BY tenant_id DESC NULLS LAST
      LIMIT 1
    `, [AGENCY_ID]);

    const isEnabled = row ? Boolean(row.value === true || row.value === 'true') : false;
    if (!isEnabled) {
      return res.status(404).json({ error: 'Cars module is currently disabled', code: 'MODULE_DISABLED' });
    }
    next();
  } catch (err) {
    next(err);
  }
}

router.use(requireCarsModuleEnabled);

// ============================================================================
// 1. CARS CONFIGURATION (Landing settings, showroom, contact channels)
// ============================================================================
router.get(
  '/config',
  asyncHandler(async (req, res) => {
    const [landingRow, settingsRow, agencyRow] = await Promise.all([
      one(`SELECT value FROM settings WHERE key = 'cars.landing' AND (tenant_id = $1 OR tenant_id IS NULL) LIMIT 1`, [AGENCY_ID]),
      one(`SELECT value FROM settings WHERE key = 'cars.settings' AND (tenant_id = $1 OR tenant_id IS NULL) LIMIT 1`, [AGENCY_ID]),
      one(`SELECT name, logo_url, phone, email, address, city FROM organizations WHERE id = $1`, [AGENCY_ID])
    ]);

    const landingConfig = landingRow?.value || {};
    const carsSettings = settingsRow?.value || {};
    const agency = agencyRow || {};

    res.json({
      heroTitle: landingConfig.heroTitle || 'Find Your Perfect Car with Confidence',
      heroSubtitle: landingConfig.heroSubtitle || 'Verified inventory, inspected quality, and transparent pricing in Addis Ababa.',
      heroBackgroundUrl: landingConfig.heroBackgroundUrl || '/cars-hero.webp',
      budgetRanges: landingConfig.budgetRanges || [
        { label: 'Under 1M ETB', max: 1000000 },
        { label: '1M - 2M ETB', min: 1000000, max: 2000000 },
        { label: '2M - 4M ETB', min: 2000000, max: 4000000 },
        { label: '4M+ ETB', min: 4000000 }
      ],
      trustBadges: landingConfig.trustBadges || [
        { icon: 'shield', title: '150-Point Inspection', desc: 'Every car thoroughly checked by technicians' },
        { icon: 'checkSquare', title: 'Verified Ownership', desc: 'Libre and Bolo documentation cleared' },
        { icon: 'dollar', title: 'Bank Financing', desc: 'Fast approval with partner Ethiopian banks' },
        { icon: 'headphones', title: 'Dedicated Support', desc: 'Direct WhatsApp and Telegram assistance' }
      ],
      contactChannels: {
        phone: landingConfig.contactChannels?.phone || agency.phone || '+251911000000',
        whatsapp: landingConfig.contactChannels?.whatsapp || agency.phone || '+251911000000',
        telegram: landingConfig.contactChannels?.telegram || 'propertee_cars'
      },
      showroom: {
        name: agency.name || 'propertee Showroom',
        address: agency.address || 'Bole Sub-City',
        city: agency.city || 'Addis Ababa',
        hours: landingConfig.showroomHours || 'Mon - Sat: 8:30 AM - 6:30 PM',
        latitude: landingConfig.showroomLat || 8.9806,
        longitude: landingConfig.showroomLng || 38.7578
      },
      faq: landingConfig.faq || [
        { q: 'Can I inspect the car with my own mechanic?', a: 'Yes, we encourage third-party pre-purchase inspections at our showroom.' },
        { q: 'Do you accept trade-ins for real estate or other cars?', a: 'Yes! You can trade-in your existing vehicle towards any of our cars or property developments.' },
        { q: 'How does bank auto-financing work?', a: 'We work with leading banks (Awash, CBE, Dashen) to prepare your pre-approval with down payments as low as 20%.' }
      ],
      settings: {
        defaultCurrency: carsSettings.defaultCurrency || 'ETB',
        mileageUnit: carsSettings.mileageUnit || 'km',
        showVinPublicly: Boolean(carsSettings.showVinPublicly),
        showPlatePublicly: Boolean(carsSettings.showPlatePublicly)
      }
    });
  })
);

// ============================================================================
// 2. SEARCH & BROWSE INVENTORY
// ============================================================================
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { sql, countSql, vals, page, pageSize } = buildVehicleSearchQuery(req.query, AGENCY_ID);

    const [items, countRes] = await Promise.all([
      many(sql, vals),
      one(countSql, vals.slice(0, vals.length))
    ]);

    const total = countRes ? countRes.total : 0;
    const totalPages = Math.ceil(total / pageSize);

    res.json({
      items,
      total,
      page,
      pageSize,
      totalPages,
      hasMore: page < totalPages
    });
  })
);

// ============================================================================
// 3. SEARCH FACETS
// ============================================================================
router.get(
  '/facets',
  asyncHandler(async (req, res) => {
    const facets = await getVehicleFacets(req.query, AGENCY_ID);
    res.json(facets);
  })
);

// ============================================================================
// 4. AUTOCOMPLETE SUGGESTIONS
// ============================================================================
router.get(
  '/suggest',
  asyncHandler(async (req, res) => {
    const suggestions = await getAutocompleteSuggestions(req.query.q, AGENCY_ID);
    res.json(suggestions);
  })
);

// ============================================================================
// 5. FEATURED & NEW ARRIVALS
// ============================================================================
router.get(
  '/featured',
  asyncHandler(async (req, res) => {
    const featured = await many(`
      SELECT v.id, v.stock_no, v.slug, v.trim, v.year, v.body_type, v.condition,
             v.mileage_km, v.fuel_type, v.transmission, v.drivetrain,
             v.price, v.currency, v.original_price, v.price_negotiable,
             v.location, v.featured, v.created_at,
             m.name AS make_name, m.slug AS make_slug,
             mo.name AS model_name, mo.slug AS model_slug,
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
      WHERE v.tenant_id = $1 AND v.published = true AND v.status = 'available' AND v.featured = true
      ORDER BY v.created_at DESC
      LIMIT 8
    `, [AGENCY_ID]);

    const newArrivals = await many(`
      SELECT v.id, v.stock_no, v.slug, v.trim, v.year, v.body_type, v.condition,
             v.mileage_km, v.fuel_type, v.transmission, v.drivetrain,
             v.price, v.currency, v.original_price, v.price_negotiable,
             v.location, v.featured, v.created_at,
             m.name AS make_name, m.slug AS make_slug,
             mo.name AS model_name, mo.slug AS model_slug,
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
      WHERE v.tenant_id = $1 AND v.published = true AND v.status = 'available'
      ORDER BY v.created_at DESC
      LIMIT 8
    `, [AGENCY_ID]);

    res.json({ featured, newArrivals });
  })
);

// ============================================================================
// 6. MAKES WITH VEHICLE COUNTS (For brand grid)
// ============================================================================
router.get(
  '/makes',
  asyncHandler(async (req, res) => {
    const makes = await many(`
      SELECT m.id, m.name, m.slug, m.logo_url, COUNT(v.id)::int AS count
      FROM vehicle_makes m
      LEFT JOIN vehicles v ON v.make_id = m.id AND v.tenant_id = m.tenant_id AND v.published = true AND v.status = 'available'
      WHERE m.tenant_id = $1 AND m.active = true
      GROUP BY m.id
      ORDER BY count DESC, m.sort_order ASC, m.name ASC
    `, [AGENCY_ID]);

    res.json(makes);
  })
);

// ============================================================================
// 7. BODY TYPES WITH COUNTS
// ============================================================================
router.get(
  '/body-types',
  asyncHandler(async (req, res) => {
    const bodies = await many(`
      SELECT LOWER(body_type) AS body_type, COUNT(*)::int AS count
      FROM vehicles
      WHERE tenant_id = $1 AND published = true AND status = 'available' AND body_type IS NOT NULL
      GROUP BY LOWER(body_type)
      ORDER BY count DESC
    `, [AGENCY_ID]);

    res.json(bodies);
  })
);

// ============================================================================
// 8. FINANCE PARTNERS (For Loan Calculator)
// ============================================================================
router.get(
  '/finance-partners',
  asyncHandler(async (req, res) => {
    const partners = await many(`
      SELECT id, name, type, logo_url, min_down_payment_pct, max_term_months, interest_rate_pct, notes
      FROM vehicle_finance_partners
      WHERE tenant_id = $1 AND active = true
      ORDER BY sort_order ASC, name ASC
    `, [AGENCY_ID]);

    res.json(partners);
  })
);

// ============================================================================
// 9. VEHICLE DETAIL VIEW (by SEO Slug)
// ============================================================================
router.get(
  '/:slug',
  asyncHandler(async (req, res) => {
    const { slug } = req.params;

    // Projection explicitly excludes private fields
    const vehicle = await one(`
      SELECT v.id, v.stock_no, v.slug, v.vin, v.trim, v.year, v.body_type, v.condition, v.origin,
             v.mileage_km, v.fuel_type, v.transmission, v.drivetrain, v.engine_cc, v.power_hp,
             v.battery_kwh, v.range_km, v.charge_type, v.seats, v.doors, v.steering,
             v.color_exterior, v.color_interior, v.duty_status, v.ownership_doc_status,
             v.inspection_sticker_until, v.accident_history, v.owners_count,
             v.price, v.currency, v.original_price, v.price_negotiable,
             v.description, v.highlights, v.features, v.video_url,
             v.location, v.latitude, v.longitude, v.status, v.published, v.featured,
             v.views, v.inquiries, v.created_at, v.sold_at,
             m.name AS make_name, m.slug AS make_slug, m.logo_url AS make_logo,
             mo.name AS model_name, mo.slug AS model_slug,
             u.id AS agent_id, u.name AS agent_name, u.avatar_url AS agent_avatar, u.phone AS agent_phone, u.title AS agent_title
      FROM vehicles v
      LEFT JOIN vehicle_makes m ON m.id = v.make_id
      LEFT JOIN vehicle_models mo ON mo.id = v.model_id
      LEFT JOIN users u ON u.id = v.agent_id
      WHERE (v.slug = $1 OR v.id::text = $1) AND v.tenant_id = $2 AND v.published = true
    `, [slug, AGENCY_ID]);

    if (!vehicle) return res.status(404).json({ error: 'Vehicle listing not found' });

    // Fetch photos
    const photos = await many(`
      SELECT id, original_name, url, thumbnail_url, optimized_url, variants, sort_order
      FROM files
      WHERE entity_type = 'vehicle' AND entity_id = $1 AND category = 'photo'
      ORDER BY sort_order ASC, id ASC
    `, [vehicle.id]);

    // Fetch public inspection report if verified
    const inspection = await one(`
      SELECT overall_score, checklist, notes, inspected_at
      FROM vehicle_inspections
      WHERE vehicle_id = $1 AND tenant_id = $2 AND show_publicly = true
      ORDER BY inspected_at DESC LIMIT 1
    `, [vehicle.id, AGENCY_ID]);

    // Fetch similar vehicles (same body type or price band)
    const similarVehicles = await many(`
      SELECT v.id, v.stock_no, v.slug, v.trim, v.year, v.body_type, v.condition,
             v.mileage_km, v.fuel_type, v.transmission, v.price, v.currency, v.original_price,
             m.name AS make_name, mo.name AS model_name,
             (SELECT url FROM files f WHERE f.entity_type = 'vehicle' AND f.entity_id = v.id AND f.category = 'photo'
              ORDER BY f.sort_order ASC LIMIT 1) AS cover,
             (SELECT COALESCE(thumbnail_url, variants->'thumbnail'->>'url', url)
              FROM files f WHERE f.entity_type = 'vehicle' AND f.entity_id = v.id AND f.category = 'photo'
              ORDER BY f.sort_order ASC LIMIT 1) AS cover_thumbnail
      FROM vehicles v
      LEFT JOIN vehicle_makes m ON m.id = v.make_id
      LEFT JOIN vehicle_models mo ON mo.id = v.model_id
      WHERE v.tenant_id = $1 AND v.published = true AND v.status = 'available'
        AND v.id != $2
        AND (v.body_type = $3 OR (v.price BETWEEN $4 * 0.75 AND $4 * 1.25))
      ORDER BY (v.body_type = $3) DESC, v.views DESC
      LIMIT 4
    `, [AGENCY_ID, vehicle.id, vehicle.body_type, vehicle.price]);

    // Check cars settings for VIN toggle
    const settingsRow = await one(`SELECT value FROM settings WHERE key = 'cars.settings' AND tenant_id = $1`, [AGENCY_ID]);
    const showVin = Boolean(settingsRow?.value?.showVinPublicly);
    if (!showVin && vehicle.vin) {
      // Obfuscate VIN, showing only last 6 characters
      vehicle.vin = `***${vehicle.vin.slice(-6)}`;
    }

    // Increment view count
    await query('UPDATE vehicles SET views = views + 1 WHERE id = $1', [vehicle.id]);
    vehicle.views = (vehicle.views || 0) + 1;

    res.json({
      ...vehicle,
      photos,
      inspection,
      similarVehicles
    });
  })
);

// ============================================================================
// 10. PUBLIC INQUIRY
// ============================================================================
router.post(
  '/:id/inquiry',
  verifyBotProtection,
  asyncHandler(async (req, res) => {
    const vehicleId = parseInt(req.params.id, 10);
    const { name, phone, email, message, wants_financing, trade_in_info } = req.body;

    if (!name || !phone) {
      return res.status(400).json({ error: 'Name and phone number are required' });
    }

    const vehicle = await one(`
      SELECT v.id, v.stock_no, v.year, v.trim, v.agent_id, m.name AS make_name, mo.name AS model_name
      FROM vehicles v
      LEFT JOIN vehicle_makes m ON m.id = v.make_id
      LEFT JOIN vehicle_models mo ON mo.id = v.model_id
      WHERE v.id = $1 AND v.tenant_id = $2
    `, [vehicleId, AGENCY_ID]);

    if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });

    const title = `${vehicle.year || ''} ${vehicle.make_name || ''} ${vehicle.model_name || ''}`.trim() || vehicle.stock_no;

    // Create lead
    const lead = await one(`
      INSERT INTO leads (
        tenant_id, name, phone, email, interest_type, interested_vehicle_id, wants_financing, trade_in_details, source, notes, status, created_at, updated_at
      )
      VALUES (
        $1, $2, $3, $4, 'vehicle', $5, COALESCE($6, false), $7, 'website', $8, 'new', now(), now()
      )
      RETURNING id
    `, [
      AGENCY_ID, name.trim(), phone.trim(), email ? email.trim() : null,
      vehicleId, Boolean(wants_financing),
      trade_in_info ? JSON.stringify(trade_in_info) : null,
      message || `Inquiry for vehicle ${vehicle.stock_no} (${title})`
    ]);

    // Increment inquiries counter on vehicle
    query('UPDATE vehicles SET inquiries = inquiries + 1 WHERE id = $1', [vehicleId]).catch(() => {});

    // Dispatch notification
    notificationService.dispatchNotification({
      type: 'new_vehicle_inquiry',
      title: `New Vehicle Inquiry: ${name}`,
      message: `${name} (${phone}) inquired about vehicle ${vehicle.stock_no} (${title})`,
      tenantId: AGENCY_ID,
      userId: vehicle.agent_id || null,
      metadata: { leadId: lead.id, vehicleId, stockNo: vehicle.stock_no }
    }).catch(() => {});

    res.status(201).json({
      success: true,
      message: 'Your inquiry has been submitted. Our team will contact you shortly.',
      leadId: lead.id
    });
  })
);

// ============================================================================
// 11. BOOK TEST DRIVE
// ============================================================================
router.post(
  '/:id/test-drive',
  verifyBotProtection,
  asyncHandler(async (req, res) => {
    const vehicleId = parseInt(req.params.id, 10);
    const { name, phone, email, message } = req.body;
    const preferredDate = req.body.preferredDate || req.body.preferred_date;
    const preferredTime = req.body.preferredTime || req.body.preferred_time || '10:00';

    if (!name || !phone || !preferredDate) {
      return res.status(400).json({ error: 'Name, phone number, and preferred date are required' });
    }

    const vehicle = await one(`
      SELECT v.id, v.stock_no, v.year, v.trim, v.agent_id, m.name AS make_name, mo.name AS model_name
      FROM vehicles v
      LEFT JOIN vehicle_makes m ON m.id = v.make_id
      LEFT JOIN vehicle_models mo ON mo.id = v.model_id
      WHERE v.id = $1 AND v.tenant_id = $2
    `, [vehicleId, AGENCY_ID]);

    if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });

    const title = `${vehicle.year || ''} ${vehicle.make_name || ''} ${vehicle.model_name || ''}`.trim() || vehicle.stock_no;
    const startsAt = new Date(`${preferredDate}T${preferredTime || '10:00'}:00`);

    // 1. Create lead
    const lead = await one(`
      INSERT INTO leads (
        tenant_id, name, phone, email, interest_type, interested_vehicle_id, source, notes, status, created_at, updated_at
      )
      VALUES (
        $1, $2, $3, $4, 'vehicle', $5, 'test_drive_booking', $6, 'new', now(), now()
      )
      RETURNING id
    `, [
      AGENCY_ID, name.trim(), phone.trim(), email ? email.trim() : null,
      vehicleId, `Requested Test Drive for ${vehicle.stock_no} on ${preferredDate}. ${message || ''}`
    ]);

    // 2. Create appointment
    const appointment = await one(`
      INSERT INTO appointments (
        tenant_id, title, vehicle_id, agent_id, starts_at, type, status, location, notes, created_at, updated_at
      )
      VALUES (
        $1, $2, $3, $4, $5, 'test_drive', 'scheduled', 'Showroom', $6, now(), now()
      )
      RETURNING id
    `, [
      AGENCY_ID,
      `Test Drive: ${vehicle.stock_no} (${name})`,
      vehicleId,
      vehicle.agent_id || null,
      startsAt,
      `Client: ${name} (${phone}) - Vehicle: ${title}`
    ]);

    // Dispatch notification
    notificationService.dispatchNotification({
      type: 'test_drive_booked',
      title: `Test Drive Booked: ${vehicle.stock_no}`,
      message: `${name} booked a test drive for ${title} on ${preferredDate} at ${preferredTime || '10:00'}`,
      tenantId: AGENCY_ID,
      userId: vehicle.agent_id || null,
      metadata: { appointmentId: appointment.id, vehicleId, leadId: lead.id }
    }).catch(() => {});

    res.status(201).json({
      success: true,
      message: 'Test drive booked successfully! We will confirm your schedule shortly.',
      appointmentId: appointment.id
    });
  })
);

// ============================================================================
// 12. MAKE AN OFFER
// ============================================================================
router.post(
  '/:id/offer',
  verifyBotProtection,
  asyncHandler(async (req, res) => {
    const vehicleId = parseInt(req.params.id, 10);
    const { name, phone, email, offeredPrice, message } = req.body;

    if (!name || !phone || !offeredPrice) {
      return res.status(400).json({ error: 'Name, phone number, and offer price are required' });
    }

    const vehicle = await one(`
      SELECT v.id, v.stock_no, v.year, v.price, v.currency, v.agent_id, m.name AS make_name, mo.name AS model_name
      FROM vehicles v
      LEFT JOIN vehicle_makes m ON m.id = v.make_id
      LEFT JOIN vehicle_models mo ON mo.id = v.model_id
      WHERE v.id = $1 AND v.tenant_id = $2
    `, [vehicleId, AGENCY_ID]);

    if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });

    const title = `${vehicle.year || ''} ${vehicle.make_name || ''} ${vehicle.model_name || ''}`.trim() || vehicle.stock_no;

    const lead = await one(`
      INSERT INTO leads (
        tenant_id, name, phone, email, interest_type, interested_vehicle_id, source, notes, status, created_at, updated_at
      )
      VALUES (
        $1, $2, $3, $4, 'vehicle', $5, 'offer', $6, 'new', now(), now()
      )
      RETURNING id
    `, [
      AGENCY_ID, name.trim(), phone.trim(), email ? email.trim() : null,
      vehicleId, `Offered ${offeredPrice} ${vehicle.currency || 'ETB'} (Listing price: ${vehicle.price}). ${message || ''}`
    ]);

    notificationService.dispatchNotification({
      type: 'new_vehicle_offer',
      title: `Offer Received: ${vehicle.stock_no}`,
      message: `${name} offered ${offeredPrice} ${vehicle.currency || 'ETB'} for ${title}`,
      tenantId: AGENCY_ID,
      userId: vehicle.agent_id || null,
      metadata: { leadId: lead.id, vehicleId, offeredPrice }
    }).catch(() => {});

    res.status(201).json({
      success: true,
      message: 'Your offer has been submitted to our sales team for consideration.',
      leadId: lead.id
    });
  })
);

// ============================================================================
// 13. TRADE-IN / VALUATION REQUEST
// ============================================================================
router.post(
  '/trade-in',
  verifyBotProtection,
  asyncHandler(async (req, res) => {
    const { name, phone, email, make, model, year, mileage_km, condition, expected_price, notes, interested_vehicle_id } = req.body;

    if (!name || !phone || !make || !model) {
      return res.status(400).json({ error: 'Name, phone, make, and model are required for trade-in requests' });
    }

    const tradeIn = await one(`
      INSERT INTO vehicle_trade_in_requests (
        tenant_id, name, phone, email, make, model, year, mileage_km, condition, expected_price, notes, interested_vehicle_id, status, created_at, updated_at
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'new', now(), now()
      )
      RETURNING *
    `, [
      AGENCY_ID, name.trim(), phone.trim(), email ? email.trim() : null,
      make.trim(), model.trim(), year ? parseInt(year, 10) : null,
      mileage_km ? parseInt(mileage_km, 10) : null,
      condition || 'good',
      expected_price ? Number(expected_price) : null,
      notes || null,
      interested_vehicle_id ? parseInt(interested_vehicle_id, 10) : null
    ]);

    notificationService.dispatchNotification({
      type: 'new_trade_in_request',
      title: `Trade-in Request: ${make} ${model}`,
      message: `${name} (${phone}) submitted trade-in valuation for ${year || ''} ${make} ${model}`,
      tenantId: AGENCY_ID,
      metadata: { tradeInId: tradeIn.id }
    }).catch(() => {});

    res.status(201).json({
      success: true,
      message: 'Trade-in valuation request received. We will inspect and provide an offer shortly.',
      id: tradeIn.id
    });
  })
);

export default router;
