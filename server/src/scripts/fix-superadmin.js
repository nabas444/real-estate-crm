import bcrypt from 'bcryptjs';
import pg from 'pg';
import config from '../config.js';

const { Client } = pg;

async function fix() {
  const hash = await bcrypt.hash('admin123', 10);
  const client = new Client(config.db);
  await client.connect();

  const res = await client.query(
    "UPDATE users SET password_hash = $1, failed_login_attempts = 0, locked_until = NULL, active = true, token_version = 1 WHERE lower(email) = 'superadmin@natstonehomes.com' RETURNING id, name, email, role, active, token_version",
    [hash]
  );
  console.log('Updated superadmin:', res.rows);

  await client.query(
    "UPDATE users SET password_hash = $1, failed_login_attempts = 0, locked_until = NULL, active = true, token_version = 1 WHERE lower(email) = 'admin@crm.test'",
    [hash]
  );

  await client.end();
  console.log('Database updated successfully');
  process.exit(0);
}

fix().catch(err => {
  console.error(err);
  process.exit(1);
});
