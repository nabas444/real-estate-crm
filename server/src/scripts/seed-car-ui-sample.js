import { pool } from '../db.js';

async function main() {
  const agencyId = 1;

  // 1. Check existing vehicle makes
  const makesRes = await pool.query('SELECT id, name FROM vehicle_makes ORDER BY name ASC');
  console.log('Makes in DB:', makesRes.rows.map(m => m.name));

  // Ensure makes exist: Volkswagen, Audi, Nissan, Honda, Mercedes-Benz, Hyundai, Bugatti, Jaguar, Ferrari, Toyota, Chevrolet
  const desiredMakes = [
    'Volkswagen', 'Audi', 'Nissan', 'Honda', 'Mercedes-Benz', 
    'Hyundai', 'Bugatti', 'Jaguar', 'Ferrari', 'Toyota', 'Chevrolet', 'Aston Martin'
  ];

  const makeMap = {};
  for (const m of makesRes.rows) {
    makeMap[m.name.toLowerCase()] = m.id;
  }

  for (const name of desiredMakes) {
    const key = name.toLowerCase();
    if (!makeMap[key]) {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const ins = await pool.query(
        'INSERT INTO vehicle_makes (name, slug) VALUES ($1, $2) RETURNING id',
        [name, slug]
      );
      makeMap[key] = ins.rows[0].id;
      console.log(`Created make: ${name} (id: ${ins.rows[0].id})`);
    }
  }

  // 2. Check models
  const desiredVehicles = [
    { make: 'Volkswagen', model: 'GTR', year: 2024, body_type: 'sedan', price: 45, fuel: 'petrol', trans: 'manual', engine: 2300, featured: true },
    { make: 'Audi', model: 'S8', year: 2024, body_type: 'sedan', price: 45, fuel: 'petrol', trans: 'manual', engine: 2300, featured: true },
    { make: 'Nissan', model: 'Skyline', year: 2023, body_type: 'sedan', price: 45, fuel: 'petrol', trans: 'manual', engine: 2300, featured: true },
    { make: 'Honda', model: 'RZ', year: 2024, body_type: 'coupe', price: 45, fuel: 'petrol', trans: 'manual', engine: 2300, featured: true },
    { make: 'Mercedes-Benz', model: 'GTR3', year: 2024, body_type: 'coupe', price: 45, fuel: 'petrol', trans: 'manual', engine: 2300, featured: true },
    { make: 'Hyundai', model: 'Z5', year: 2024, body_type: 'sedan', price: 45, fuel: 'petrol', trans: 'manual', engine: 2300, featured: true },
    { make: 'Audi', model: 'R8', year: 2024, body_type: 'coupe', price: 65, fuel: 'petrol', trans: 'automatic', engine: 5200, featured: true },
    { make: 'Bugatti', model: 'GTR', year: 2024, body_type: 'coupe', price: 120, fuel: 'petrol', trans: 'automatic', engine: 8000, featured: true },
    { make: 'Jaguar', model: 'GTR', year: 2023, body_type: 'coupe', price: 55, fuel: 'petrol', trans: 'automatic', engine: 3000, featured: true },
    { make: 'Toyota', model: 'Land Cruiser V8', year: 2024, body_type: 'suv', price: 75, fuel: 'petrol', trans: 'automatic', engine: 3500, featured: true },
  ];

  for (const v of desiredVehicles) {
    const makeId = makeMap[v.make.toLowerCase()];
    // Check or insert model
    const mRes = await pool.query(
      'SELECT id FROM vehicle_models WHERE make_id = $1 AND LOWER(name) = $2',
      [makeId, v.model.toLowerCase()]
    );
    let modelId;
    if (mRes.rows.length === 0) {
      const slug = `${v.make}-${v.model}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const insM = await pool.query(
        'INSERT INTO vehicle_models (make_id, name, slug) VALUES ($1, $2, $3) RETURNING id',
        [makeId, v.model, slug]
      );
      modelId = insM.rows[0].id;
    } else {
      modelId = mRes.rows[0].id;
    }

    // Check if vehicle already exists
    const vRes = await pool.query(
      'SELECT id FROM vehicles WHERE make_id = $1 AND model_id = $2 AND year = $3',
      [makeId, modelId, v.year]
    );

    if (vRes.rows.length === 0) {
      const stockNo = `ROYAL-${Math.floor(1000 + Math.random() * 9000)}`;
      const slug = `${v.make}-${v.model}-${stockNo}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      await pool.query(`
        INSERT INTO vehicles (
          tenant_id, stock_no, slug, make_id, model_id, year, trim, body_type,
          condition, status, published, featured, price, currency, fuel_type,
          transmission, engine_cc, location, seats, doors
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8,
          'new', 'available', true, $9, $10, 'USD', $11,
          $12, $13, 'Bole Showroom, Addis Ababa', 4, 4
        )
      `, [
        agencyId, stockNo, slug, makeId, modelId, v.year, v.model, v.body_type,
        v.featured, v.price, v.fuel, v.trans, v.engine
      ]);
      console.log(`Inserted vehicle: ${v.make} ${v.model}`);
    } else {
      // Make sure published = true and status = 'available' and tenant_id = 1
      await pool.query(
        'UPDATE vehicles SET published = true, status = $1, tenant_id = $2 WHERE id = $3',
        ['available', agencyId, vRes.rows[0].id]
      );
    }
  }

  console.log('Sample luxury vehicles seeded and verified successfully!');
  await pool.end();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
