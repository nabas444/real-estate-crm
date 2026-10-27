import { query } from '../../db.js';

export async function runDevelopmentProjectsMigration() {
  console.log('🏗️ Starting Development Projects & Construction Lifecycle Migration...');

  // 1. Development Projects table
  console.log('1. Creating development_projects table...');
  await query(`
    CREATE TABLE IF NOT EXISTS development_projects (
      id                      SERIAL PRIMARY KEY,
      tenant_id               INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      name                    TEXT NOT NULL,
      slug                    TEXT NOT NULL,
      description             TEXT,
      project_type            TEXT NOT NULL DEFAULT 'residential',
      status                  TEXT NOT NULL DEFAULT 'under_development',
      developer               TEXT,
      location                TEXT,
      address                 TEXT,
      latitude                NUMERIC(10,6),
      longitude               NUMERIC(10,6),
      total_area              NUMERIC(14,2),
      total_buildings         INTEGER DEFAULT 0,
      total_units             INTEGER DEFAULT 0,
      construction_progress   INTEGER DEFAULT 0 CHECK (construction_progress BETWEEN 0 AND 100),
      start_date              DATE,
      expected_completion_date DATE,
      actual_completion_date  DATE,
      starting_price          NUMERIC(14,2) DEFAULT 0,
      currency                TEXT DEFAULT 'USD',
      featured                BOOLEAN DEFAULT false,
      published               BOOLEAN DEFAULT true,
      lead_agent_id           INTEGER REFERENCES users(id) ON DELETE SET NULL,
      amenities               TEXT[] DEFAULT '{}',
      cover_image             TEXT,
      created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, slug)
    );
    CREATE INDEX IF NOT EXISTS idx_dev_proj_tenant ON development_projects(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_dev_proj_status ON development_projects(status);
    CREATE INDEX IF NOT EXISTS idx_dev_proj_pub    ON development_projects(published);
  `);

  // 2. Development Phases table
  console.log('2. Creating development_phases table...');
  await query(`
    CREATE TABLE IF NOT EXISTS development_phases (
      id                      SERIAL PRIMARY KEY,
      tenant_id               INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      project_id              INTEGER NOT NULL REFERENCES development_projects(id) ON DELETE CASCADE,
      name                    TEXT NOT NULL,
      description             TEXT,
      status                  TEXT NOT NULL DEFAULT 'planning',
      progress                INTEGER DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
      start_date              DATE,
      expected_completion_date DATE,
      actual_completion_date  DATE,
      created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_dev_phases_proj ON development_phases(project_id);
  `);

  // 3. Development Buildings table
  console.log('3. Creating development_buildings table...');
  await query(`
    CREATE TABLE IF NOT EXISTS development_buildings (
      id                      SERIAL PRIMARY KEY,
      tenant_id               INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      project_id              INTEGER NOT NULL REFERENCES development_projects(id) ON DELETE CASCADE,
      phase_id                INTEGER REFERENCES development_phases(id) ON DELETE SET NULL,
      name                    TEXT NOT NULL,
      building_code           TEXT,
      description             TEXT,
      floors                  INTEGER DEFAULT 1,
      total_units             INTEGER DEFAULT 0,
      status                  TEXT NOT NULL DEFAULT 'under_development',
      construction_progress   INTEGER DEFAULT 0 CHECK (construction_progress BETWEEN 0 AND 100),
      created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_dev_bld_proj ON development_buildings(project_id);
  `);

  // 4. Extend Properties table for Units & Off-Plan listings
  console.log('4. Extending properties table with project, building, unit fields & status...');
  await query(`
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS project_id INTEGER REFERENCES development_projects(id) ON DELETE CASCADE;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS building_id INTEGER REFERENCES development_buildings(id) ON DELETE SET NULL;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS phase_id INTEGER REFERENCES development_phases(id) ON DELETE SET NULL;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS unit_number TEXT;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS unit_type TEXT;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS development_status TEXT DEFAULT 'under_construction';
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS completion_date DATE;
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS is_project_unit BOOLEAN DEFAULT false;

    -- Allow half baths
    ALTER TABLE properties ALTER COLUMN bathrooms TYPE NUMERIC(4,1);

    CREATE INDEX IF NOT EXISTS idx_properties_project ON properties(project_id);
    CREATE INDEX IF NOT EXISTS idx_properties_building ON properties(building_id);

    -- Relax status check constraint to support under_construction and unavailable
    ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_status_check;
    ALTER TABLE properties ADD CONSTRAINT properties_status_check
      CHECK (status IN ('available','reserved','sold','rented','pending','off_market','under_construction','unavailable'));

    -- Relax type check constraint to accommodate all unit types
    ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_type_check;
  `);

  // 5. Project Agents assignments
  console.log('5. Creating project_agents table...');
  await query(`
    CREATE TABLE IF NOT EXISTS project_agents (
      id            SERIAL PRIMARY KEY,
      tenant_id     INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      project_id    INTEGER NOT NULL REFERENCES development_projects(id) ON DELETE CASCADE,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role          TEXT NOT NULL DEFAULT 'sales_agent',
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (project_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_proj_agents_proj ON project_agents(project_id);
    CREATE INDEX IF NOT EXISTS idx_proj_agents_user ON project_agents(user_id);
  `);

  // 6. Construction Updates / Timeline
  console.log('6. Creating construction_updates table...');
  await query(`
    CREATE TABLE IF NOT EXISTS construction_updates (
      id                    SERIAL PRIMARY KEY,
      tenant_id             INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      project_id            INTEGER NOT NULL REFERENCES development_projects(id) ON DELETE CASCADE,
      title                 TEXT NOT NULL,
      description           TEXT,
      progress_percentage   INTEGER NOT NULL CHECK (progress_percentage BETWEEN 0 AND 100),
      previous_percentage   INTEGER,
      update_date           DATE NOT NULL DEFAULT CURRENT_DATE,
      images                TEXT[] DEFAULT '{}',
      created_by            INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_const_upd_proj ON construction_updates(project_id);
    CREATE INDEX IF NOT EXISTS idx_const_upd_date ON construction_updates(update_date);
  `);

  // 7. Payment Plans
  console.log('7. Creating payment_plans table...');
  await query(`
    CREATE TABLE IF NOT EXISTS payment_plans (
      id                      SERIAL PRIMARY KEY,
      tenant_id               INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      project_id              INTEGER REFERENCES development_projects(id) ON DELETE CASCADE,
      name                    TEXT NOT NULL,
      description             TEXT,
      deposit_percentage      NUMERIC(5,2) DEFAULT 10.00,
      construction_percentage NUMERIC(5,2) DEFAULT 40.00,
      handover_percentage     NUMERIC(5,2) DEFAULT 50.00,
      post_handover_percentage NUMERIC(5,2) DEFAULT 0.00,
      is_default              BOOLEAN DEFAULT false,
      milestones              JSONB DEFAULT '[]',
      created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_pay_plans_proj ON payment_plans(project_id);
  `);

  // 8. Unit Reservations
  console.log('8. Creating unit_reservations table...');
  await query(`
    CREATE TABLE IF NOT EXISTS unit_reservations (
      id                SERIAL PRIMARY KEY,
      tenant_id         INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      project_id        INTEGER NOT NULL REFERENCES development_projects(id) ON DELETE CASCADE,
      property_id       INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
      client_id         INTEGER REFERENCES clients(id) ON DELETE SET NULL,
      lead_id           INTEGER REFERENCES leads(id) ON DELETE SET NULL,
      agent_id          INTEGER REFERENCES users(id) ON DELETE SET NULL,
      payment_plan_id   INTEGER REFERENCES payment_plans(id) ON DELETE SET NULL,
      deal_id           INTEGER REFERENCES deals(id) ON DELETE SET NULL,
      reservation_fee   NUMERIC(14,2) DEFAULT 0,
      agreed_price      NUMERIC(14,2) NOT NULL,
      status            TEXT NOT NULL DEFAULT 'reserved'
                        CHECK (status IN ('reserved', 'under_contract', 'sold', 'cancelled', 'expired')),
      reservation_date  DATE NOT NULL DEFAULT CURRENT_DATE,
      expires_at        DATE,
      notes             TEXT,
      created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_res_proj ON unit_reservations(project_id);
    CREATE INDEX IF NOT EXISTS idx_res_prop ON unit_reservations(property_id);
  `);

  // 9. Link Leads, Deals, Transactions to Projects
  console.log('9. Linking leads, deals, and transactions to development_projects...');
  await query(`
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS interested_project_id INTEGER REFERENCES development_projects(id) ON DELETE SET NULL;
    ALTER TABLE deals ADD COLUMN IF NOT EXISTS project_id INTEGER REFERENCES development_projects(id) ON DELETE SET NULL;
    ALTER TABLE deals ADD COLUMN IF NOT EXISTS unit_reservation_id INTEGER REFERENCES unit_reservations(id) ON DELETE SET NULL;
    ALTER TABLE transactions ADD COLUMN IF NOT EXISTS project_id INTEGER REFERENCES development_projects(id) ON DELETE SET NULL;

    -- Expand reviews check constraint to include project and unit
    ALTER TABLE reviews DROP CONSTRAINT IF EXISTS reviews_target_type_check;
    ALTER TABLE reviews ADD CONSTRAINT reviews_target_type_check
      CHECK (target_type IN ('property','agent','service','agency','project','unit'));
  `);

  // 10. Seed Realistic Development Projects
  console.log('10. Seeding development projects data for Flagship Tenant...');
  const { rows: orgs } = await query('SELECT id FROM organizations LIMIT 1');
  const tenantId = orgs[0]?.id || 1;

  const { rows: agentRows } = await query('SELECT id FROM users WHERE tenant_id = $1 LIMIT 3', [tenantId]);
  const leadAgentId = agentRows[0]?.id || null;

  // Check if project exists
  const { rows: existingProjs } = await query('SELECT id FROM development_projects WHERE slug = $1 AND tenant_id = $2', [
    'natstone-heights',
    tenantId
  ]);

  if (existingProjs.length === 0) {
    // Project 1: NATSTONE HEIGHTS
    const projRes = await query(`
      INSERT INTO development_projects (
        tenant_id, name, slug, description, project_type, status, developer,
        location, address, latitude, longitude, total_area, total_buildings,
        total_units, construction_progress, start_date, expected_completion_date,
        starting_price, currency, featured, published, lead_agent_id,
        amenities, cover_image
      ) VALUES (
        $1,
        'NATSTONE HEIGHTS Luxury Residences',
        'natstone-heights',
        'An iconic master-planned mixed-use vertical community setting new architectural benchmarks in prime Bole. Featuring panoramic skyline views, infinity edge sky pool, health spa, executive lounges, private residential parking, and integrated luxury retail arcade.',
        'mixed_use',
        'under_development',
        'NATSTONE Developments & Infrastructure Group',
        'Bole Subcity, Addis Ababa',
        '100 Airport Road, Bole',
        9.005401,
        38.785002,
        45000.00,
        3,
        150,
        68,
        '2025-03-01',
        '2027-06-30',
        120000.00,
        'USD',
        true,
        true,
        $2,
        ARRAY['Infinity Sky Pool', 'Fitness & Wellness Spa', 'Concierge & Valet Service', 'Underground Multi-Level Parking', 'Private Cinema & Clubroom', 'Children Play Arena', '24/7 Redundant Power & Security', 'Rooftop Helipad'],
        'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=1200&q=80'
      ) RETURNING id;
    `, [tenantId, leadAgentId]);

    const proj1Id = projRes.rows[0].id;

    // Phases
    const phase1 = await query(`
      INSERT INTO development_phases (tenant_id, project_id, name, description, status, progress, start_date, expected_completion_date)
      VALUES ($1, $2, 'Phase 1 - Tower A & Grand Podium', 'North Tower superstructure, retail promenade, and subterranean parking.', 'under_development', 75, '2025-03-01', '2026-11-30')
      RETURNING id;
    `, [tenantId, proj1Id]);

    const phase2 = await query(`
      INSERT INTO development_phases (tenant_id, project_id, name, description, status, progress, start_date, expected_completion_date)
      VALUES ($1, $2, 'Phase 2 - Tower B & Sky Residences', 'South Tower luxury duplexes, penthouses, and club amenities.', 'under_development', 62, '2025-08-01', '2027-06-30')
      RETURNING id;
    `, [tenantId, proj1Id]);

    // Buildings
    const bldA = await query(`
      INSERT INTO development_buildings (tenant_id, project_id, phase_id, name, building_code, description, floors, total_units, status, construction_progress)
      VALUES ($1, $2, $3, 'Tower A (North)', 'BLD-A', 'Luxury 1-3 bedroom suites with city horizon views.', 18, 60, 'finishing', 74)
      RETURNING id;
    `, [tenantId, proj1Id, phase1.rows[0].id]);

    const bldB = await query(`
      INSERT INTO development_buildings (tenant_id, project_id, phase_id, name, building_code, description, floors, total_units, status, construction_progress)
      VALUES ($1, $2, $3, 'Tower B (South)', 'BLD-B', 'Executive 2-4 bedroom residences and terrace units.', 16, 50, 'structure', 62)
      RETURNING id;
    `, [tenantId, proj1Id, phase2.rows[0].id]);

    const bldC = await query(`
      INSERT INTO development_buildings (tenant_id, project_id, phase_id, name, building_code, description, floors, total_units, status, construction_progress)
      VALUES ($1, $2, $3, 'Tower C (The Sky Suites)', 'BLD-C', 'Bespoke penthouses and sky villas with private elevator foyers.', 22, 40, 'foundation', 35)
      RETURNING id;
    `, [tenantId, proj1Id, phase2.rows[0].id]);

    // Assign agents
    if (agentRows.length > 0) {
      for (let i = 0; i < agentRows.length; i++) {
        await query(`
          INSERT INTO project_agents (tenant_id, project_id, user_id, role)
          VALUES ($1, $2, $3, $4)
          ON CONFLICT (project_id, user_id) DO NOTHING;
        `, [tenantId, proj1Id, agentRows[i].id, i === 0 ? 'lead_agent' : 'sales_agent']);
      }
    }

    // Payment Plans
    const planRes = await query(`
      INSERT INTO payment_plans (tenant_id, project_id, name, description, deposit_percentage, construction_percentage, handover_percentage, is_default, milestones)
      VALUES (
        $1, $2,
        'Standard 10/40/50 Construction Milestone Plan',
        'Structured investor-friendly payment schedule linked to verified architectural milestones.',
        10.00, 40.00, 50.00, true,
        $3
      ) RETURNING id;
    `, [
      tenantId,
      proj1Id,
      JSON.stringify([
        { stage: 'Reservation & Booking', percentage: 10, timing: 'Upon signing reservation agreement' },
        { stage: 'Foundation & Substructure Casting', percentage: 10, timing: 'Milestone certification' },
        { stage: 'Superstructure Level 10 Complete', percentage: 15, timing: 'Milestone certification' },
        { stage: 'Roof Slab & Facade Enclosure', percentage: 15, timing: 'Milestone certification' },
        { stage: 'Completion & Key Handover', percentage: 50, timing: 'At final handover & registration' },
      ])
    ]);

    await query(`
      INSERT INTO payment_plans (tenant_id, project_id, name, description, deposit_percentage, construction_percentage, handover_percentage, is_default, milestones)
      VALUES (
        $1, $2,
        'Accelerated Cash Purchase (8% Capital Discount)',
        'Upfront commitment with guaranteed 8% capital yield discount.',
        30.00, 20.00, 50.00, false,
        $3
      );
    `, [
      tenantId,
      proj1Id,
      JSON.stringify([
        { stage: 'Immediate Booking Deposit', percentage: 30, timing: 'Upon contract execution' },
        { stage: 'Structural Top-Out', percentage: 20, timing: 'Mid-construction milestone' },
        { stage: 'Key Handover & Title Deed', percentage: 50, timing: 'At final delivery' },
      ])
    ]);

    // Construction Updates
    const updates = [
      ['Earthwork & Deep Foundation Piling Complete', 'Subterranean retaining diaphragm walls and 140 bored foundation piles completed and load-tested.', 28, 15, '2025-07-15', ['https://images.unsplash.com/photo-1541888946425-d0fbb186156a?auto=format&fit=crop&w=600&q=80']],
      ['Substructure & Underground Parking Levels 1-3 Cast', 'Reinforced concrete pouring completed for 3 basement parking decks and elevator cores.', 45, 28, '2025-11-20', ['https://images.unsplash.com/photo-1503387762-592deb58ef4e?auto=format&fit=crop&w=600&q=80']],
      ['Structural Framing up to Level 12 Finalized', 'Tower A post-tensioned floor slabs and perimeter column installation advanced past level 12.', 60, 45, '2026-04-10', ['https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=600&q=80']],
      ['Building A Facade Glazing & Mechanical Services Commenced', 'High-performance double-glazed acoustic curtain walling and MEP rough-in underway.', 68, 60, '2026-08-25', ['https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=600&q=80']]
    ];

    for (const [title, desc, prog, prevProg, date, imgs] of updates) {
      await query(`
        INSERT INTO construction_updates (tenant_id, project_id, title, description, progress_percentage, previous_percentage, update_date, images, created_by)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9);
      `, [tenantId, proj1Id, title, desc, prog, prevProg, date, imgs, leadAgentId]);
    }

    // Seed sample units in Tower A and Tower B
    const unitsData = [
      // Tower A, Floor 1
      ['A-101', bldA.rows[0].id, 1, '1_bedroom', 1, 1, 750, 120000, 'available', 'Garden courtyard view 1-bedroom suite'],
      ['A-102', bldA.rows[0].id, 1, '2_bedroom', 2, 2, 1150, 148000, 'available', 'Spacious 2-bed with open kitchen plan'],
      ['A-103', bldA.rows[0].id, 1, '2_bedroom', 2, 2, 1200, 155000, 'reserved', 'Corner 2-bedroom with wrap-around balcony'],
      ['A-104', bldA.rows[0].id, 1, 'studio', 0, 1, 480, 89000, 'sold', 'Executive studio suite, ideal high-yield rental unit'],
      // Tower A, Floor 2
      ['A-201', bldA.rows[0].id, 2, '2_bedroom', 2, 2, 1180, 160000, 'sold', 'Mid-level 2-bed suite facing city skyline'],
      ['A-202', bldA.rows[0].id, 2, '2_bedroom', 2, 2, 1220, 165000, 'available', 'Contemporary unit with floor-to-ceiling glass'],
      ['A-203', bldA.rows[0].id, 2, '3_bedroom', 3, 2.5, 1650, 225000, 'reserved', 'Large family suite with maid quarter and master balcony'],
      ['A-204', bldA.rows[0].id, 2, '1_bedroom', 1, 1, 780, 128000, 'available', 'Premium sunrise orientation 1-bed'],
      // Tower A, Floor 3
      ['A-301', bldA.rows[0].id, 3, '3_bedroom', 3, 3, 1720, 240000, 'available', 'Panoramic 3-bedroom with dual exposure'],
      ['A-302', bldA.rows[0].id, 3, '2_bedroom', 2, 2, 1250, 172000, 'available', 'South-facing designer 2-bedroom'],
      ['A-303', bldA.rows[0].id, 3, '2_bedroom', 2, 2, 1250, 172000, 'sold', 'Delivered with bespoke Italian cabinetry upgrade'],
      // Tower A, Floor 18 (Penthouse)
      ['A-PH01', bldA.rows[0].id, 18, 'penthouse', 4, 4.5, 3400, 480000, 'available', 'Crown jewel penthouse with private rooftop plunge pool and 360-degree vistas'],

      // Tower B, Floor 1
      ['B-101', bldB.rows[0].id, 1, '2_bedroom', 2, 2, 1200, 158000, 'available', 'Tower B podium level residential unit'],
      ['B-102', bldB.rows[0].id, 1, '3_bedroom', 3, 2, 1550, 210000, 'sold', 'Corner family residence'],
      ['B-103', bldB.rows[0].id, 1, '2_bedroom', 2, 2, 1180, 154000, 'reserved', 'Quiet landscaped courtyard view'],
      // Tower B, Floor 2
      ['B-201', bldB.rows[0].id, 2, '1_bedroom', 1, 1, 800, 132000, 'available', 'Efficient 1-bedroom with private balcony'],
      ['B-202', bldB.rows[0].id, 2, '2_bedroom', 2, 2, 1240, 168000, 'available', 'Spacious dual bathroom setup'],
      ['B-203', bldB.rows[0].id, 2, '3_bedroom', 3, 3, 1780, 250000, 'available', 'High-spec residence with automated smart climate controls']
    ];

    for (const [unitNum, bldId, floor, unitType, beds, baths, sqft, price, status, desc] of unitsData) {
      const propRes = await query(`
        INSERT INTO properties (
          tenant_id, ref_code, title, type, listing_type, price, location,
          address, bedrooms, bathrooms, floor, size_sqft, description,
          features, status, featured, published, agent_id, project_id,
          building_id, unit_number, unit_type, development_status,
          completion_date, is_project_unit
        ) VALUES (
          $1,
          $2,
          $3,
          'apartment',
          'sale',
          $4,
          'Bole Subcity, Addis Ababa',
          '100 Airport Road, Bole',
          $5,
          $6,
          $7,
          $8,
          $9,
          ARRAY['Central Air Conditioning', 'Floor-to-Ceiling Windows', 'Balcony', 'Built-in Wardrobes', 'Fiber Internet'],
          $10,
          $11,
          true,
          $12,
          $13,
          $14,
          $15,
          $16,
          'under_construction',
          '2027-06-30',
          true
        ) RETURNING id;
      `, [
        tenantId,
        `NH-${unitNum}`,
        `NATSTONE HEIGHTS Unit ${unitNum} (${unitType.replace('_', ' ').toUpperCase()})`,
        price,
        beds,
        baths,
        floor,
        sqft,
        desc,
        status,
        status === 'available',
        leadAgentId,
        proj1Id,
        bldId,
        unitNum,
        unitType
      ]);

      const unitPropId = propRes.rows[0].id;

      // If reserved, create reservation record
      if (status === 'reserved') {
        await query(`
          INSERT INTO unit_reservations (
            tenant_id, project_id, property_id, agreed_price, reservation_fee,
            status, reservation_date, expires_at, notes
          ) VALUES (
            $1, $2, $3, $4, 5000, 'reserved', CURRENT_DATE, CURRENT_DATE + INTERVAL '14 days',
            'Prospective buyer holding deposit received. Awaiting contract signing.'
          );
        `, [tenantId, proj1Id, unitPropId, price]);
      }
    }

    // Seed a project review
    await query(`
      INSERT INTO reviews (
        reviewer_name, reviewer_email, reviewer_type, rating, comment,
        target_type, target_id, target_title, status, featured, verified, tenant_id
      ) VALUES (
        'Henok Tadesse', 'henok.t@investors.et', 'investor', 5,
        'Investing in NATSTONE HEIGHTS during pre-construction was one of the most transparent experiences we have had in Addis Ababa. The milestone tracking and construction updates are impeccably reported.',
        'project', $1, 'NATSTONE HEIGHTS Luxury Residences', 'approved', true, true, $2
      );
    `, [proj1Id, tenantId]);

    // Project 2: THE PALMS WATERFRONT VILLAS
    await query(`
      INSERT INTO development_projects (
        tenant_id, name, slug, description, project_type, status, developer,
        location, address, latitude, longitude, total_area, total_buildings,
        total_units, construction_progress, start_date, expected_completion_date,
        starting_price, currency, featured, published, lead_agent_id,
        amenities, cover_image
      ) VALUES (
        $1,
        'The Palms Waterfront Villas & Residences',
        'the-palms-waterfront',
        'An ultra-exclusive coastal gated enclave featuring 32 custom-crafted waterfront villas with private private berths, bespoke infinity pools, smart biometric security, and private club privileges.',
        'villa_development',
        'pre_launch',
        'NATSTONE Luxury Developments',
        'Mirpur Waterfront, Dhaka',
        'Plot 12, Waterfront Avenue',
        23.8103,
        90.4125,
        120000.00,
        32,
        32,
        18,
        '2026-01-15',
        '2028-12-31',
        650000.00,
        'USD',
        true,
        true,
        $2,
        ARRAY['Private Boat Dock', 'Infinity Lagoon Pools', 'Clubhouse & Tennis Courts', 'Lush Tropical Landscaping', 'Smart Home Integration', 'Private Beach Access'],
        'https://images.unsplash.com/photo-1613977257363-707ba9348227?auto=format&fit=crop&w=1200&q=80'
      );
    `, [tenantId, leadAgentId]);

    console.log('✓ Seeded NATSTONE HEIGHTS & The Palms Waterfront Villas with phases, buildings, units & updates.');
  }

  console.log('🎉 Development Projects & Construction Lifecycle Migration complete!');
}

// Allow standalone execution: `node src/scripts/migrate-development-projects.js`
if (process.argv[1]?.endsWith('migrate-development-projects.js')) {
  runDevelopmentProjectsMigration()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
