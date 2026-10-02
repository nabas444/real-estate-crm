import { many } from '../../../../real estate crm/server/src/db.js';

async function main() {
  const orgs = await many(`
    SELECT o.id, o.name, o.slug, o.account_type, o.status, p.code as plan_code, p.name as plan_name
    FROM organizations o
    LEFT JOIN tenant_subscriptions ts ON ts.tenant_id = o.id
    LEFT JOIN plans p ON p.id = ts.plan_id
  `);
  console.log('--- ORGANIZATIONS ---');
  console.log(JSON.stringify(orgs, null, 2));

  const users = await many(`
    SELECT u.id, u.name, u.email, u.role, u.tenant_id, o.slug as org_slug
    FROM users u
    LEFT JOIN organizations o ON o.id = u.tenant_id
    LIMIT 20
  `);
  console.log('--- USERS ---');
  console.log(JSON.stringify(users, null, 2));
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
