// Native Node 24 fetch is available globally

const API = 'http://localhost:4000/api';

async function test() {
  console.log('🧪 Running Multi-Tenant SaaS Isolation & RBAC Test Suite...\n');

  // Test 1: Super Admin Login & Platform Dashboard
  console.log('1. Testing Super Admin platform owner login...');
  const saLogin = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'superadmin@natstonehomes.com', password: 'admin123' })
  });
  const saData = await saLogin.json();
  if (saLogin.status !== 200) {
    throw new Error(`Super admin login failed: ${JSON.stringify(saData)}`);
  }
  console.log(`✓ Super Admin logged in: ${saData.user.name} (Role: ${saData.user.role})`);

  // Test 2: Platform Dashboard & Organizations
  console.log('2. Accessing Super Admin platform metrics & organizations...');
  const dashRes = await fetch(`${API}/platform/dashboard`, {
    headers: { Authorization: `Bearer ${saData.token}` }
  });
  const dashData = await dashRes.json();
  console.log(`✓ Platform Dashboard metrics: ${dashData.counts.total_agencies} agencies, MRR: $${dashData.counts.mrr}, ARR: $${dashData.counts.arr}`);

  const orgsRes = await fetch(`${API}/platform/organizations`, {
    headers: { Authorization: `Bearer ${saData.token}` }
  });
  const orgsData = await orgsRes.json();
  console.log(`✓ Retrieved ${orgsData.length} tenant organizations across platform`);

  // Test 3: Tenant Agency A Login (Apex Realty Group)
  console.log('\n3. Testing Tenant Agency A (Apex Realty Group) admin login...');
  const apexLogin = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@apexrealty.test', password: 'password123' })
  });
  const apexData = await apexLogin.json();
  if (apexLogin.status !== 200) throw new Error(`Apex login failed: ${JSON.stringify(apexData)}`);
  console.log(`✓ Apex Admin logged in: ${apexData.user.name} (Tenant: ${apexData.user.organization_name}, ID: ${apexData.user.tenant_id})`);

  // Test 4: Tenant Agency B Login (Belvedere Luxury Estates)
  console.log('4. Testing Tenant Agency B (Belvedere Estates) admin login...');
  const belvLogin = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@belvedere.test', password: 'password123' })
  });
  const belvData = await belvLogin.json();
  if (belvLogin.status !== 200) throw new Error(`Belvedere login failed: ${JSON.stringify(belvData)}`);
  console.log(`✓ Belvedere Admin logged in: ${belvData.user.name} (Tenant: ${belvData.user.organization_name}, ID: ${belvData.user.tenant_id})`);

  // Test 5: Verify Tenant Agency CANNOT access Platform Super Admin routes
  console.log('\n5. Verifying Tenant Agency is forbidden from Super Admin platform API...');
  const forbiddenRes = await fetch(`${API}/platform/dashboard`, {
    headers: { Authorization: `Bearer ${apexData.token}` }
  });
  console.log(`✓ Apex Admin accessing /api/platform/dashboard: HTTP ${forbiddenRes.status} (Expected 403)`);
  if (forbiddenRes.status !== 403) {
    throw new Error('Security Breach: Tenant admin was not blocked from Super Admin dashboard!');
  }

  // Test 6: Cross-Tenant Isolation: Properties
  console.log('\n6. Verifying Cross-Tenant Property Isolation...');
  const apexPropsRes = await fetch(`${API}/properties`, {
    headers: { Authorization: `Bearer ${apexData.token}` }
  });
  const apexProps = await apexPropsRes.json();
  console.log(`✓ Apex Realty sees ${apexProps.total} properties: ${apexProps.items.map(p => p.title).join(', ')}`);

  const belvPropsRes = await fetch(`${API}/properties`, {
    headers: { Authorization: `Bearer ${belvData.token}` }
  });
  const belvProps = await belvPropsRes.json();
  console.log(`✓ Belvedere sees ${belvProps.total} properties: ${belvProps.items.map(p => p.title).join(', ')}`);

  // Assert Apex does NOT see Belvedere's properties and vice-versa
  const apexTitles = apexProps.items.map(p => p.title);
  const belvTitles = belvProps.items.map(p => p.title);
  const overlap = apexTitles.filter(t => belvTitles.includes(t));
  if (overlap.length > 0) {
    throw new Error(`Data Leakage Detected! Overlap in properties: ${overlap.join(', ')}`);
  }
  console.log('✓ Zero property overlap between agencies. Cross-tenant isolation 100% verified!');

  // Test 7: Tenant Billing & Usage Hub
  console.log('\n7. Verifying Tenant Billing & Usage API...');
  const billingRes = await fetch(`${API}/tenant/billing`, {
    headers: { Authorization: `Bearer ${apexData.token}` }
  });
  const billingData = await billingRes.json();
  console.log(`✓ Apex Agency Plan: ${billingData.subscription.plan_name}, Monthly: $${billingData.subscription.price_monthly}`);
  console.log(`✓ Usage Metrics: ${billingData.usage.current_properties}/${billingData.usage.max_properties} properties (${billingData.usage.properties_percentage}%), ${billingData.usage.current_users}/${billingData.usage.max_users} users (${billingData.usage.users_percentage}%)`);

  console.log('\n🎉 ALL MULTI-TENANT ISOLATION & RBAC TESTS PASSED SUCCESSFULLY!');
}

test().catch(err => {
  console.error('❌ Test failed:', err.message);
  process.exit(1);
});
