import { pool } from '../db.js';

async function main() {
  const agencyId = 1;

  // Clear existing photo files for vehicles to ensure a clean slate
  await pool.query("DELETE FROM files WHERE entity_type = 'vehicle'");

  const vehicles = await pool.query(`
    SELECT v.id, m.name as make_name, mo.name as model_name
    FROM vehicles v
    LEFT JOIN vehicle_makes m ON m.id = v.make_id
    LEFT JOIN vehicle_models mo ON mo.id = v.model_id
  `);

  console.log(`Found ${vehicles.rows.length} vehicles to link images to.`);

  for (const veh of vehicles.rows) {
    const make = (veh.make_name || '').toLowerCase();
    const model = (veh.model_name || '').toLowerCase();

    let primaryPhoto = '/cars/car-mercedes-gtr.jpg';
    if (make.includes('volkswagen')) primaryPhoto = '/cars/car-vw-gtr.jpg';
    else if (make.includes('audi') && model.includes('r8')) primaryPhoto = '/cars/car-audi-r8.jpg';
    else if (make.includes('audi')) primaryPhoto = '/cars/car-audi-s8.jpg';
    else if (make.includes('nissan')) primaryPhoto = '/cars/car-nissan-skyline.jpg';
    else if (make.includes('honda')) primaryPhoto = '/cars/car-honda-rz.jpg';
    else if (make.includes('mercedes')) primaryPhoto = '/cars/car-mercedes-gtr.jpg';
    else if (make.includes('hyundai')) primaryPhoto = '/cars/car-hyundai-z5.jpg';
    else if (make.includes('bugatti')) primaryPhoto = '/cars/car-bugatti-gtr.jpg';
    else if (make.includes('jaguar')) primaryPhoto = '/cars/car-jaguar-gtr.jpg';
    else if (make.includes('toyota')) primaryPhoto = '/cars/car-toyota-lc.jpg';

    // Insert 4 photos per vehicle for gallery collage support
    const photos = [
      primaryPhoto,
      '/cars/detail-photo-2.jpg',
      '/cars/detail-photo-3.jpg',
      '/cars/detail-photo-4.jpg',
    ];

    for (let i = 0; i < photos.length; i++) {
      const fileName = `car-${veh.id}-${i}.jpg`;
      await pool.query(`
        INSERT INTO files (
          tenant_id, entity_type, entity_id, category, url, original_name, stored_name, sort_order
        ) VALUES (
          $1, 'vehicle', $2, 'photo', $3, $4, $4, $5
        )
      `, [agencyId, veh.id, photos[i], fileName, i]);
    }

    console.log(`Linked 4 photos to vehicle ${veh.id}: ${veh.make_name} ${veh.model_name}`);
  }

  console.log('All vehicles successfully linked to real car photos!');
  await pool.end();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
