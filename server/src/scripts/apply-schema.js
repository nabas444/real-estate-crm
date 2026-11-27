import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import dotenv from 'dotenv';
import config from '../config.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function applySchema() {
  const { Pool } = pg;
  const pool = new Pool(config.db);

  try {
    // Check if 'organizations' table already exists
    const checkRes = await pool.query(`
      SELECT 1 
      FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_name = 'organizations'
      LIMIT 1
    `);

    if (checkRes.rows.length > 0) {
      console.log("ℹ️ Table 'organizations' already exists. Schema is already initialized. Exiting without changes.");
      await pool.end();
      process.exit(0);
    }

    const schemaPath = path.resolve(__dirname, '../schema.sql');
    if (!fs.existsSync(schemaPath)) {
      console.error(`❌ Error: Schema file not found at ${schemaPath}`);
      process.exit(1);
    }

    console.log(`📄 Applying database schema from ${schemaPath}...`);
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');

    await pool.query(schemaSql);
    console.log('✅ Database schema successfully applied.');
  } catch (err) {
    console.error('❌ Failed to apply database schema:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

applySchema();
