import { query, pool } from '../../db.js';
import { logger } from '../../util/logger.js';
import config from '../../config.js';

/**
 * Idempotent Vehicle Catalog Seed Script
 * Populates makes, models, master features catalog, and initial financing partners.
 */
export async function seedVehicleCatalog(agencyId = config.agencyId || 1) {
  logger.info(`[Seed] Seeding vehicle catalog for agency ${agencyId}...`);

  const MAKES = [
    {
      name: 'Toyota',
      slug: 'toyota',
      sort_order: 1,
      models: [
        { name: 'Vitz', slug: 'vitz', body: 'hatchback' },
        { name: 'Corolla', slug: 'corolla', body: 'sedan' },
        { name: 'Corolla Cross', slug: 'corolla-cross', body: 'suv' },
        { name: 'RAV4', slug: 'rav4', body: 'suv' },
        { name: 'Land Cruiser', slug: 'land-cruiser', body: 'suv' },
        { name: 'Prado', slug: 'prado', body: 'suv' },
        { name: 'Hilux', slug: 'hilux', body: 'pickup' },
        { name: 'Yaris', slug: 'yaris', body: 'hatchback' },
        { name: 'Belta', slug: 'belta', body: 'sedan' },
        { name: 'Rush', slug: 'rush', body: 'suv' },
        { name: 'Fortuner', slug: 'fortuner', body: 'suv' },
        { name: 'HiAce', slug: 'hiace', body: 'van' }
      ]
    },
    {
      name: 'Hyundai',
      slug: 'hyundai',
      sort_order: 2,
      models: [
        { name: 'Tucson', slug: 'tucson', body: 'suv' },
        { name: 'Creta', slug: 'creta', body: 'suv' },
        { name: 'Elantra', slug: 'elantra', body: 'sedan' },
        { name: 'Santa Fe', slug: 'santa-fe', body: 'suv' },
        { name: 'Grand i10', slug: 'grand-i10', body: 'hatchback' },
        { name: 'Kona', slug: 'kona', body: 'suv' },
        { name: 'Ioniq 5', slug: 'ioniq-5', body: 'suv' }
      ]
    },
    {
      name: 'Suzuki',
      slug: 'suzuki',
      sort_order: 3,
      models: [
        { name: 'Dzire', slug: 'dzire', body: 'sedan' },
        { name: 'Swift', slug: 'swift', body: 'hatchback' },
        { name: 'Jimny', slug: 'jimny', body: 'suv' },
        { name: 'Vitara', slug: 'vitara', body: 'suv' },
        { name: 'Ciaz', slug: 'ciaz', body: 'sedan' },
        { name: 'Ertiga', slug: 'ertiga', body: 'van' },
        { name: 'S-Presso', slug: 's-presso', body: 'hatchback' }
      ]
    },
    {
      name: 'BYD',
      slug: 'byd',
      sort_order: 4,
      models: [
        { name: 'Atto 3', slug: 'atto-3', body: 'suv' },
        { name: 'Song Plus', slug: 'song-plus', body: 'suv' },
        { name: 'Tang', slug: 'tang', body: 'suv' },
        { name: 'Han', slug: 'han', body: 'sedan' },
        { name: 'Dolphin', slug: 'dolphin', body: 'hatchback' },
        { name: 'Seagull', slug: 'seagull', body: 'hatchback' },
        { name: 'Yuan Plus', slug: 'yuan-plus', body: 'suv' }
      ]
    },
    {
      name: 'Mercedes-Benz',
      slug: 'mercedes-benz',
      sort_order: 5,
      models: [
        { name: 'C-Class', slug: 'c-class', body: 'sedan' },
        { name: 'E-Class', slug: 'e-class', body: 'sedan' },
        { name: 'S-Class', slug: 's-class', body: 'sedan' },
        { name: 'GLC', slug: 'glc', body: 'suv' },
        { name: 'GLE', slug: 'gle', body: 'suv' },
        { name: 'G-Class', slug: 'g-class', body: 'suv' }
      ]
    },
    {
      name: 'BMW',
      slug: 'bmw',
      sort_order: 6,
      models: [
        { name: '3 Series', slug: '3-series', body: 'sedan' },
        { name: '5 Series', slug: '5-series', body: 'sedan' },
        { name: 'X3', slug: 'x3', body: 'suv' },
        { name: 'X5', slug: 'x5', body: 'suv' },
        { name: 'X6', slug: 'x6', body: 'suv' }
      ]
    },
    {
      name: 'Nissan',
      slug: 'nissan',
      sort_order: 7,
      models: [
        { name: 'Patrol', slug: 'patrol', body: 'suv' },
        { name: 'X-Trail', slug: 'x-trail', body: 'suv' },
        { name: 'Navara', slug: 'navara', body: 'pickup' },
        { name: 'Sunny', slug: 'sunny', body: 'sedan' },
        { name: 'Kicks', slug: 'kicks', body: 'suv' }
      ]
    },
    {
      name: 'Ford',
      slug: 'ford',
      sort_order: 8,
      models: [
        { name: 'Ranger', slug: 'ranger', body: 'pickup' },
        { name: 'Everest', slug: 'everest', body: 'suv' },
        { name: 'Explorer', slug: 'explorer', body: 'suv' },
        { name: 'F-150', slug: 'f-150', body: 'pickup' }
      ]
    },
    {
      name: 'Volkswagen',
      slug: 'volkswagen',
      sort_order: 9,
      models: [
        { name: 'ID.4', slug: 'id4', body: 'suv' },
        { name: 'ID.6', slug: 'id6', body: 'suv' },
        { name: 'Tiguan', slug: 'tiguan', body: 'suv' },
        { name: 'Touareg', slug: 'touareg', body: 'suv' },
        { name: 'Golf', slug: 'golf', body: 'hatchback' }
      ]
    },
    {
      name: 'Kia',
      slug: 'kia',
      sort_order: 10,
      models: [
        { name: 'Sportage', slug: 'sportage', body: 'suv' },
        { name: 'Seltos', slug: 'seltos', body: 'suv' },
        { name: 'Sorento', slug: 'sorento', body: 'suv' },
        { name: 'EV6', slug: 'ev6', body: 'suv' },
        { name: 'Picanto', slug: 'picanto', body: 'hatchback' }
      ]
    },
    {
      name: 'Land Rover',
      slug: 'land-rover',
      sort_order: 11,
      models: [
        { name: 'Defender', slug: 'defender', body: 'suv' },
        { name: 'Range Rover', slug: 'range-rover', body: 'suv' },
        { name: 'Range Rover Sport', slug: 'range-rover-sport', body: 'suv' },
        { name: 'Range Rover Velar', slug: 'range-rover-velar', body: 'suv' },
        { name: 'Discovery', slug: 'discovery', body: 'suv' }
      ]
    },
    {
      name: 'Mitsubishi',
      slug: 'mitsubishi',
      sort_order: 12,
      models: [
        { name: 'Pajero', slug: 'pajero', body: 'suv' },
        { name: 'L200', slug: 'l200', body: 'pickup' },
        { name: 'Outlander', slug: 'outlander', body: 'suv' },
        { name: 'ASX', slug: 'asx', body: 'suv' }
      ]
    }
  ];

  for (const makeData of MAKES) {
    const makeRes = await query(`
      INSERT INTO vehicle_makes (tenant_id, name, slug, sort_order, active)
      VALUES ($1, $2, $3, $4, true)
      ON CONFLICT (tenant_id, slug) DO UPDATE
        SET name = EXCLUDED.name, sort_order = EXCLUDED.sort_order
      RETURNING id
    `, [agencyId, makeData.name, makeData.slug, makeData.sort_order]);

    const makeId = makeRes.rows[0].id;

    for (let i = 0; i < makeData.models.length; i++) {
      const model = makeData.models[i];
      await query(`
        INSERT INTO vehicle_models (tenant_id, make_id, name, slug, default_body_type, sort_order, active)
        VALUES ($1, $2, $3, $4, $5, $6, true)
        ON CONFLICT (tenant_id, make_id, slug) DO UPDATE
          SET name = EXCLUDED.name, default_body_type = EXCLUDED.default_body_type
      `, [agencyId, makeId, model.name, model.slug, model.body, i + 1]);
    }
  }

  // Master Features Catalog
  const FEATURES = [
    // Safety
    { key: 'airbags', label: 'Airbags (Front & Side)', category: 'safety', icon: 'shield', sort: 1 },
    { key: 'abs', label: 'Anti-lock Braking System (ABS)', category: 'safety', icon: 'checkSquare', sort: 2 },
    { key: 'brake_assist', label: 'Brake Assist & EBD', category: 'safety', icon: 'checkSquare', sort: 3 },
    { key: 'stability_control', label: 'Electronic Stability Control (ESP/ESC)', category: 'safety', icon: 'activity', sort: 4 },
    { key: 'parking_sensors', label: 'Rear / Front Parking Sensors', category: 'safety', icon: 'radio', sort: 5 },
    { key: 'backup_camera', label: 'Rearview Backup Camera', category: 'safety', icon: 'camera', sort: 6 },
    { key: 'camera_360', label: '360° Surround Camera', category: 'safety', icon: 'camera', sort: 7 },
    { key: 'blind_spot', label: 'Blind Spot Detection', category: 'safety', icon: 'eye', sort: 8 },
    { key: 'lane_assist', label: 'Lane Departure Warning / Assist', category: 'safety', icon: 'navigation', sort: 9 },

    // Comfort & Interior
    { key: 'air_conditioning', label: 'Air Conditioning', category: 'comfort', icon: 'wind', sort: 1 },
    { key: 'climate_control', label: 'Automatic Climate Control', category: 'comfort', icon: 'thermometer', sort: 2 },
    { key: 'leather_seats', label: 'Leather Seats', category: 'comfort', icon: 'userCheck', sort: 3 },
    { key: 'heated_seats', label: 'Heated Front Seats', category: 'comfort', icon: 'flame', sort: 4 },
    { key: 'power_steering', label: 'Power Steering & Tilt Wheel', category: 'comfort', icon: 'compass', sort: 5 },
    { key: 'keyless_entry', label: 'Keyless Entry', category: 'comfort', icon: 'key', sort: 6 },
    { key: 'push_start', label: 'Push Button Start / Stop', category: 'comfort', icon: 'playCircle', sort: 7 },
    { key: 'sunroof', label: 'Electric Sunroof', category: 'comfort', icon: 'sun', sort: 8 },
    { key: 'panoramic_roof', label: 'Panoramic Glass Roof', category: 'comfort', icon: 'maximize', sort: 9 },
    { key: 'third_row', label: 'Third-Row Seating (7-Seater)', category: 'comfort', icon: 'users', sort: 10 },

    // Technology
    { key: 'touchscreen', label: 'Central Touchscreen Display', category: 'tech', icon: 'monitor', sort: 1 },
    { key: 'bluetooth', label: 'Bluetooth Audio & Calls', category: 'tech', icon: 'bluetooth', sort: 2 },
    { key: 'apple_carplay', label: 'Apple CarPlay Support', category: 'tech', icon: 'smartphone', sort: 3 },
    { key: 'android_auto', label: 'Android Auto Support', category: 'tech', icon: 'smartphone', sort: 4 },
    { key: 'navigation', label: 'Built-in GPS Navigation', category: 'tech', icon: 'mapPin', sort: 5 },
    { key: 'wireless_charging', label: 'Wireless Phone Charger', category: 'tech', icon: 'batteryCharging', sort: 6 },
    { key: 'usb_ports', label: 'Fast-Charging USB / Type-C Ports', category: 'tech', icon: 'zap', sort: 7 },
    { key: 'digital_cluster', label: 'Digital Instrument Cluster', category: 'tech', icon: 'cpu', sort: 8 },

    // Exterior
    { key: 'alloy_wheels', label: 'Alloy Wheels', category: 'exterior', icon: 'circle', sort: 1 },
    { key: 'led_headlights', label: 'LED Headlights & Daytime Lights', category: 'exterior', icon: 'sun', sort: 2 },
    { key: 'fog_lights', label: 'Front & Rear Fog Lights', category: 'exterior', icon: 'cloudRain', sort: 3 },
    { key: 'roof_rails', label: 'Roof Rails / Rack', category: 'exterior', icon: 'layers', sort: 4 },
    { key: 'power_mirrors', label: 'Power Folding Heated Mirrors', category: 'exterior', icon: 'sliders', sort: 5 },
    { key: 'tinted_windows', label: 'Privacy / Tinted Glass', category: 'exterior', icon: 'moon', sort: 6 },
    { key: 'power_tailgate', label: 'Electric Power Tailgate', category: 'exterior', icon: 'arrowUpCircle', sort: 7 },

    // Performance
    { key: 'turbocharged', label: 'Turbocharged Engine', category: 'performance', icon: 'zap', sort: 1 },
    { key: 'all_wheel_drive', label: 'All-Wheel Drive (AWD / 4WD)', category: 'performance', icon: 'shuffle', sort: 2 },
    { key: 'cruise_control', label: 'Cruise Control', category: 'performance', icon: 'clock', sort: 3 },
    { key: 'drive_modes', label: 'Selectable Drive Modes (Eco/Sport)', category: 'performance', icon: 'settings', sort: 4 }
  ];

  for (const feat of FEATURES) {
    await query(`
      INSERT INTO vehicle_feature_catalog (tenant_id, key, label, category, icon, sort_order, active)
      VALUES ($1, $2, $3, $4, $5, $6, true)
      ON CONFLICT (tenant_id, key) DO UPDATE
        SET label = EXCLUDED.label, category = EXCLUDED.category, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
    `, [agencyId, feat.key, feat.label, feat.category, feat.icon, feat.sort]);
  }

  // Finance Partners
  const FINANCE_PARTNERS = [
    { name: 'Awash Bank', type: 'bank', min_down: 20.00, max_term: 60, rate: 18.00, sort: 1, notes: 'Vehicle auto loan with salary tie-up or business deposit.' },
    { name: 'Commercial Bank of Ethiopia (CBE)', type: 'bank', min_down: 20.00, max_term: 60, rate: 17.50, sort: 2, notes: 'Competitive rate for civil servants and private enterprise clients.' },
    { name: 'Dashen Bank', type: 'bank', min_down: 25.00, max_term: 60, rate: 18.50, sort: 3, notes: 'Fast pre-approval within 48 hours for verified customers.' },
    { name: 'Bank of Abyssinia', type: 'bank', min_down: 20.00, max_term: 60, rate: 18.00, sort: 4, notes: 'Special financing options available for commercial and electric vehicles.' }
  ];

  for (const partner of FINANCE_PARTNERS) {
    await query(`
      INSERT INTO vehicle_finance_partners (tenant_id, name, type, min_down_payment_pct, max_term_months, interest_rate_pct, notes, sort_order, active)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
      ON CONFLICT DO NOTHING
    `, [agencyId, partner.name, partner.type, partner.min_down, partner.max_term, partner.rate, partner.notes, partner.sort]);
  }

  logger.info(`[Seed] ✅ Vehicle catalog seeded successfully (Makes: ${MAKES.length}, Features: ${FEATURES.length}, Partners: ${FINANCE_PARTNERS.length}).`);
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('seeds/seed-vehicle-catalog.js')) {
  seedVehicleCatalog()
    .then(async () => {
      console.log('✓ Vehicle catalog seed finished.');
      try { await pool.end(); } catch (_) {}
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Seed error:', err);
      try { await pool.end(); } catch (_) {}
      process.exit(1);
    });
}
