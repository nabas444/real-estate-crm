import crypto from 'crypto';
import { one, many, query } from '../db.js';

// Short-lived in-memory cache for facets (30-second TTL)
const facetCache = new Map();
const FACET_CACHE_TTL_MS = 30 * 1000;

function getCachedFacet(key) {
  const cached = facetCache.get(key);
  if (!cached) return null;
  if (Date.now() - cached.timestamp > FACET_CACHE_TTL_MS) {
    facetCache.delete(key);
    return null;
  }
  return cached.data;
}

function setCachedFacet(key, data) {
  if (facetCache.size >= 500) {
    const oldestKey = facetCache.keys().next().value;
    facetCache.delete(oldestKey);
  }
  facetCache.set(key, { data, timestamp: Date.now() });
}

export function clearFacetCache() {
  facetCache.clear();
}

/**
 * Builds parameterized SQL search query for vehicles
 */
export function buildVehicleSearchQuery(params = {}, agencyId = 1) {
  const conds = ['v.tenant_id = $1', 'v.published = true'];
  const vals = [agencyId];

  const add = (clause, val) => {
    vals.push(val);
    conds.push(clause.replace(/\?/g, `$${vals.length}`));
  };

  // Status handling: by default only 'available'. If include_reserved, include 'reserved'.
  if (params.status === 'sold') {
    add(`v.status = ? AND v.sold_at >= (NOW() - INTERVAL '30 days')`, 'sold');
  } else if (params.include_reserved === 'true' || params.include_reserved === true) {
    conds.push(`v.status IN ('available', 'reserved')`);
  } else {
    conds.push(`v.status = 'available'`);
  }

  // Keyword search (Free text token match + trigram similarity)
  if (params.q && params.q.trim()) {
    const q = params.q.trim();
    vals.push(q);
    const qParamIdx = vals.length;
    conds.push(`(
      v.search_tsv @@ plainto_tsquery('simple', $${qParamIdx}) OR
      v.stock_no ILIKE '%' || $${qParamIdx} || '%' OR
      v.trim ILIKE '%' || $${qParamIdx} || '%' OR
      m.name ILIKE '%' || $${qParamIdx} || '%' OR
      mo.name ILIKE '%' || $${qParamIdx} || '%' OR
      similarity(m.name || ' ' || mo.name, $${qParamIdx}) > 0.3
    )`);
  }

  // Make filter (slug, make_id, or array)
  if (params.make_id) {
    add('v.make_id = ?', parseInt(params.make_id, 10));
  } else if (params.make) {
    const makes = Array.isArray(params.make) ? params.make : params.make.split(',').map(s => s.trim()).filter(Boolean);
    if (makes.length === 1) add('m.slug = ?', makes[0]);
    else if (makes.length > 1) add('m.slug = ANY(?::text[])', makes.slice(0, 15));
  }

  // Model filter (slug, model_id, or array)
  if (params.model_id) {
    add('v.model_id = ?', parseInt(params.model_id, 10));
  } else if (params.model) {
    const models = Array.isArray(params.model) ? params.model : params.model.split(',').map(s => s.trim()).filter(Boolean);
    if (models.length === 1) add('mo.slug = ?', models[0]);
    else if (models.length > 1) add('mo.slug = ANY(?::text[])', models.slice(0, 15));
  }

  // Body type filter (suv, sedan, hatchback, pickup, van, coupe, wagon, minibus)
  if (params.body_type) {
    const bodies = Array.isArray(params.body_type) ? params.body_type : params.body_type.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    if (bodies.length === 1) add('LOWER(v.body_type) = ?', bodies[0]);
    else if (bodies.length > 1) add('LOWER(v.body_type) = ANY(?::text[])', bodies.slice(0, 10));
  }

  // Condition (new, used, certified)
  if (params.condition) {
    const conditions = Array.isArray(params.condition) ? params.condition : params.condition.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    if (conditions.length === 1) add('LOWER(v.condition) = ?', conditions[0]);
    else if (conditions.length > 1) add('LOWER(v.condition) = ANY(?::text[])', conditions.slice(0, 5));
  }

  // Fuel type (petrol, diesel, hybrid, electric, plug_in_hybrid)
  if (params.fuel) {
    const fuels = Array.isArray(params.fuel) ? params.fuel : params.fuel.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    if (fuels.includes('electric_all')) {
      conds.push(`LOWER(v.fuel_type) IN ('electric', 'hybrid', 'plug_in_hybrid')`);
    } else if (fuels.length === 1) {
      add('LOWER(v.fuel_type) = ?', fuels[0]);
    } else if (fuels.length > 1) {
      add('LOWER(v.fuel_type) = ANY(?::text[])', fuels.slice(0, 10));
    }
  }

  // Transmission
  if (params.transmission) {
    const trans = Array.isArray(params.transmission) ? params.transmission : params.transmission.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    if (trans.length === 1) add('LOWER(v.transmission) = ?', trans[0]);
    else if (trans.length > 1) add('LOWER(v.transmission) = ANY(?::text[])', trans.slice(0, 5));
  }

  // Drivetrain
  if (params.drivetrain) {
    const drive = Array.isArray(params.drivetrain) ? params.drivetrain : params.drivetrain.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    if (drive.length === 1) add('LOWER(v.drivetrain) = ?', drive[0]);
    else if (drive.length > 1) add('LOWER(v.drivetrain) = ANY(?::text[])', drive.slice(0, 5));
  }

  // Duty status (tax_paid, duty_free, bonded)
  if (params.duty_status) {
    const duties = Array.isArray(params.duty_status) ? params.duty_status : params.duty_status.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    if (duties.length === 1) add('LOWER(v.duty_status) = ?', duties[0]);
    else if (duties.length > 1) add('LOWER(v.duty_status) = ANY(?::text[])', duties.slice(0, 5));
  }

  // Steering
  if (params.steering) {
    add('LOWER(v.steering) = ?', String(params.steering).trim().toLowerCase());
  }

  // Origin (local, imported)
  if (params.origin) {
    add('LOWER(v.origin) = ?', String(params.origin).trim().toLowerCase());
  }

  // Exterior color
  if (params.color) {
    add('v.color_exterior ILIKE ?', `%${params.color.trim()}%`);
  }

  // Numeric boundaries
  const pMin = params.price_min || params.min_price;
  const pMax = params.price_max || params.max_price;
  const yMin = params.year_min || params.min_year;
  const yMax = params.year_max || params.max_year;
  if (pMin) add('v.price >= ?', Math.max(0, Number(pMin)));
  if (pMax) add('v.price <= ?', Math.max(0, Number(pMax)));
  if (yMin) add('v.year >= ?', parseInt(yMin, 10));
  if (yMax) add('v.year <= ?', parseInt(yMax, 10));
  if (params.mileage_max) add('v.mileage_km <= ?', parseInt(params.mileage_max, 10));
  if (params.engine_min) add('v.engine_cc >= ?', parseInt(params.engine_min, 10));
  if (params.engine_max) add('v.engine_cc <= ?', parseInt(params.engine_max, 10));
  if (params.seats) add('v.seats >= ?', parseInt(params.seats, 10));

  // Features multi-select (AND-logic: vehicle must contain ALL selected features)
  if (params.features) {
    const featureKeys = Array.isArray(params.features)
      ? params.features
      : params.features.split(',').map(f => f.trim().toLowerCase()).filter(Boolean);
    if (featureKeys.length > 0) {
      add('v.features @> ?::text[]', featureKeys.slice(0, 20));
    }
  }

  // Quick chips & market toggles
  if (params.negotiable_only === 'true' || params.negotiable_only === true) {
    conds.push('v.price_negotiable = true');
  }
  if (params.price_reduced === 'true' || params.price_reduced === true) {
    conds.push('v.original_price IS NOT NULL AND v.original_price > v.price');
  }
  if (params.certified_only === 'true' || params.certified_only === true) {
    conds.push("v.condition = 'certified'");
  }
  if (params.featured_only === 'true' || params.featured_only === true) {
    conds.push('v.featured = true');
  }
  if (params.new_arrivals === 'true' || params.new_arrivals === true) {
    conds.push("v.created_at >= (NOW() - INTERVAL '14 days')");
  }
  if (params.with_video === 'true' || params.with_video === true) {
    conds.push("v.video_url IS NOT NULL AND v.video_url != ''");
  }
  if (params.location) {
    add('v.location ILIKE ?', `%${params.location.trim()}%`);
  }

  // Sorting
  let orderBy = 'v.created_at DESC';
  const sort = String(params.sort || 'newest').toLowerCase();
  switch (sort) {
    case 'price_asc':
      orderBy = 'v.price ASC, v.created_at DESC';
      break;
    case 'price_desc':
      orderBy = 'v.price DESC, v.created_at DESC';
      break;
    case 'year_desc':
      orderBy = 'v.year DESC NULLS LAST, v.created_at DESC';
      break;
    case 'mileage_asc':
      orderBy = 'v.mileage_km ASC NULLS LAST, v.created_at DESC';
      break;
    case 'most_viewed':
      orderBy = 'v.views DESC, v.created_at DESC';
      break;
    case 'best_match':
      if (params.q && params.q.trim()) {
        vals.push(params.q.trim());
        const matchIdx = vals.length;
        orderBy = `ts_rank(v.search_tsv, plainto_tsquery('simple', $${matchIdx})) DESC, similarity(m.name || ' ' || mo.name, $${matchIdx}) DESC, v.created_at DESC`;
      } else {
        orderBy = 'v.created_at DESC';
      }
      break;
    case 'newest':
    default:
      orderBy = 'v.created_at DESC';
      break;
  }

  // Pagination bounds: 12 default, 48 max
  const pageSize = Math.min(Math.max(parseInt(params.pageSize || params.limit || 12, 10), 1), 48);
  const page = Math.max(parseInt(params.page || 1, 10), 1);
  const offset = (page - 1) * pageSize;

  const whereClause = `WHERE ${conds.join(' AND ')}`;

  // Public projection whitelist (Zero private data)
  const selectFields = `
    v.id, v.stock_no, v.slug, v.trim, v.year, v.body_type, v.condition, v.origin,
    v.mileage_km, v.fuel_type, v.transmission, v.drivetrain, v.engine_cc, v.power_hp,
    v.battery_kwh, v.range_km, v.charge_type, v.seats, v.doors, v.steering,
    v.color_exterior, v.color_interior, v.duty_status, v.ownership_doc_status,
    v.inspection_sticker_until, v.accident_history, v.owners_count,
    v.price, v.currency, v.original_price, v.price_negotiable,
    v.description, v.highlights, v.features, v.video_url,
    v.location, v.latitude, v.longitude, v.status, v.published, v.featured,
    v.views, v.inquiries, v.created_at,
    m.name AS make_name, m.slug AS make_slug, m.logo_url AS make_logo,
    mo.name AS model_name, mo.slug AS model_slug,
    u.name AS agent_name, u.avatar_url AS agent_avatar, u.phone AS agent_phone,
    (SELECT url FROM files f WHERE f.entity_type = 'vehicle' AND f.entity_id = v.id AND f.category = 'photo'
     ORDER BY f.sort_order ASC, f.id ASC LIMIT 1) AS cover,
    (SELECT COALESCE(thumbnail_url, variants->'thumbnail'->>'url', url)
     FROM files f WHERE f.entity_type = 'vehicle' AND f.entity_id = v.id AND f.category = 'photo'
     ORDER BY f.sort_order ASC, f.id ASC LIMIT 1) AS cover_thumbnail,
    (SELECT variants FROM files f WHERE f.entity_type = 'vehicle' AND f.entity_id = v.id AND f.category = 'photo'
     ORDER BY f.sort_order ASC, f.id ASC LIMIT 1) AS cover_variants
  `;

  const sql = `
    SELECT ${selectFields}
    FROM vehicles v
    LEFT JOIN vehicle_makes m ON m.id = v.make_id
    LEFT JOIN vehicle_models mo ON mo.id = v.model_id
    LEFT JOIN users u ON u.id = v.agent_id
    ${whereClause}
    ORDER BY ${orderBy}
    LIMIT ${pageSize} OFFSET ${offset}
  `;

  const countSql = `
    SELECT COUNT(*)::int AS total
    FROM vehicles v
    LEFT JOIN vehicle_makes m ON m.id = v.make_id
    LEFT JOIN vehicle_models mo ON mo.id = v.model_id
    ${whereClause}
  `;

  return { sql, countSql, vals, page, pageSize, offset };
}

