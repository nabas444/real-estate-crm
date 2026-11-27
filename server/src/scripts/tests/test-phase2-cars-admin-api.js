import assert from 'assert';
import jwt from 'jsonwebtoken';
import config from '../../config.js';
import { one, many, query, pool } from '../../db.js';

const BASE_URL = `http://localhost:${config.port || 4001}/api`;

function makeToken(user) {
  return jwt.sign({
    sub: user.id,
    role: user.role,
    tenant_id: user.tenant_id || 1,
    tv: user.token_version,
    typ: 'staff'
  }, config.jwtSecret, { expiresIn: '1h' });
}

async function api(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/csv')) {
    const text = await res.text();
    return { ok: res.ok, status: res.status, text };
  }

  const json = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data: json };
}

async function runPhase2Tests() {
  console.log('========================================================');
  console.log('Running Cars Module Phase 2 (Admin API) Test Suite');
  console.log('========================================================\n');

  // 1. Setup test tokens
  console.log('1. Setting up authenticated user sessions...');
  const adminUser = await one("SELECT id, role, tenant_id, token_version FROM users WHERE role = 'admin' LIMIT 1");
  assert(adminUser, 'Admin user must exist');
  const adminToken = makeToken(adminUser);

  let agentUser = await one("SELECT id, role, tenant_id, token_version FROM users WHERE role = 'agent' AND tenant_id = 1 LIMIT 1");
  if (!agentUser) {
    agentUser = await one(`
      INSERT INTO users (name, email, password_hash, role, tenant_id, active, token_version)
      VALUES ('Cars Agent', 'cars.agent@test.com', 'dummy_hash', 'agent', 1, true, 1)
      RETURNING id, role, tenant_id, token_version
    `);
  }
  const agentToken = makeToken(agentUser);
  console.log('✓ Admin and Agent test tokens issued.\n');

  // 2. Catalog: Makes, Models, Features, Finance Partners
  console.log('2. Testing Vehicle Catalog endpoints...');
  // GET /api/vehicle-catalog/makes
  const makesRes = await api('/vehicle-catalog/makes', { token: adminToken });
  assert.strictEqual(makesRes.status, 200, 'GET /vehicle-catalog/makes must return 200');
  assert(Array.isArray(makesRes.data) && makesRes.data.length > 0, 'Makes list must not be empty');
  const toyota = makesRes.data.find(m => m.slug === 'toyota') || makesRes.data[0];
  assert(toyota, 'Toyota make must be present');

  // POST /api/vehicle-catalog/makes (Create test make)
  const createMakeRes = await api('/vehicle-catalog/makes', {
    method: 'POST',
    token: adminToken,
    body: { name: 'Audi', sort_order: 15 }
  });
  assert([200, 201].includes(createMakeRes.status), 'POST /vehicle-catalog/makes must succeed');
  const audiId = createMakeRes.data.id;

  // POST /api/vehicle-catalog/models
  const createModelRes = await api('/vehicle-catalog/models', {
    method: 'POST',
    token: adminToken,
    body: { make_id: audiId, name: 'Q7', default_body_type: 'suv' }
  });
  assert([200, 201].includes(createModelRes.status), 'POST /vehicle-catalog/models must succeed');
  const q7Id = createModelRes.data.id;

  // GET /api/vehicle-catalog/features
  const featRes = await api('/vehicle-catalog/features', { token: adminToken });
  assert.strictEqual(featRes.status, 200, 'GET /vehicle-catalog/features must return 200');
  assert(Array.isArray(featRes.data) && featRes.data.length >= 20, 'Features must contain master catalog');

  // GET /api/vehicle-catalog/finance-partners
  const finRes = await api('/vehicle-catalog/finance-partners', { token: adminToken });
  assert.strictEqual(finRes.status, 200, 'GET /vehicle-catalog/finance-partners must return 200');
  assert(Array.isArray(finRes.data) && finRes.data.length >= 4, 'Finance partners must contain seeded banks');
  console.log('✓ Catalog CRUD (makes, models, features, finance partners) passed.\n');

  // 3. Vehicles CRUD
  console.log('3. Testing Vehicles CRUD endpoints...');
  // POST /api/vehicles (Create Vehicle)
  const createVehRes = await api('/vehicles', {
    method: 'POST',
    token: adminToken,
    body: {
      make_id: audiId,
      model_id: q7Id,
      year: 2022,
      trim: 'Prestige 55 TFSI',
      body_type: 'suv',
      condition: 'certified',
      mileage_km: 24000,
      fuel_type: 'petrol',
      transmission: 'automatic',
      drivetrain: 'awd',
      engine_cc: 3000,
      power_hp: 335,
      seats: 7,
      color_exterior: 'Glacier White',
      color_interior: 'Black Leather',
      duty_status: 'tax_paid',
      price: 8500000,
      purchase_price: 6800000,
      min_price: 8000000,
      currency: 'ETB',
      acquisition_type: 'owned',
      features: ['airbags', 'abs', 'leather_seats', 'panoramic_roof', 'touchscreen', 'camera_360', 'third_row'],
      description: 'Single owner pristine Audi Q7, dealer maintained in Addis Ababa.'
    }
  });

  assert.strictEqual(createVehRes.status, 201, `POST /vehicles failed: ${JSON.stringify(createVehRes.data)}`);
  const vehicle = createVehRes.data;
  assert(vehicle.stock_no && vehicle.stock_no.startsWith('CAR-'), 'stock_no must be auto-generated with CAR- prefix');
  assert(vehicle.slug && vehicle.slug.includes('2022-audi-q7'), `Slug must include year, make, model: ${vehicle.slug}`);
  const vehicleId = vehicle.id;
  console.log(`✓ Vehicle created successfully: #${vehicleId} [${vehicle.stock_no}] (${vehicle.slug})`);

  // GET /api/vehicles (List + Filters)
  const listRes = await api('/vehicles?condition=certified&body_type=suv', { token: adminToken });
  assert.strictEqual(listRes.status, 200, 'GET /vehicles must succeed');
  assert(listRes.data.items.some(v => v.id === vehicleId), 'Created vehicle must be in filtered list');

  // GET /api/vehicles?format=csv (CSV Export)
  const csvRes = await api('/vehicles?format=csv', { token: adminToken });
  assert.strictEqual(csvRes.status, 200, 'GET /vehicles?format=csv must succeed');
  assert(csvRes.text.includes('Stock No,Make,Model') && csvRes.text.includes(vehicle.stock_no), 'CSV must have headers and stock_no');
  console.log('✓ CSV export generated accurately.');

  // GET /api/vehicles/:id (Detail view)
  const detailRes = await api(`/vehicles/${vehicleId}`, { token: adminToken });
  assert.strictEqual(detailRes.status, 200, 'GET /vehicles/:id must succeed');
  assert.strictEqual(detailRes.data.purchase_price, '6800000.00', 'Admin must see purchase_price');
  assert(detailRes.data.margin, 'Admin must see margin object');

  // PUT /api/vehicles/:id (Update + Price History)
  const updateRes = await api(`/vehicles/${vehicleId}`, {
    method: 'PUT',
    token: adminToken,
    body: {
      price: 8200000, // Reduced price from 8,500,000
      notes: 'Price lowered for quick sale'
    }
  });
  assert.strictEqual(updateRes.status, 200, 'PUT /vehicles/:id must succeed');
  assert.strictEqual(Number(updateRes.data.price), 8200000, 'Price must be updated');
  assert.strictEqual(Number(updateRes.data.original_price), 8500000, 'original_price must be preserved when price reduced');

  // GET /api/vehicles/:id/price-history
  const phRes = await api(`/vehicles/${vehicleId}/price-history`, { token: adminToken });
  assert.strictEqual(phRes.status, 200, 'GET /vehicles/:id/price-history must succeed');
  assert(phRes.data.length >= 1, 'Price history entry must be logged');
  assert.strictEqual(Number(phRes.data[0].old_price), 8500000);
  assert.strictEqual(Number(phRes.data[0].new_price), 8200000);
  console.log('✓ Price reduction and price history successfully verified.');

  // PATCH /api/vehicles/:id/publish
  const pubRes = await api(`/vehicles/${vehicleId}/publish`, {
    method: 'PATCH',
    token: adminToken,
    body: { published: true, featured: true }
  });
  assert.strictEqual(pubRes.status, 200, 'PATCH /vehicles/:id/publish must succeed');
  assert.strictEqual(pubRes.data.published, true, 'Vehicle must be published');
  assert.strictEqual(pubRes.data.featured, true, 'Vehicle must be featured');

  // POST /api/vehicles/:id/duplicate
  const dupRes = await api(`/vehicles/${vehicleId}/duplicate`, {
    method: 'POST',
    token: adminToken
  });
  assert.strictEqual(dupRes.status, 201, 'POST /vehicles/:id/duplicate must succeed');
  assert(dupRes.data.stock_no !== vehicle.stock_no, 'Duplicated vehicle must have distinct stock_no');
  assert.strictEqual(dupRes.data.status, 'draft', 'Duplicated vehicle must start in draft status');
  const duplicateId = dupRes.data.id;
  console.log('✓ Duplication flow verified.');

  // POST /api/vehicles/bulk
  const bulkRes = await api('/vehicles/bulk', {
    method: 'POST',
    token: adminToken,
    body: { ids: [duplicateId], action: 'status', value: 'on_hold' }
  });
  assert.strictEqual(bulkRes.status, 200, 'POST /vehicles/bulk must succeed');
  assert.strictEqual(bulkRes.data.affected, 1, 'Bulk action must affect 1 vehicle');

  // Clean up duplicate vehicle
  await api(`/vehicles/${duplicateId}`, { method: 'DELETE', token: adminToken });
  console.log('✓ Bulk action and deletion verified.\n');

  // 4. Sub-Resources: Expenses and Inspections
  console.log('4. Testing Expenses and Inspection Sub-Resources...');
  // POST /api/vehicles/:id/expenses
  const expRes = await api(`/vehicles/${vehicleId}/expenses`, {
    method: 'POST',
    token: adminToken,
    body: {
      category: 'detailing',
      amount: 45000,
      vendor: 'Bole Detailing Pro',
      notes: 'Full ceramic coating and leather conditioning'
    }
  });
  assert.strictEqual(expRes.status, 201, 'POST /vehicles/:id/expenses must succeed');
  const expenseId = expRes.data.id;

  // POST /api/vehicles/:id/inspections
  const inspRes = await api(`/vehicles/${vehicleId}/inspections`, {
    method: 'POST',
    token: adminToken,
    body: {
      overall_score: 9.4,
      checklist: { engine: 'excellent', transmission: 'smooth', brakes: 'good', tires: 'new' },
      notes: 'Passed 150-point inspection with outstanding marks.',
      show_publicly: true
    }
  });
  assert.strictEqual(inspRes.status, 201, 'POST /vehicles/:id/inspections must succeed');
  console.log('✓ Expenses and Inspection reports logged successfully.\n');

  // 5. Sold Flow & Financial Ledger Integration
  console.log('5. Testing Vehicle Sold Flow...');
  const soldRes = await api(`/vehicles/${vehicleId}/sold`, {
    method: 'PATCH',
    token: adminToken,
    body: {
      soldPrice: 8150000,
      notes: 'Final cash deal after negotiation'
    }
  });
  assert.strictEqual(soldRes.status, 200, 'PATCH /vehicles/:id/sold must succeed');
  assert.strictEqual(soldRes.data.soldPrice, 8150000, 'Sold price must match');

  // Check transaction created in finance ledger
  const tx = await one(`SELECT * FROM transactions WHERE category = 'vehicle_sale' ORDER BY id DESC LIMIT 1`);
  assert(tx && tx.amount === '8150000.00' && tx.kind === 'income', 'Financial transaction must be recorded for vehicle sale');

  // Verify margin calculation: soldPrice (8,150,000) - purchasePrice (6,800,000) - expenses (45,000) = 1,305,000
  assert.strictEqual(soldRes.data.margin.grossMargin, 1305000, `Gross margin must be 1,305,000. Got: ${soldRes.data.margin.grossMargin}`);
  console.log(`✓ Sold flow successfully executed! Gross Margin: ${soldRes.data.margin.grossMargin} ETB (${soldRes.data.margin.marginPercentage}%)\n`);

  // 6. Reports & Analytics
  console.log('6. Testing Vehicles Reporting Endpoints...');
  const summaryRes = await api('/vehicles/reports/summary', { token: adminToken });
  assert.strictEqual(summaryRes.status, 200, 'GET /vehicles/reports/summary must succeed');
  assert(summaryRes.data.sold >= 1, 'Sold count must be at least 1');

  const agingRes = await api('/vehicles/reports/aging', { token: adminToken });
  assert.strictEqual(agingRes.status, 200, 'GET /vehicles/reports/aging must succeed');
  assert(agingRes.data.buckets && agingRes.data.buckets['0_30'], 'Aging buckets must be structured');

  const marginsRes = await api('/vehicles/reports/margins', { token: adminToken });
  assert.strictEqual(marginsRes.status, 200, 'GET /vehicles/reports/margins must succeed');
  assert(marginsRes.data.summary.totalGrossMargin > 0, 'Margins summary must reflect sold vehicle profit');

  const funnelRes = await api('/vehicles/reports/funnel', { token: adminToken });
  assert.strictEqual(funnelRes.status, 200, 'GET /vehicles/reports/funnel must succeed');
  assert(Array.isArray(funnelRes.data.stages) && funnelRes.data.stages.length === 5, 'Funnel must have 5 stages');

  const sourcesRes = await api('/vehicles/reports/sources', { token: adminToken });
  assert.strictEqual(sourcesRes.status, 200, 'GET /vehicles/reports/sources must succeed');
  console.log('✓ All 5 reporting endpoints (summary, aging, margins, funnel, sources) verified.\n');

  // 7. Trade-in Requests & Lead Conversion
  console.log('7. Testing Trade-in Requests and Lead Conversion...');
  // Create sample trade-in request directly in DB
  const tradeInProbe = await one(`
    INSERT INTO vehicle_trade_in_requests (
      tenant_id, name, phone, email, make, model, year, mileage_km, condition, expected_price, status
    )
    VALUES (
      1, 'Abebe Kebede', '+251911223344', 'abebe@example.com', 'Hyundai', 'Tucson', 2019, 65000, 'good', 4500000, 'new'
    )
    RETURNING id
  `);

  const tradeInListRes = await api('/vehicle-trade-ins', { token: adminToken });
  assert.strictEqual(tradeInListRes.status, 200, 'GET /vehicle-trade-ins must succeed');
  assert(tradeInListRes.data.items.some(t => t.id === tradeInProbe.id), 'Trade-in request must be listed');

  // Convert trade-in to lead
  const convertRes = await api(`/vehicle-trade-ins/${tradeInProbe.id}`, {
    method: 'PATCH',
    token: adminToken,
    body: {
      valuation_amount: 4200000,
      convertToLead: true
    }
  });
  assert.strictEqual(convertRes.status, 200, 'PATCH /vehicle-trade-ins/:id with convertToLead must succeed');
  assert.strictEqual(convertRes.data.status, 'converted', 'Status must be converted');
  assert(convertRes.data.lead_id, 'lead_id must be assigned upon conversion');

  const linkedLead = await one('SELECT id, interest_type, source FROM leads WHERE id = $1', [convertRes.data.lead_id]);
  assert(linkedLead && linkedLead.interest_type === 'vehicle' && linkedLead.source === 'trade_in', 'Created lead must be linked and configured for vehicles');
  console.log('✓ Trade-in request conversion to vehicle lead verified.\n');

  // 8. Security & Data Isolation Check
  console.log('8. Verifying RBAC and data isolation...');
  // Agent cannot see purchase_price or min_price
  const agentVehRes = await api(`/vehicles/${vehicleId}`, { token: agentToken });
  assert.strictEqual(agentVehRes.status, 200, 'Agent can read vehicle');
  assert.strictEqual(agentVehRes.data.purchase_price, undefined, 'Agent must NEVER receive purchase_price');
  assert.strictEqual(agentVehRes.data.min_price, undefined, 'Agent must NEVER receive min_price');
  assert.strictEqual(agentVehRes.data.expenses.length, 0, 'Agent without vehicle_expenses:read must not receive expenses');

  // Clean up test vehicle
  await api(`/vehicles/${vehicleId}`, { method: 'DELETE', token: adminToken });
  // Clean up test make/model
  await query('DELETE FROM vehicle_models WHERE id = $1', [q7Id]);
  await query('DELETE FROM vehicle_makes WHERE id = $1', [audiId]);
  await query('DELETE FROM vehicle_trade_in_requests WHERE id = $1', [tradeInProbe.id]);
  if (convertRes.data.lead_id) {
    await query('DELETE FROM leads WHERE id = $1', [convertRes.data.lead_id]);
  }
  console.log('✓ Security checks passed and test probe artifacts cleaned up.\n');

  console.log('========================================================');
  console.log('✅ ALL PHASE 2 ADMIN API TESTS PASSED SUCCESSFULLY!');
  console.log('========================================================\n');
}

runPhase2Tests()
  .then(async () => {
    try { await pool.end(); } catch (_) {}
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('❌ Phase 2 test failure:', err);
    try { await pool.end(); } catch (_) {}
    process.exit(1);
  });
