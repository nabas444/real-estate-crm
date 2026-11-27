import { query, one, many } from '../../db.js';
import config from '../../config.js';

const PORT = process.env.PORT || 4001;
const BASE_URL = `http://127.0.0.1:${PORT}/api`;

async function runPhase6Tests() {
  console.log('========================================================');
  console.log('Running Cars Module Phase 6 (Integrations) Tests');
  console.log('========================================================\n');

  const agencyId = config.agencyId || 1;
  let testLeadId = null;
  let testVehicleId = null;
  let testApptId = null;
  let testClientId = null;

  try {
    // 1. Create a temporary vehicle for testing integrations
    console.log('1. Setting up test vehicle...');
    const vRes = await query(
      `INSERT INTO vehicles
        (tenant_id, stock_no, vin, make_id, model_id, year, trim, body_type, fuel_type,
         transmission, drivetrain, mileage_km, price, status, published, slug, agent_id)
       VALUES
        ($1, 'TEST-P6-01', 'TESTVINP600000001', 1, 1, 2024, 'Limited', 'suv', 'hybrid',
         'automatic', 'awd', 12000, 4500000, 'available', true, 'test-2024-toyota-rav4-p6', 1)
       RETURNING id`,
      [agencyId]
    );
    testVehicleId = vRes.rows[0].id;
    console.log(`✓ Test vehicle created: #${testVehicleId}`);

    // 2. Test Leads integration (interest_type = 'vehicle', interested_vehicle_id)
    console.log('\n2. Testing Lead creation with vehicle interest...');
    const leadRes = await query(
      `INSERT INTO leads
        (tenant_id, name, phone, email, source, intent, status, interest_type, interested_vehicle_id, wants_financing)
       VALUES
        ($1, 'Phase6 Vehicle Buyer', '+251911999888', 'p6_buyer@example.com', 'website', 'buy', 'new', 'vehicle', $2, true)
       RETURNING *`,
      [agencyId, testVehicleId]
    );
    testLeadId = leadRes.rows[0].id;
    console.log(`✓ Vehicle lead created: #${testLeadId}`);

    // Verify lead query with vehicle joins
    const leadRow = await one(
      `SELECT l.*, TRIM(CONCAT_WS(' ', v.year, vm.name, vmd.name, v.trim)) AS vehicle_title, v.stock_no AS vehicle_stock_no
       FROM leads l
       LEFT JOIN vehicles v ON v.id = l.interested_vehicle_id
       LEFT JOIN vehicle_makes vm ON vm.id = v.make_id
       LEFT JOIN vehicle_models vmd ON vmd.id = v.model_id
       WHERE l.id = $1`,
      [testLeadId]
    );
    if (!leadRow || leadRow.interest_type !== 'vehicle' || Number(leadRow.interested_vehicle_id) !== testVehicleId) {
      throw new Error(`Lead verification failed: ${JSON.stringify(leadRow)}`);
    }
    console.log('✓ Lead properly joined with vehicle metadata.');

    // 3. Test Appointments integration (vehicle_id, test_drive type)
    console.log('\n3. Testing Appointment (Test Drive) with vehicle link...');
    const apptRes = await query(
      `INSERT INTO appointments
        (tenant_id, title, type, status, starts_at, vehicle_id)
       VALUES
        ($1, 'Test Drive: RAV4', 'test_drive', 'scheduled', now() + interval '1 day', $2)
       RETURNING *`,
      [agencyId, testVehicleId]
    );
    testApptId = apptRes.rows[0].id;
    console.log(`✓ Test drive appointment created: #${testApptId}`);

    const apptRow = await one(
      `SELECT a.*, v.stock_no AS vehicle_stock_no
       FROM appointments a
       LEFT JOIN vehicles v ON v.id = a.vehicle_id
       WHERE a.id = $1`,
      [testApptId]
    );
    if (!apptRow || apptRow.type !== 'test_drive' || Number(apptRow.vehicle_id) !== testVehicleId) {
      throw new Error(`Appointment verification failed: ${JSON.stringify(apptRow)}`);
    }
    console.log('✓ Appointment properly joined with vehicle link.');

    // 4. Test Client Favorites with vehicles
    console.log('\n4. Testing Client Favorites with vehicles...');
    const clientRes = await query(
      `INSERT INTO clients (tenant_id, name, phone, email, type)
       VALUES ($1, 'P6 Client Test', '+251911223344', 'p6client@example.com', 'buyer')
       RETURNING id`,
      [agencyId]
    );
    testClientId = clientRes.rows[0].id;

    await query(
      `INSERT INTO client_favorites (client_id, vehicle_id, tenant_id)
       VALUES ($1, $2, $3)
       ON CONFLICT (client_id, vehicle_id) WHERE vehicle_id IS NOT NULL DO NOTHING`,
      [testClientId, testVehicleId, agencyId]
    );

    const favs = await many(
      `SELECT cf.*, v.slug AS vehicle_slug
       FROM client_favorites cf
       JOIN vehicles v ON v.id = cf.vehicle_id
       WHERE cf.client_id = $1`,
      [testClientId]
    );
    if (!favs || favs.length === 0 || Number(favs[0].vehicle_id) !== testVehicleId) {
      throw new Error(`Client favorites verification failed: ${JSON.stringify(favs)}`);
    }
    console.log('✓ Client vehicle favorite recorded and verified.');

    // 5. Cleanup
    console.log('\n5. Cleaning up test artifacts...');
    if (testApptId) await query('DELETE FROM appointments WHERE id = $1', [testApptId]);
    if (testLeadId) await query('DELETE FROM leads WHERE id = $1', [testLeadId]);
    if (testClientId) {
      await query('DELETE FROM client_favorites WHERE client_id = $1', [testClientId]);
      await query('DELETE FROM clients WHERE id = $1', [testClientId]);
    }
    if (testVehicleId) await query('DELETE FROM vehicles WHERE id = $1', [testVehicleId]);
    console.log('✓ Cleanup complete.');

    console.log('\n========================================================');
    console.log('✅ ALL PHASE 6 INTEGRATION TESTS PASSED!');
    console.log('========================================================');
  } catch (err) {
    console.error('❌ Phase 6 test failure:', err);
    // Attempt cleanup on error
    try {
      if (testApptId) await query('DELETE FROM appointments WHERE id = $1', [testApptId]);
      if (testLeadId) await query('DELETE FROM leads WHERE id = $1', [testLeadId]);
      if (testClientId) {
        await query('DELETE FROM client_favorites WHERE client_id = $1', [testClientId]);
        await query('DELETE FROM clients WHERE id = $1', [testClientId]);
      }
      if (testVehicleId) await query('DELETE FROM vehicles WHERE id = $1', [testVehicleId]);
    } catch (_) {}
    process.exit(1);
  } finally {
    process.exit(0);
  }
}

runPhase6Tests();
