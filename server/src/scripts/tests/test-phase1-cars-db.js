import assert from 'assert';
import { query, one, many, pool } from '../../db.js';
import { ROLE_DEFAULT_PERMISSIONS } from '../../middleware/auth.js';
import { runAllMigrations } from '../migrations/migrate.js';
import { seedVehicleCatalog } from '../seeds/seed-vehicle-catalog.js';

async function runPhase1Tests() {
  console.log('========================================================');
  console.log('Running Cars Module Phase 1 (Database & Roles) Tests');
  console.log('========================================================\n');

  // Test 1: Idempotency check (run migration pipeline again)
  console.log('1. Checking migration idempotency...');
  await runAllMigrations();
  console.log('✓ Migration pipeline ran without errors.\n');

  // Test 2: Check all new vehicle tables exist
  console.log('2. Verifying created tables...');
  const expectedTables = [
    'vehicle_makes',
    'vehicle_models',
    'vehicle_feature_catalog',
    'vehicles',
    'vehicle_inspections',
    'vehicle_expenses',
    'vehicle_price_history',
    'vehicle_finance_partners',
    'vehicle_trade_in_requests'
  ];

  for (const table of expectedTables) {
    const res = await one(`
      SELECT 1 FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_name = $1
    `, [table]);
    assert(res, `Table ${table} must exist in public schema`);
  }
  console.log(`✓ All ${expectedTables.length} vehicle tables exist.\n`);

  // Test 3: Check extensions on existing tables
  console.log('3. Verifying schema extensions on core tables...');
  
  // leads
  const leadsCols = await many(`
    SELECT column_name FROM information_schema.columns 
    WHERE table_name = 'leads' AND column_name IN ('interest_type', 'interested_vehicle_id', 'trade_in_details', 'wants_financing')
  `);
  assert.strictEqual(leadsCols.length, 4, 'leads must have all 4 new vehicle columns');

  // appointments
  const apptCols = await many(`
    SELECT column_name FROM information_schema.columns 
    WHERE table_name = 'appointments' AND column_name IN ('vehicle_id', 'driver_license_checked')
  `);
  assert.strictEqual(apptCols.length, 2, 'appointments must have vehicle_id and driver_license_checked');

  // deals
  const dealCols = await many(`
    SELECT column_name FROM information_schema.columns 
    WHERE table_name = 'deals' AND column_name IN ('vehicle_id', 'pipeline')
  `);
  assert.strictEqual(dealCols.length, 2, 'deals must have vehicle_id and pipeline');

  // saved_searches
  const savedCols = await many(`
    SELECT column_name FROM information_schema.columns 
    WHERE table_name = 'saved_searches' AND column_name IN ('module', 'notified_vehicle_ids')
  `);
  assert.strictEqual(savedCols.length, 2, 'saved_searches must have module and notified_vehicle_ids');

  // favorites & client_favorites vehicle_id
  const favCol = await one(`SELECT 1 FROM information_schema.columns WHERE table_name = 'favorites' AND column_name = 'vehicle_id'`);
  const clientFavCol = await one(`SELECT 1 FROM information_schema.columns WHERE table_name = 'client_favorites' AND column_name = 'vehicle_id'`);
  assert(favCol, 'favorites must have vehicle_id column');
  assert(clientFavCol, 'client_favorites must have vehicle_id column');
  console.log('✓ All schema extensions on leads, appointments, deals, saved_searches, and favorites verified.\n');

  // Test 4: Check constraint validity on test_drive and deal stages
  console.log('4. Testing appointment and deal constraint compatibility...');
  const testAppt = await one(`
    INSERT INTO appointments (title, starts_at, type, status, tenant_id)
    VALUES ('Test Drive Probe', now(), 'test_drive', 'scheduled', 1)
    RETURNING id, type
  `);
  assert(testAppt && testAppt.type === 'test_drive', 'appointments must accept type = test_drive');
  await query('DELETE FROM appointments WHERE id = $1', [testAppt.id]);

  const testDeal = await one(`
    INSERT INTO deals (title, stage, pipeline, tenant_id)
    VALUES ('Vehicle Deal Probe', 'test_drive', 'vehicle', 1)
    RETURNING id, stage, pipeline
  `);
  assert(testDeal && testDeal.stage === 'test_drive' && testDeal.pipeline === 'vehicle', 'deals must accept vehicle pipeline and stages');
  await query('DELETE FROM deals WHERE id = $1', [testDeal.id]);
  console.log('✓ appointments(type=test_drive) and deals(pipeline=vehicle, stage=test_drive) constraints work.\n');

  // Test 5: Verify TSV trigger on vehicles
  console.log('5. Testing TSV trigger on vehicles table...');
  const make = await one('SELECT id FROM vehicle_makes WHERE tenant_id = 1 LIMIT 1');
  const model = await one('SELECT id FROM vehicle_models WHERE make_id = $1 LIMIT 1', [make.id]);

  const testVehicle = await one(`
    INSERT INTO vehicles (stock_no, slug, make_id, model_id, year, trim, body_type, fuel_type, price, location, tenant_id)
    VALUES ('TEST-99901', '2023-toyota-vitz-test-probe', $1, $2, 2023, 'Hybrid X', 'hatchback', 'hybrid', 2500000, 'Bole Addis Ababa', 1)
    RETURNING id, search_tsv
  `, [make.id, model.id]);

  assert(testVehicle && testVehicle.search_tsv, 'search_tsv must be generated automatically via trigger');
  await query('DELETE FROM vehicles WHERE id = $1', [testVehicle.id]);
  console.log('✓ search_tsv full-text search trigger verified.\n');

  // Test 6: Verify Catalog Seed Data
  console.log('6. Verifying catalog seed data...');
  const makesCount = await one('SELECT COUNT(*)::int as count FROM vehicle_makes WHERE tenant_id = 1');
  const modelsCount = await one('SELECT COUNT(*)::int as count FROM vehicle_models WHERE tenant_id = 1');
  const featuresCount = await one('SELECT COUNT(*)::int as count FROM vehicle_feature_catalog WHERE tenant_id = 1');
  const partnersCount = await one('SELECT COUNT(*)::int as count FROM vehicle_finance_partners WHERE tenant_id = 1');

  assert(makesCount.count >= 10, 'Must have at least 10 seeded makes');
  assert(modelsCount.count >= 20, 'Must have at least 20 seeded models');
  assert(featuresCount.count >= 20, 'Must have at least 20 seeded features');
  assert(partnersCount.count >= 3, 'Must have at least 3 finance partners');
  console.log(`✓ Catalog verified: ${makesCount.count} makes, ${modelsCount.count} models, ${featuresCount.count} features, ${partnersCount.count} finance partners.\n`);

  // Test 7: Verify RBAC permissions
  console.log('7. Verifying ROLE_DEFAULT_PERMISSIONS...');
  assert(ROLE_DEFAULT_PERMISSIONS.admin.includes('*'), 'admin must have full wildcard permission');
  assert(ROLE_DEFAULT_PERMISSIONS.manager.includes('vehicles:read') && ROLE_DEFAULT_PERMISSIONS.manager.includes('vehicles:write'), 'manager must have vehicles:read and write');
  assert(!ROLE_DEFAULT_PERMISSIONS.manager.includes('vehicles:delete'), 'manager must NOT have vehicles:delete per spec');
  assert(ROLE_DEFAULT_PERMISSIONS.agent.includes('vehicles:read') && ROLE_DEFAULT_PERMISSIONS.agent.includes('vehicles:write'), 'agent must have vehicles:read and write');
  assert(!ROLE_DEFAULT_PERMISSIONS.agent.includes('vehicle_expenses:read'), 'agent must NOT have vehicle_expenses:read');
  assert(ROLE_DEFAULT_PERMISSIONS.accountant.includes('vehicle_expenses:read') && ROLE_DEFAULT_PERMISSIONS.accountant.includes('vehicle_expenses:write'), 'accountant must have expense permissions');
  assert(ROLE_DEFAULT_PERMISSIONS.marketing.includes('vehicles:read') && ROLE_DEFAULT_PERMISSIONS.marketing.includes('vehicles:write'), 'marketing must have vehicles:read/write');
  assert(ROLE_DEFAULT_PERMISSIONS.receptionist.includes('vehicles:read') && !ROLE_DEFAULT_PERMISSIONS.receptionist.includes('vehicles:write'), 'receptionist must have read-only vehicles access');
  console.log('✓ All role permissions strictly conform to §5.3 specification.\n');

  // Test 8: Verify Module Setting Defaults
  console.log('8. Verifying cars module settings defaults...');
  const flagRow = await one("SELECT value FROM settings WHERE key = 'modules.cars_enabled' AND tenant_id = 1");
  assert(flagRow && flagRow.value === false, 'modules.cars_enabled must default to false');

  const settingsRow = await one("SELECT value FROM settings WHERE key = 'cars.settings' AND tenant_id = 1");
  assert(settingsRow && settingsRow.value && settingsRow.value.defaultCurrency === 'ETB', 'cars.settings must exist with default ETB currency');
  console.log('✓ Module feature flag defaults to false and cars settings initialized.\n');

  console.log('========================================================');
  console.log('✅ ALL PHASE 1 DATABASE & ROLES TESTS PASSED!');
  console.log('========================================================\n');
}

runPhase1Tests()
  .then(async () => {
    try { await pool.end(); } catch (_) {}
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('❌ Phase 1 test failure:', err);
    try { await pool.end(); } catch (_) {}
    process.exit(1);
  });
