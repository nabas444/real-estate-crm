/**
 * Creates the target database if it does not exist, then applies schema.sql.
 * Usage:  npm run db:setup
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import config from '../../config.js';

const { Client } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Resolve target database name whether DATABASE_URL or discrete vars are used.
function targetDbName() {
  if (config.db.connectionString) {
    const u = new URL(config.db.connectionString);
    return decodeURIComponent(u.pathname.replace(/^\//, '')) || 'real_estate_crm';
  }
  return config.db.database;
}

// Build a connection config pointing at the maintenance "postgres" database.
function adminConfig() {
  if (config.db.connectionString) {
    const u = new URL(config.db.connectionString);
    u.pathname = '/postgres';
    return { connectionString: u.toString() };
  }
  return { ...config.db, database: 'postgres' };
}

async function ensureDatabase() {
  const dbName = targetDbName();
  const admin = new Client(adminConfig());
  await admin.connect();
  const { rows } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (rows.length === 0) {
    // Identifier can't be parameterised; dbName comes from our own config.
    await admin.query(`CREATE DATABASE "${dbName}"`);
    console.log(`✓ Created database "${dbName}"`);
  } else {
    console.log(`• Database "${dbName}" already exists`);
  }
  await admin.end();
}

function checkEnvironmentSafety() {
  const isProductionEnv = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER || process.env.VERCEL || process.env.FLY_APP_NAME || process.env.AWS_EXECUTION_ENV || process.env.IS_PRODUCTION);

  let host = config.db.host;
  if (config.db.connectionString) {
    try {
      const u = new URL(config.db.connectionString);
      host = u.hostname;
    } catch (_) {}
  }

  const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  const hasForceFlag = process.argv.includes('--force-destructive-setup');

  if (isProductionEnv || (!isLocalHost && !hasForceFlag)) {
    console.error('\n🚨 FATAL REFUSAL: Dangerous database setup/reset prevented!');
    console.error(`- NODE_ENV: "${process.env.NODE_ENV}"`);
    console.error(`- Target DB host: "${host}"`);
    console.error('Executing schema setup drops and recreates all tables, destroying all data.');
    console.error('If this is intentionally a remote or staging database wipe, you must explicitly pass: --force-destructive-setup\n');
    process.exit(1);
  }
}

async function applySchema() {
  const client = new Client(config.db);
  await client.connect();
  // Authorize session to execute guarded DROP TABLE in development
  await client.query("SET app.allow_destructive_schema_reset = 'true';");
  const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'schema.sql'), 'utf8');
  await client.query(sql);
  await client.end();
  console.log('✓ Schema applied (tables created)');
}

(async () => {
  try {
    checkEnvironmentSafety();
    await ensureDatabase();
    await applySchema();
    console.log('\nDatabase setup complete. Next run:  npm run db:seed');
    process.exit(0);
  } catch (err) {
    console.error('\n✗ Database setup failed:\n', err.message);
    console.error('\nCheck that PostgreSQL is running and the credentials in server/.env are correct.');
    process.exit(1);
  }
})();
