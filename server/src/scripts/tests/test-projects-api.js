import jwt from 'jsonwebtoken';
import config from '../../config.js';
import { one } from '../../db.js';

(async () => {
  const admin = await one("SELECT id, email, role, tenant_id, token_version FROM users WHERE role = 'admin' AND tenant_id = 1 LIMIT 1");
  const token = jwt.sign(
    { sub: admin.id, role: admin.role, tenantId: admin.tenant_id, tv: admin.token_version, typ: 'staff' },
    config.jwtSecret,
    { expiresIn: '1h' }
  );

  const res = await fetch(`http://localhost:${config.port}/api/projects`, {
    headers: { Authorization: `Bearer ${token}` }
  });

  const data = await res.json();
  console.log('HTTP Status:', res.status);
  console.log('Projects count:', data.items?.length);
  if (data.items?.length > 0) {
    const p = data.items[0];
    console.log('First Project:', p.name, '| Status:', p.status, '| Units:', p.total_units, '| Starting price:', p.starting_price);
  }

  process.exit(res.status === 200 ? 0 : 1);
})().catch(e => {
  console.error('Error:', e);
  process.exit(1);
});
