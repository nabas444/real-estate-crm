import http from 'http';

function makeRequest(options, postData = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (_) {
          resolve({ status: res.statusCode, data });
        }
      });
    });
    req.on('error', reject);
    if (postData) {
      req.write(typeof postData === 'string' ? postData : JSON.stringify(postData));
    }
    req.end();
  });
}

async function testStarterAccess() {
  console.log('=== TESTING STARTER PLAN API ACCESS (BELVEDERE ESTATES) ===');
  
  // 1. Login as Belvedere Admin (Starter Plan)
  const loginRes = await makeRequest({
    hostname: 'localhost',
    port: 4001,
    path: '/api/auth/login',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { email: 'admin@belvedere.test', password: 'password123' });

  let token = loginRes.data.token;
  if (!token) {
    // Try admin123
    const loginRes2 = await makeRequest({
      hostname: 'localhost',
      port: 4001,
      path: '/api/auth/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email: 'admin@belvedere.test', password: 'admin123' });
    token = loginRes2.data.token;
  }

  if (!token) {
    console.error('Failed to log in as Belvedere admin:', loginRes.data);
    process.exit(1);
  }
  console.log('✓ Successfully logged in as Belvedere Admin (Starter Plan)');

  const authHeaders = {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  };

  // 2. Direct hit to /api/finance/transactions (feature: finance.all, Starter has NO finance.all)
  const finRes = await makeRequest({
    hostname: 'localhost',
    port: 4001,
    path: '/api/finance/transactions',
    method: 'GET',
    headers: authHeaders
  });
  console.log(`[TEST 1] GET /api/finance/transactions (finance.all): Status = ${finRes.status}`, finRes.status === 200 ? '🚨 BYPASS! Allowed on Starter plan without finance.all!' : '✓ Blocked');

  // 3. Direct hit to /api/tenant/roles (feature: team.roles / rbac.custom, Starter has neither)
  const rolesRes = await makeRequest({
    hostname: 'localhost',
    port: 4001,
    path: '/api/tenant/roles',
    method: 'POST',
    headers: authHeaders
  }, { name: 'VIP Negotiator', permissions: ['properties:write'] });
  console.log(`[TEST 2] POST /api/tenant/roles (team.roles): Status = ${rolesRes.status}`, (rolesRes.status >= 200 && rolesRes.status < 300) ? '🚨 BYPASS! Custom role created on Starter plan without team.roles!' : '✓ Blocked');

  // 4. Direct hit to /api/settings/branding (feature: custom.branding, Starter has NO custom.branding)
  const brandRes = await makeRequest({
    hostname: 'localhost',
    port: 4001,
    path: '/api/settings/branding',
    method: 'PUT',
    headers: authHeaders
  }, { primary_color: '#ff0000', company_name: 'Hacked Branding' });
  console.log(`[TEST 3] PUT /api/settings/branding (custom.branding): Status = ${brandRes.status}`, (brandRes.status >= 200 && brandRes.status < 300) ? '🚨 BYPASS! Custom branding saved on Starter plan without custom.branding!' : '✓ Blocked');

  // 5. Direct hit to /api/reports/financial (feature: finance.all / reports.advanced)
  const repRes = await makeRequest({
    hostname: 'localhost',
    port: 4001,
    path: '/api/reports/financial',
    method: 'GET',
    headers: authHeaders
  });
  console.log(`[TEST 4] GET /api/reports/financial (reports.advanced / finance.all): Status = ${repRes.status}`, repRes.status === 200 ? '🚨 BYPASS! Allowed on Starter plan without reports.advanced!' : '✓ Blocked');

  // 6. Direct hit to /api/reports/sales
  const salesRes = await makeRequest({
    hostname: 'localhost',
    port: 4001,
    path: '/api/reports/sales',
    method: 'GET',
    headers: authHeaders
  });
  console.log(`[TEST 5] GET /api/reports/sales (reports.advanced): Status = ${salesRes.status}`, salesRes.status === 200 ? '🚨 BYPASS! Allowed on Starter plan without reports.advanced!' : '✓ Blocked');

  process.exit(0);
}

testStarterAccess().catch(err => {
  console.error(err);
  process.exit(1);
});
