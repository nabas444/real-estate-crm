import bcrypt from 'bcryptjs';
import { many } from '../db.js';

const KNOWN_DEMO_EMAILS = [
  'superadmin@natstonehomes.com',
  'admin@crm.test',
  'admin@natstone.com',
  'john@crm.test',
  'agent@crm.test',
  'accountant@crm.test',
  'manager@crm.test'
];

const KNOWN_DEFAULT_PASSWORDS = [
  'admin123',
  'password123',
  '1234567890',
  'password',
  'superadmin'
];

/**
 * Startup integrity check: In production, verify that no account (especially super_admin
 * or admin) is active with known default or demo passwords.
 */
export async function verifyProductionCredentials() {
  if (process.env.NODE_ENV !== 'production') return;

  try {
    const rows = await many(
      `SELECT id, email, password_hash, role
       FROM users
       WHERE lower(email) = ANY($1) AND active = true`,
      [KNOWN_DEMO_EMAILS]
    );

    for (const user of rows) {
      for (const defaultPw of KNOWN_DEFAULT_PASSWORDS) {
        const isMatch = await bcrypt.compare(defaultPw, user.password_hash);
        if (isMatch) {
          console.error(
            `\n🚨 FATAL STARTUP REFUSAL: Default credential detected in production!\n` +
            `User "${user.email}" (${user.role}) has a known default/demo password.\n` +
            `You must set a unique strong password before deploying to production.\n`
          );
          process.exit(1);
        }
      }
    }
  } catch (err) {
    console.error('Error during production credentials check:', err.message);
    throw err;
  }
}
