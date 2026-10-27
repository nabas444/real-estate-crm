import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { query, pool } from '../../db.js';
import config from '../../config.js';
import { logger } from '../../util/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKUPS_DIR = path.resolve(__dirname, '../../backups');

export async function createDatabaseBackup(options = {}) {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupName = `backup_${config.database?.database || 'real_estate_crm'}_${timestamp}`;
  const outDir = options.outputDir || BACKUPS_DIR;

  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  const dumpPath = path.join(outDir, `${backupName}.json`);
  const checksumPath = path.join(outDir, `${backupName}.sha256`);

  logger.info(`[Backup] Starting database snapshot to: ${dumpPath}`);

  // Fetch all user tables in public schema
  const tableRes = await query(`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
      AND table_type = 'BASE TABLE'
    ORDER BY table_name ASC
  `);

  const tables = tableRes.rows.map(r => r.table_name);
  const dumpData = {
    metadata: {
      version: '1.0.0',
      database: config.database?.database || 'real_estate_crm',
      createdAt: new Date().toISOString(),
      tableCount: tables.length
    },
    tables: {}
  };

  for (const table of tables) {
    try {
      const rowsRes = await query(`SELECT * FROM "${table}"`);
      dumpData.tables[table] = rowsRes.rows;
    } catch (err) {
      logger.warn(`[Backup] Warning reading table ${table}: ${err.message}`);
      dumpData.tables[table] = [];
    }
  }

  const content = JSON.stringify(dumpData, null, 2);
  fs.writeFileSync(dumpPath, content, 'utf8');

  // Compute cryptographic SHA-256 checksum for backup integrity verification
  const hash = crypto.createHash('sha256').update(content).digest('hex');
  fs.writeFileSync(checksumPath, `${hash}  ${path.basename(dumpPath)}\n`, 'utf8');

  logger.info(`[Backup] ✅ Backup successfully created: ${dumpPath} (SHA256: ${hash})`);

  return {
    success: true,
    backupFile: dumpPath,
    checksumFile: checksumPath,
    checksum: hash,
    tables: tables.length,
    timestamp
  };
}

if (process.argv[1]?.endsWith('backup.js')) {
  createDatabaseBackup()
    .then((result) => {
      console.log('Backup completed:', result);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Backup failed:', err);
      process.exit(1);
    });
}
