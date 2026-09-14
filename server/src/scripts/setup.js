/**
 * Creates the target database if it does not exist, then applies schema.sql.
 * Usage:  npm run db:setup
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import config from '../config.js';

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

async function applySchema() {
  const client = new Client(config.db);
  await client.connect();
  const sql = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');
  await client.query(sql);
  await client.end();
  console.log('✓ Schema applied (tables created)');
}

(async () => {
  try {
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
