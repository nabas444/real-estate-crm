import assert from 'assert';
import config from '../../config.js';
import { one, many, query, pool } from '../../db.js';

const BASE_URL = `http://localhost:${config.port || 4001}/api/public`;

async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });

  const json = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data: json };
}

async function runPhase3Tests() {
  console.log('========================================================');
  console.log('Running Cars Module Phase 3 (Public API & Search) Tests');
  console.log('========================================================\n');

  // 1. Feature Flag Gating Test (Default = false)
  console.log('1. Testing feature flag gating when disabled...');
  await query("UPDATE settings SET value = 'false'::jsonb WHERE key = 'modules.cars_enabled' AND tenant_id = 1");

  const disabledRes = await api('/vehicles');
  assert.strictEqual(disabledRes.status, 404, 'Disabled cars module must return 404 for /vehicles');
  assert.strictEqual(disabledRes.data?.code, 'MODULE_DISABLED', 'Must return MODULE_DISABLED code');

  const disabledConfig = await api('/cars-config');
  assert.strictEqual(disabledConfig.status, 404, 'Disabled cars module must return 404 for /cars-config');
  console.log('✓ Feature flag properly blocks public access when disabled.\n');

  // 2. Enable Feature Flag for Testing
  console.log('2. Enabling feature flag for test suite execution...');
  await query("UPDATE settings SET value = 'true'::jsonb WHERE key = 'modules.cars_enabled' AND tenant_id = 1");

  const configRes = await api('/cars-config');
  assert.strictEqual(configRes.status, 200, 'GET /cars-config must succeed when enabled');
  assert(configRes.data.heroTitle && configRes.data.budgetRanges && configRes.data.trustBadges, 'Config must include hero, budgets, badges');
  assert(configRes.data.contactChannels && configRes.data.showroom, 'Config must include contact and showroom info');
  console.log('✓ /cars-config endpoint operational and verified.\n');

  // 3. Create sample published vehicles for testing
  console.log('3. Seeding test vehicles for public search...');
  await query("DELETE FROM vehicles WHERE stock_no LIKE 'TEST-P%'");
  const toyota = await one("SELECT id FROM vehicle_makes WHERE slug = 'toyota' AND tenant_id = 1 LIMIT 1");
  const rav4 = await one("SELECT id FROM vehicle_models WHERE slug = 'rav4' AND tenant_id = 1 LIMIT 1");
  const byd = await one("SELECT id FROM vehicle_makes WHERE slug = 'byd' AND tenant_id = 1 LIMIT 1");
  const atto3 = await one("SELECT id FROM vehicle_models WHERE slug = 'atto-3' AND tenant_id = 1 LIMIT 1");
  const hyundai = await one("SELECT id FROM vehicle_makes WHERE slug = 'hyundai' AND tenant_id = 1 LIMIT 1");
  const elantra = await one("SELECT id FROM vehicle_models WHERE slug = 'elantra' AND tenant_id = 1 LIMIT 1");

  const v1 = await one(`
    INSERT INTO vehicles (
      tenant_id, stock_no, slug, make_id, model_id, year, trim, body_type, condition,
      mileage_km, fuel_type, transmission, drivetrain, price, currency, original_price,
      purchase_price, min_price, plate_number, published, status, featured, features,
      description, location, created_at, updated_at
    )
    VALUES (
      1, 'TEST-P01', '2023-toyota-rav4-hybrid-limited-test', $1, $2, 2023, 'Hybrid Limited', 'suv', 'certified',
      12000, 'hybrid', 'automatic', 'awd', 5200000, 'ETB', 5500000,
      4400000, 5000000, 'A12345ET', true, 'available', true, ARRAY['airbags', 'abs', 'leather_seats', 'sunroof'],
      'Top spec Toyota RAV4 Hybrid with sunroof and leather.', 'Bole Addis Ababa', now(), now()
    )
    RETURNING id, slug, stock_no
  `, [toyota.id, rav4.id]);

  const v2 = await one(`
    INSERT INTO vehicles (
      tenant_id, stock_no, slug, make_id, model_id, year, trim, body_type, condition,
      mileage_km, fuel_type, transmission, drivetrain, battery_kwh, range_km, price, currency,
      purchase_price, min_price, plate_number, published, status, featured, features,
      description, location, created_at, updated_at
    )
    VALUES (
      1, 'TEST-P02', '2024-byd-atto-3-flagship-ev-test', $1, $2, 2024, 'Flagship EV', 'suv', 'new',
      0, 'electric', 'automatic', 'fwd', 60.5, 480, 4800000, 'ETB',
      4000000, 4600000, 'B98765ET', true, 'available', false, ARRAY['airbags', 'abs', 'touchscreen', 'camera_360'],
      'Brand new 2024 BYD Atto 3 electric vehicle with 480km range.', 'CMC Addis Ababa', now(), now()
    )
    RETURNING id, slug, stock_no
  `, [byd.id, atto3.id]);

  const v3 = await one(`
    INSERT INTO vehicles (
      tenant_id, stock_no, slug, make_id, model_id, year, trim, body_type, condition,
      mileage_km, fuel_type, transmission, drivetrain, price, currency,
      purchase_price, min_price, plate_number, published, status, featured, features,
      description, location, created_at, updated_at
    )
    VALUES (
      1, 'TEST-P03', '2021-hyundai-elantra-smart-test', $1, $2, 2021, 'Smartstream 1.6', 'sedan', 'used',
      42000, 'petrol', 'automatic', 'fwd', 3200000, 'ETB',
      2700000, 3000000, 'C55667ET', true, 'available', false, ARRAY['airbags', 'bluetooth'],
      'Reliable Hyundai Elantra sedan, clean history.', 'Kazanchis Addis Ababa', now(), now()
    )
    RETURNING id, slug, stock_no
  `, [hyundai.id, elantra.id]);

  console.log(`✓ Seeded 3 test listings: #${v1.id} (Toyota RAV4), #${v2.id} (BYD Atto 3 EV), #${v3.id} (Hyundai Elantra).\n`);

  // 4. Search Queries & Filters
  console.log('4. Testing Public Search Filters...');
  // All published
  const allRes = await api('/vehicles');
  assert.strictEqual(allRes.status, 200, 'GET /vehicles must return 200');
  assert(allRes.data.total >= 3, 'Total items must include seeded test listings');
  assert(allRes.data.items.length <= 48, 'Pagination must be bounded');

  // Filter by make (slug)
  const makeFilterRes = await api('/vehicles?make=toyota');
  assert.strictEqual(makeFilterRes.status, 200);
  assert(makeFilterRes.data.items.every(item => item.make_slug === 'toyota'), 'All items must belong to Toyota');

  // Filter by body_type
  const bodyFilterRes = await api('/vehicles?body_type=suv');
  assert.strictEqual(bodyFilterRes.status, 200);
  assert(bodyFilterRes.data.items.every(item => item.body_type === 'suv'), 'All items must be SUVs');

  // Filter by electric fuel
  const evFilterRes = await api('/vehicles?fuel=electric');
  assert.strictEqual(evFilterRes.status, 200);
  assert(evFilterRes.data.items.some(item => item.id === v2.id), 'BYD EV must match electric filter');

  // Filter by price range
  const priceFilterRes = await api('/vehicles?price_min=4000000&price_max=5000000');
  assert.strictEqual(priceFilterRes.status, 200);
  assert(priceFilterRes.data.items.some(item => item.id === v2.id), 'BYD Atto 3 (4.8M) must match 4M-5M range');

  // Filter by features (AND-logic)
  const featFilterRes = await api('/vehicles?features=leather_seats,sunroof');
  assert.strictEqual(featFilterRes.status, 200);
  assert(featFilterRes.data.items.some(item => item.id === v1.id), 'Toyota with leather and sunroof must match');
  assert(!featFilterRes.data.items.some(item => item.id === v3.id), 'Hyundai without sunroof must not match');

  // Free text keyword search
  const qFilterRes = await api('/vehicles?q=electric+range');
  assert.strictEqual(qFilterRes.status, 200);
  assert(qFilterRes.data.items.some(item => item.id === v2.id), 'Keyword search for electric range must match Atto 3');

  // Sorting: price_asc vs price_desc
  const sortAscRes = await api('/vehicles?sort=price_asc');
  assert.strictEqual(sortAscRes.status, 200);
  const prices = sortAscRes.data.items.map(i => Number(i.price));
  for (let i = 1; i < prices.length; i++) {
    assert(prices[i] >= prices[i - 1], 'Items must be sorted in ascending price order');
  }

  // Pagination bounds
  const pageRes = await api('/vehicles?page=1&pageSize=2');
  assert.strictEqual(pageRes.status, 200);
  assert.strictEqual(pageRes.data.pageSize, 2, 'pageSize must be 2');
  assert.strictEqual(pageRes.data.items.length, 2, 'Must return 2 items on page 1');
  assert(pageRes.data.totalPages >= 2, 'Must have at least 2 pages');
  assert(pageRes.data.hasMore === true, 'hasMore must be true');
  console.log('✓ All search filters, sorting, and pagination passed.\n');

  // 5. Facets & Autocomplete
  console.log('5. Testing Facets and Autocomplete endpoints...');
  const facetsRes = await api('/vehicles/facets?body_type=suv');
  assert.strictEqual(facetsRes.status, 200, 'GET /vehicles/facets must succeed');
  assert(facetsRes.data.makes && facetsRes.data.bounds, 'Facets must contain makes and bounds');
  assert(facetsRes.data.bounds.minPrice > 0, 'Bounds minPrice must be positive');
  assert(facetsRes.data.bounds.maxPrice >= 5200000, 'Bounds maxPrice must be at least 5.2M');

  const suggestRes = await api('/vehicles/suggest?q=toy');
  assert.strictEqual(suggestRes.status, 200, 'GET /vehicles/suggest must succeed');
  assert(suggestRes.data.makes && suggestRes.data.makes.some(m => m.name.toLowerCase().includes('toyota')), 'Suggest must find Toyota');
  console.log('✓ Facets calculation and autocomplete suggestions verified.\n');

  // 6. Vehicle Detail & View Counter
  console.log('6. Testing Vehicle Detail view and view counter...');
  const initialViews = (await one('SELECT views FROM vehicles WHERE id = $1', [v1.id])).views;

  const detailRes = await api(`/vehicles/${v1.slug}`);
  assert.strictEqual(detailRes.status, 200, 'GET /vehicles/:slug must succeed');
  assert.strictEqual(detailRes.data.id, v1.id, 'Vehicle ID must match');
  assert(Array.isArray(detailRes.data.similarVehicles), 'Detail must include similarVehicles');

  // Verify view count increment
  await new Promise(r => setTimeout(r, 100)); // brief pause for async query
  const updatedViews = (await one('SELECT views FROM vehicles WHERE id = $1', [v1.id])).views;
  assert.strictEqual(updatedViews, initialViews + 1, 'Vehicle views counter must be incremented');
  console.log('✓ Vehicle detail retrieved and view counter incremented.\n');

  // 7. Security Whitelist Test (Zero Private Field Leaks)
  console.log('7. Verifying public JSON whitelist security...');
  const FORBIDDEN_KEYS = [
    'purchase_price',
    'min_price',
    'plate_number',
    'consignor_id',
    'consignor_name',
    'consignor_phone',
    'consignor_email',
    'consignment_commission',
    'expenses',
    'total_expenses',
    'gross_margin'
  ];

  function checkForbiddenKeys(obj, path = '') {
    if (!obj || typeof obj !== 'object') return;
    for (const key of Object.keys(obj)) {
      assert(
        !FORBIDDEN_KEYS.includes(key),
        `SECURITY VIOLATION: Forbidden private field "${key}" detected at ${path}`
      );
      if (typeof obj[key] === 'object' && obj[key] !== null) {
        checkForbiddenKeys(obj[key], `${path}.${key}`);
      }
    }
  }

  // Check search results
  checkForbiddenKeys(allRes.data, 'search_response');
  // Check detail response
  checkForbiddenKeys(detailRes.data, 'detail_response');
  console.log('✓ Public field whitelist test passed with zero private field leaks.\n');

  // 8. Lead Capture & Actions (Inquiry, Test Drive, Offer, Trade-In)
  console.log('8. Testing Public Action Endpoints...');

  // Inquiry
  const inqRes = await api(`/vehicles/${v1.id}/inquiry`, {
    method: 'POST',
    body: {
      name: 'Yared Tesfaye',
      phone: '+251922334455',
      email: 'yared@example.com',
      message: 'Is this RAV4 available for viewing this Saturday?',
      wants_financing: true
    }
  });
  assert.strictEqual(inqRes.status, 201, 'POST /vehicles/:id/inquiry must succeed');
  assert(inqRes.data.leadId, 'Lead ID must be returned');

  // Test Drive Booking
  const tdRes = await api(`/vehicles/${v1.id}/test-drive`, {
    method: 'POST',
    body: {
      name: 'Sara Mengistu',
      phone: '+251933445566',
      preferredDate: '2026-11-25',
      preferredTime: '14:30',
      message: 'Interested in testing EV handling'
    }
  });
  assert.strictEqual(tdRes.status, 201, 'POST /vehicles/:id/test-drive must succeed');
  assert(tdRes.data.appointmentId, 'Appointment ID must be returned');

  // Make an Offer
  const offerRes = await api(`/vehicles/${v1.id}/offer`, {
    method: 'POST',
    body: {
      name: 'Daniel Kebede',
      phone: '+251944556677',
      offeredPrice: 5000000,
      message: 'Ready for cash deposit if offer accepted'
    }
  });
  assert.strictEqual(offerRes.status, 201, 'POST /vehicles/:id/offer must succeed');

  // Trade-In Request
  const tiRes = await api('/vehicles/trade-in', {
    method: 'POST',
    body: {
      name: 'Marta Haile',
      phone: '+251955667788',
      make: 'Suzuki',
      model: 'Swift',
      year: 2020,
      mileage_km: 45000,
      condition: 'good',
      expected_price: 2600000,
      interested_vehicle_id: v1.id
    }
  });
  assert.strictEqual(tiRes.status, 201, 'POST /vehicles/trade-in must succeed');

  // Honeypot bot protection check
  const botRes = await api(`/vehicles/${v1.id}/inquiry`, {
    method: 'POST',
    body: {
      name: 'Spam Bot',
      phone: '+1234567890',
      _hp: 'spambot_filled_this'
    }
  });
  assert.strictEqual(botRes.status, 200, 'Honeypot should absorb bot gracefully');
  const botLead = await one("SELECT id FROM leads WHERE name = 'Spam Bot'");
  assert(!botLead, 'Honeypot submission must NOT create a lead in DB');
  console.log('✓ Public actions (inquiry, test-drive, offer, trade-in, honeypot) fully verified.\n');

  // 9. Cleanup test probes and reset feature flag
  console.log('9. Cleaning up test probes and resetting feature flag...');
  await query('DELETE FROM leads WHERE id IN ($1, $2, $3)', [inqRes.data.leadId, tdRes.data.leadId || 0, offerRes.data.leadId]);
  await query('DELETE FROM appointments WHERE id = $1', [tdRes.data.appointmentId]);
  await query('DELETE FROM vehicle_trade_in_requests WHERE id = $1', [tiRes.data.id]);
  await query('DELETE FROM vehicles WHERE id IN ($1, $2, $3)', [v1.id, v2.id, v3.id]);

  // Keep feature flag default off per Golden Rule §0.7
  await query("UPDATE settings SET value = 'false'::jsonb WHERE key = 'modules.cars_enabled' AND tenant_id = 1");
  console.log('✓ Cleanup complete and feature flag reset to default off.\n');

  console.log('========================================================');
  console.log('✅ ALL PHASE 3 PUBLIC API & SEARCH TESTS PASSED!');
  console.log('========================================================\n');
}

runPhase3Tests()
  .then(async () => {
    try { await pool.end(); } catch (_) {}
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('❌ Phase 3 test failure:', err);
    try { await pool.end(); } catch (_) {}
    process.exit(1);
  });