/**
 * Computes dynamic facets (counts per option) for the active search criteria
 */
export async function getVehicleFacets(params = {}, agencyId = 1) {
  const cacheKey = crypto.createHash('md5').update(`facets_${agencyId}_${JSON.stringify(params)}`).digest('hex');
  const cached = getCachedFacet(cacheKey);
  if (cached) return cached;

  const baseConds = ['v.tenant_id = $1', 'v.published = true', "v.status = 'available'"];
  const baseVals = [agencyId];

  // Makes with available vehicle counts
  const makes = await many(`
    SELECT m.id, m.name, m.slug, m.logo_url, COUNT(v.id)::int AS count
    FROM vehicle_makes m
    JOIN vehicles v ON v.make_id = m.id AND v.tenant_id = m.tenant_id
    WHERE v.tenant_id = $1 AND v.published = true AND v.status = 'available'
    GROUP BY m.id
    ORDER BY count DESC, m.name ASC
  `, [agencyId]);

  // Models with counts (if specific make chosen, filter to that make)
  let modelsSql = `
    SELECT mo.id, mo.name, mo.slug, m.slug AS make_slug, COUNT(v.id)::int AS count
    FROM vehicle_models mo
    JOIN vehicle_makes m ON m.id = mo.make_id
    JOIN vehicles v ON v.model_id = mo.id AND v.tenant_id = mo.tenant_id
    WHERE v.tenant_id = $1 AND v.published = true AND v.status = 'available'
  `;
  const modelsVals = [agencyId];
  if (params.make) {
    modelsVals.push(params.make);
    modelsSql += ` AND m.slug = $2`;
  }
  modelsSql += ` GROUP BY mo.id, m.slug ORDER BY count DESC, mo.name ASC`;
  const models = await many(modelsSql, modelsVals);

  // Body types with counts
  const bodyTypes = await many(`
    SELECT LOWER(v.body_type) AS value, COUNT(*)::int AS count
    FROM vehicles v
    WHERE v.tenant_id = $1 AND v.published = true AND v.status = 'available' AND v.body_type IS NOT NULL
    GROUP BY LOWER(v.body_type)
    ORDER BY count DESC
  `, [agencyId]);

  // Fuel types with counts
  const fuelTypes = await many(`
    SELECT LOWER(v.fuel_type) AS value, COUNT(*)::int AS count
    FROM vehicles v
    WHERE v.tenant_id = $1 AND v.published = true AND v.status = 'available' AND v.fuel_type IS NOT NULL
    GROUP BY LOWER(v.fuel_type)
    ORDER BY count DESC
  `, [agencyId]);

  // Transmission types
  const transmissions = await many(`
    SELECT LOWER(v.transmission) AS value, COUNT(*)::int AS count
    FROM vehicles v
    WHERE v.tenant_id = $1 AND v.published = true AND v.status = 'available' AND v.transmission IS NOT NULL
    GROUP BY LOWER(v.transmission)
    ORDER BY count DESC
  `, [agencyId]);

  // Numeric bounds
  const bounds = await one(`
    SELECT 
      COALESCE(MIN(price), 0)::numeric(14,2) AS min_price,
      COALESCE(MAX(price), 0)::numeric(14,2) AS max_price,
      COALESCE(MIN(year), 2000)::int AS min_year,
      COALESCE(MAX(year), EXTRACT(YEAR FROM CURRENT_DATE))::int AS max_year,
      COALESCE(MAX(mileage_km), 0)::int AS max_mileage,
      COUNT(*)::int AS total_available
    FROM vehicles
    WHERE tenant_id = $1 AND published = true AND status = 'available'
  `, [agencyId]);

  const facets = {
    makes,
    models,
    bodyTypes,
    fuelTypes,
    transmissions,
    bounds: {
      minPrice: Number(bounds?.min_price || 0),
      maxPrice: Number(bounds?.max_price || 0),
      minYear: bounds?.min_year || 2000,
      maxYear: bounds?.max_year || new Date().getFullYear(),
      maxMileage: bounds?.max_mileage || 0,
      totalAvailable: bounds?.total_available || 0
    }
  };

  setCachedFacet(cacheKey, facets);
  return facets;
}

