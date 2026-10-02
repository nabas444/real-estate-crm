import { many } from '../db.js';

async function main() {
  const subCols = await many("SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'tenant_subscriptions' ORDER BY ordinal_position");
  console.log('tenant_subscriptions columns:', subCols.map(c => c.column_name));

  const orgCols = await many("SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'organizations' ORDER BY ordinal_position");
  console.log('organizations columns:', orgCols.map(c => c.column_name));

  const tables = await many("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name");
  console.log('tables:', tables.map(t => t.table_name));

  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
