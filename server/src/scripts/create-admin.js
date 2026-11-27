import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { query, pool } from '../db.js';
import { KNOWN_DEFAULT_PASSWORDS } from '../util/credentialGuard.js';

dotenv.config();

async function createAdmin() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const name = (process.env.ADMIN_NAME || 'System Administrator').trim();

  if (!email || !email.includes('@')) {
    console.error('❌ Error: ADMIN_EMAIL is required and must be a valid email address.');
    process.exit(1);
  }

  if (!password) {
    console.error('❌ Error: ADMIN_PASSWORD is required.');
    process.exit(1);
  }

  if (password.length < 12) {
    console.error(`❌ Error: ADMIN_PASSWORD is too short (${password.length} chars). Must be at least 12 characters.`);
    process.exit(1);
  }

  if (KNOWN_DEFAULT_PASSWORDS.includes(password.toLowerCase().trim())) {
    console.error('❌ Error: ADMIN_PASSWORD matches a known weak or default password. Choose a strong, unique password.');
    process.exit(1);
  }

  try {
    const saltRounds = 12;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    const result = await query(
      `INSERT INTO users (name, email, password_hash, role, tenant_id, active, permissions)
       VALUES ($1, $2, $3, 'super_admin', NULL, true, ARRAY['*'])
       ON CONFLICT (email) DO NOTHING
       RETURNING id`,
      [name, email, passwordHash]
    );

    if (result.rows.length === 0) {
      console.log(`ℹ️ Admin user with email "${email}" already exists. No changes made.`);
    } else {
      console.log(`✅ Admin user successfully created with email "${email}" (User ID: ${result.rows[0].id}).`);
    }
  } catch (err) {
    console.error('❌ Error creating admin user:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

createAdmin();
