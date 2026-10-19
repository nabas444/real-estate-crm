import 'dotenv/config';
import { pool } from '../src/db.js';

async function main() {
  const existing = await pool.query("SELECT * FROM plans WHERE code = 'custom'");
  if (existing.rows.length > 0) {
    console.log('Custom plan already exists:', existing.rows[0].id);
    process.exit(0);
  }

  const insertQuery = `
    INSERT INTO plans (
      name,
      code,
      description,
      base_price,
      price_monthly,
      price_annual,
      billing_cycle,
      commission_rate,
      user_limit,
      max_users,
      property_limit,
      max_properties,
      lead_limit,
      storage_gb,
      features,
      active,
      is_active,
      audience,
      display_order
    ) VALUES (
      'Custom Enterprise Plan',
      'custom',
      'Tailored enterprise infrastructure for large developers, multinational brokerages, and institutional portfolios.',
      0,
      0,
      0,
      'custom',
      0.00,
      9999,
      9999,
      99999,
      99999,
      100000,
      500,
      $1::jsonb,
      true,
      true,
      'agency',
      4
    ) RETURNING *;
  `;

  const features = JSON.stringify([
    'custom.branding',
    'api.access',
    'dedicated.support',
    'rbac.custom',
    'custom.sla',
    'custom.negotiable'
  ]);

  const res = await pool.query(insertQuery, [features]);
  console.log('Successfully created Custom Enterprise Plan:', res.rows[0]);
  process.exit(0);
}

main().catch(err => {
  console.error('Error seeding custom plan:', err);
  process.exit(1);
});
