import pg from 'pg';
import dotenv from 'dotenv';
dotenv.config();

const { Client } = pg;

async function checkLocal() {
  const client = new Client({
    host: process.env.PGHOST || '127.0.0.1',
    port: parseInt(process.env.PGPORT || '5432', 10),
    user: process.env.PGUSER || 'postgres',
    password: process.env.PGPASSWORD || 'postgres',
    database: process.env.PGDATABASE || 'real_estate_crm',
  });
  try {
    await client.connect();
    const res = await client.query('SELECT 1 as ok');
    await client.end();
    return { ok: true, type: 'local', database: process.env.PGDATABASE };
  } catch (err) {
    try { await client.end(); } catch {}
    return { ok: false, type: 'local', error: err.message };
  }
}

async function checkSupabase() {
  const dbUrl = process.env.DATABASE_URL?.trim();
  if (!dbUrl) return { ok: false, type: 'supabase', error: 'No DATABASE_URL set' };
  const client = new Client({
    connectionString: dbUrl,
    ssl: { rejectUnauthorized: false },
  });
  try {
    await client.connect();
    const res = await client.query('SELECT 1 as ok');
    await client.end();
    return { ok: true, type: 'supabase' };
  } catch (err) {
    try { await client.end(); } catch {}
    return { ok: false, type: 'supabase', error: err.message };
  }
}

(async () => {
  console.log('--- Testing PostgreSQL Connections ---');
  const localRes = await checkLocal();
  console.log('Local Postgres:', localRes);

  const supabaseRes = await checkSupabase();
  console.log('Supabase Postgres:', supabaseRes);
  process.exit(0);
})();
