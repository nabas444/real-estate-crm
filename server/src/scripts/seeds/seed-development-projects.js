import { pool } from '../../db.js';

export async function seedDevelopmentProjects() {
  const { rows: projCheck } = await pool.query('SELECT COUNT(*)::int AS count FROM development_projects WHERE tenant_id = 1');
  if (projCheck[0].count > 0) {
    console.log('• Development project already seeded for Tenant 1');
    return;
  }

  const { rows: userRows } = await pool.query("SELECT id FROM users WHERE tenant_id = 1 AND role = 'admin' LIMIT 1");
  const adminId = userRows[0]?.id || 1;
  const { rows: agentRows } = await pool.query("SELECT id FROM users WHERE tenant_id = 1 AND role = 'agent' LIMIT 2");
  const agent1 = agentRows[0]?.id || adminId;
  const agent2 = agentRows[1]?.id || adminId;

  // 1. Pinnacle Heights Project
  const { rows: [pinnacle] } = await pool.query(`
    INSERT INTO development_projects 
      (tenant_id, name, slug, description, project_type, status, developer, location, address, latitude, longitude,
       total_buildings, total_units, construction_progress, start_date, expected_completion_date, starting_price, currency,
       featured, published, lead_agent_id, amenities)
    VALUES 
      (1, 'The Pinnacle Heights', 'the-pinnacle-heights', 
       'An iconic 18-storey luxury residential and lifestyle development overlooking the city skyline.',
       'residential', 'under_development', 'Natstone Urban Developments', 'Bole Airport Road', 'Bole Sub-City, Addis Ababa',
       9.005401, 38.785210, 2, 144, 45, '2025-01-15', '2027-06-30', 250000, 'USD', true, true, $1,
       '{"Infinity Pool", "Fitness and Spa Center", "Underground Parking", "24/7 Concierge", "Rooftop Sky Lounge", "Solar Backup"}')
    RETURNING id;
  `, [adminId]);

  // 2. Phases
  const { rows: [phase1] } = await pool.query(`
    INSERT INTO development_phases (tenant_id, project_id, name, description, status, progress, start_date, expected_completion_date)
    VALUES (1, $1, 'Phase 1 - Substructure and Podium', 'Excavation, foundation piling, and podium retail structure', 'completed', 100, '2025-01-15', '2025-09-30')
    RETURNING id;
  `, [pinnacle.id]);

  const { rows: [phase2] } = await pool.query(`
    INSERT INTO development_phases (tenant_id, project_id, name, description, status, progress, start_date, expected_completion_date)
    VALUES (1, $1, 'Phase 2 - Tower Structural Framing', 'Core reinforced concrete and framing to level 18', 'in_progress', 65, '2025-10-01', '2026-08-30')
    RETURNING id;
  `, [pinnacle.id]);

  // 3. Buildings
  const { rows: [towerA] } = await pool.query(`
    INSERT INTO development_buildings (tenant_id, project_id, phase_id, name, building_code, floors, total_units, status, construction_progress)
    VALUES (1, $1, $2, 'Tower A - North Residences', 'T-A', 18, 72, 'under_development', 55)
    RETURNING id;
  `, [pinnacle.id, phase2.id]);

  const { rows: [towerB] } = await pool.query(`
    INSERT INTO development_buildings (tenant_id, project_id, phase_id, name, building_code, floors, total_units, status, construction_progress)
    VALUES (1, $1, $2, 'Tower B - South Residences', 'T-B', 18, 72, 'under_development', 35)
    RETURNING id;
  `, [pinnacle.id, phase2.id]);

  // 4. Payment Plans
  const { rows: [planMilestone] } = await pool.query(`
    INSERT INTO payment_plans 
      (tenant_id, project_id, name, description, deposit_percentage, construction_percentage, handover_percentage, post_handover_percentage, is_default, milestones)
    VALUES 
      (1, $1, 'Construction Milestone Plan (10/50/40)', 'Standard milestone plan tied to verified engineering milestones', 10.00, 50.00, 40.00, 0.00, true,
       '[{"name": "Booking Deposit", "percentage": 10}, {"name": "Foundation Slab", "percentage": 15}, {"name": "Structure Top-out", "percentage": 20}, {"name": "Facade and Glazing", "percentage": 15}, {"name": "Keys Handover", "percentage": 40}]'::jsonb)
    RETURNING id;
  `, [pinnacle.id]);

  // 5. Units (Properties attached to project)
  const { rows: [unit1] } = await pool.query(`
    INSERT INTO properties 
      (ref_code, title, type, listing_type, price, currency, location, address, bedrooms, bathrooms, floor, size_sqft,
       status, published, tenant_id, agent_id, project_id, building_id, phase_id, unit_number, unit_type, is_project_unit, development_status)
    VALUES 
      ('PNN-A-401', 'Pinnacle Tower A — Unit 401 (2-Bed Executive Suite)', 'apartment', 'sale', 275000, 'USD', 'Bole Airport Road', 'Bole Sub-City', 2, 2, 4, 1450,
       'available', true, 1, $1, $2, $3, $4, '401', '2B-Type', true, 'under_construction')
    RETURNING id;
  `, [agent1, pinnacle.id, towerA.id, phase2.id]);

  const { rows: [unit2] } = await pool.query(`
    INSERT INTO properties 
      (ref_code, title, type, listing_type, price, currency, location, address, bedrooms, bathrooms, floor, size_sqft,
       status, published, tenant_id, agent_id, project_id, building_id, phase_id, unit_number, unit_type, is_project_unit, development_status)
    VALUES 
      ('PNN-A-502', 'Pinnacle Tower A — Unit 502 (3-Bed Corner Sky Suite)', 'apartment', 'sale', 380000, 'USD', 'Bole Airport Road', 'Bole Sub-City', 3, 3, 5, 2100,
       'reserved', true, 1, $1, $2, $3, $4, '502', '3B-Corner', true, 'under_construction')
    RETURNING id;
  `, [agent1, pinnacle.id, towerA.id, phase2.id]);

  const { rows: [unit3] } = await pool.query(`
    INSERT INTO properties 
      (ref_code, title, type, listing_type, price, currency, location, address, bedrooms, bathrooms, floor, size_sqft,
       status, published, tenant_id, agent_id, project_id, building_id, phase_id, unit_number, unit_type, is_project_unit, development_status)
    VALUES 
      ('PNN-B-1801', 'Pinnacle Tower B — Penthouse 1801 (4-Bed Panoramic)', 'apartment', 'sale', 650000, 'USD', 'Bole Airport Road', 'Bole Sub-City', 4, 4.5, 18, 3400,
       'available', true, 1, $1, $2, $3, $4, '1801', 'Penthouse', true, 'under_construction')
    RETURNING id;
  `, [agent2, pinnacle.id, towerB.id, phase2.id]);

  // 6. Unit Reservation for unit2 (Unit 502)
  const { rows: clientRows } = await pool.query('SELECT id FROM clients WHERE tenant_id = 1 LIMIT 1');
  const firstClient = clientRows[0]?.id;
  if (firstClient) {
    await pool.query(`
      INSERT INTO unit_reservations 
        (tenant_id, project_id, property_id, client_id, agent_id, payment_plan_id, reservation_fee, agreed_price, status, reservation_date, notes)
      VALUES 
        (1, $1, $2, $3, $4, $5, 15000, 380000, 'reserved', CURRENT_DATE, 'Reserved during executive preview showing. 10% milestone deposit scheduled.')
      ON CONFLICT DO NOTHING;
    `, [pinnacle.id, unit2.id, firstClient, agent1, planMilestone.id]);
  }

  // 7. Construction Progress Update
  await pool.query(`
    INSERT INTO construction_updates 
      (tenant_id, project_id, title, description, progress_percentage, previous_percentage, update_date, created_by)
    VALUES 
      (1, $1, 'Tower Core Reaches Level 12 Ahead of Schedule', 'Concrete pouring and post-tensioning for level 12 completed with all structural inspections signed off.', 45, 38, CURRENT_DATE - INTERVAL '12 days', $2)
    ON CONFLICT DO NOTHING;
  `, [pinnacle.id, adminId]);

  console.log('✓ Successfully seeded Pinnacle Heights development project with full inventory!');
}

if (process.argv[1]?.endsWith('seed-development-projects.js')) {
  seedDevelopmentProjects()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error('Seed development projects failed:', e);
      process.exit(1);
    });
}
