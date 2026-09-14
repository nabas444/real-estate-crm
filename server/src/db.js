import pg from 'pg';
import config from './config.js';

const { Pool } = pg;

export const pool = new Pool(config.db);

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err);
});

/**
 * Run a parameterised query. Returns the pg result.
 *   const { rows } = await query('SELECT * FROM users WHERE id = $1', [id]);
 */
export function query(text, params) {
  return pool.query(text, params);
}

/** Convenience: return the first row (or null). */
export async function one(text, params) {
  const { rows } = await pool.query(text, params);
  return rows[0] || null;
}

/** Convenience: return all rows. */
export async function many(text, params) {
  const { rows } = await pool.query(text, params);
  return rows;
}

/**
 * Run a set of statements inside a transaction.
 *   await withTransaction(async (client) => { ... });
 */
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