/**
 * Autocomplete suggestions endpoint: returns grouped suggestions
 */
export async function getAutocompleteSuggestions(queryText = '', agencyId = 1) {
  const q = String(queryText).trim();
  if (!q || q.length < 2) {
    return { makes: [], models: [], vehicles: [] };
  }

  // 1. Makes
  const makes = await many(`
    SELECT m.name, m.slug, m.logo_url, COUNT(v.id)::int AS count
    FROM vehicle_makes m
    LEFT JOIN vehicles v ON v.make_id = m.id AND v.tenant_id = m.tenant_id AND v.published = true AND v.status = 'available'
    WHERE m.tenant_id = $1 AND (m.name ILIKE $2 || '%' OR similarity(m.name, $2) > 0.3)
    GROUP BY m.id
    ORDER BY count DESC, similarity(m.name, $2) DESC
    LIMIT 4
  `, [agencyId, q]);

  // 2. Models
  const models = await many(`
    SELECT mo.name, mo.slug, m.name AS make_name, m.slug AS make_slug, COUNT(v.id)::int AS count
    FROM vehicle_models mo
    JOIN vehicle_makes m ON m.id = mo.make_id
    LEFT JOIN vehicles v ON v.model_id = mo.id AND v.tenant_id = mo.tenant_id AND v.published = true AND v.status = 'available'
    WHERE mo.tenant_id = $1 AND (
      mo.name ILIKE $2 || '%' OR
      (m.name || ' ' || mo.name) ILIKE '%' || $2 || '%' OR
      similarity(mo.name, $2) > 0.3
    )
    GROUP BY mo.id, m.id
    ORDER BY count DESC, similarity(mo.name, $2) DESC
    LIMIT 6
  `, [agencyId, q]);

  // 3. Vehicles
  const vehicles = await many(`
    SELECT v.id, v.stock_no, v.slug, v.year, v.trim, v.price, v.currency,
           m.name AS make_name, mo.name AS model_name,
           (SELECT COALESCE(thumbnail_url, variants->'thumbnail'->>'url', url)
            FROM files f WHERE f.entity_type = 'vehicle' AND f.entity_id = v.id AND f.category = 'photo'
            ORDER BY f.sort_order ASC LIMIT 1) AS thumbnail
    FROM vehicles v
    LEFT JOIN vehicle_makes m ON m.id = v.make_id
    LEFT JOIN vehicle_models mo ON mo.id = v.model_id
    WHERE v.tenant_id = $1 AND v.published = true AND v.status = 'available' AND (
      v.stock_no ILIKE '%' || $2 || '%' OR
      v.search_tsv @@ plainto_tsquery('simple', $2) OR
      (m.name || ' ' || mo.name || ' ' || COALESCE(v.trim, '')) ILIKE '%' || $2 || '%'
    )
    ORDER BY v.featured DESC, v.views DESC
    LIMIT 5
  `, [agencyId, q]);

  return { makes, models, vehicles };
}
