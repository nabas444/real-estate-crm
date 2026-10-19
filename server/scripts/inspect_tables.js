import 'dotenv/config';
import { pool } from '../src/db.js';

async function main() {
  const cols = await pool.query(
    "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'featured_placements' ORDER BY ordinal_position"
  );
  console.log('featured_placements columns:', cols.rows);

  const rows = await pool.query("SELECT * FROM featured_placements LIMIT 10");
  console.log('featured_placements rows:', rows.rows);

  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
