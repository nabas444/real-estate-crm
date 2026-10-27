// Multi-Tenant SaaS Isolation & RBAC Test Suite

const API = 'http://localhost:4001/api';

export async function runIsolationTests() {
  const logs = [];
  const log = (...args) => {
    console.log(...args);
    logs.push(args.join(' '));
  };

  log('🧪 Running Comprehensive Multi-Tenant SaaS Isolation & RBAC Test Suite...\n');

  // Test 1: Super Admin Login & Platform Dashboard
  log('1. Testing Super Admin platform owner login...');
  const saLogin = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'superadmin@natstonehomes.com', password: 'admin123' })
  });
  const saData = await saLogin.json();
  if (saLogin.status !== 200) {
    throw new Error(`Super admin login failed: ${JSON.stringify(saData)}`);
  }
  log(`✓ Super Admin logged in: ${saData.user.name} (Role: ${saData.user.role})`);

  // Test 2: Platform Dashboard & Organizations
  log('2. Accessing Super Admin platform metrics & organizations...');
  const dashRes = await fetch(`${API}/platform/dashboard`, {
    headers: { Authorization: `Bearer ${saData.token}` }
  });
  const dashData = await dashRes.json();
  log(`✓ Platform Dashboard metrics: ${dashData.counts.total_agencies} agencies, MRR: $${dashData.counts.mrr}, ARR: $${dashData.counts.arr}`);

  const orgsRes = await fetch(`${API}/platform/organizations`, {
    headers: { Authorization: `Bearer ${saData.token}` }
  });
  const orgsData = await orgsRes.json();
  log(`✓ Retrieved ${orgsData.length} tenant organizations across platform`);

  // Test 3: Tenant Agency A Login (Apex Realty Group)
  log('\n3. Testing Tenant Agency A (Apex Realty Group) admin login...');
  const apexLogin = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@apexrealty.test', password: 'password123' })
  });
  const apexData = await apexLogin.json();
  if (apexLogin.status !== 200) throw new Error(`Apex login failed: ${JSON.stringify(apexData)}`);
  log(`✓ Apex Admin logged in: ${apexData.user.name} (Tenant: ${apexData.user.organization_name}, ID: ${apexData.user.tenant_id})`);

  // Test 4: Tenant Agency B Login (Belvedere Luxury Estates)
  log('4. Testing Tenant Agency B (Belvedere Estates) admin login...');
  const belvLogin = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@belvedere.test', password: 'password123' })
  });
  const belvData = await belvLogin.json();
  if (belvLogin.status !== 200) throw new Error(`Belvedere login failed: ${JSON.stringify(belvData)}`);
  log(`✓ Belvedere Admin logged in: ${belvData.user.name} (Tenant: ${belvData.user.organization_name}, ID: ${belvData.user.tenant_id})`);

  // Test 5: Verify Tenant Agency CANNOT access Platform Super Admin routes
  log('\n5. Verifying Tenant Agency is forbidden from Super Admin platform API...');
  const forbiddenRes = await fetch(`${API}/platform/dashboard`, {
    headers: { Authorization: `Bearer ${apexData.token}` }
  });
  log(`✓ Apex Admin accessing /api/platform/dashboard: HTTP ${forbiddenRes.status} (Expected 403)`);
  if (forbiddenRes.status !== 403) {
    throw new Error('Security Breach: Tenant admin was not blocked from Super Admin dashboard!');
  }

  // Test 6: Cross-Tenant Isolation: Properties
  log('\n6. Verifying Cross-Tenant Property Isolation...');
  const apexPropsRes = await fetch(`${API}/properties`, {
    headers: { Authorization: `Bearer ${apexData.token}` }
  });
  const apexProps = await apexPropsRes.json();
  log(`✓ Apex Realty sees ${apexProps.total} properties: ${apexProps.items.map(p => p.title).join(', ')}`);

  const belvPropsRes = await fetch(`${API}/properties`, {
    headers: { Authorization: `Bearer ${belvData.token}` }
  });
  const belvProps = await belvPropsRes.json();
  log(`✓ Belvedere sees ${belvProps.total} properties: ${belvProps.items.map(p => p.title).join(', ')}`);

  const apexTitles = apexProps.items.map(p => p.title);
  const belvTitles = belvProps.items.map(p => p.title);
  const overlap = apexTitles.filter(t => belvTitles.includes(t));
  if (overlap.length > 0) {
    throw new Error(`Data Leakage Detected! Overlap in properties: ${overlap.join(', ')}`);
  }
  log('✓ Zero property overlap between agencies. Cross-tenant isolation 100% verified!');

  // Test 7: Tenant Settings Isolation (Phase 1)
  log('\n7. Verifying Tenant Settings Isolation (Phase 1)...');
  const customTagline = `Apex Tagline ${Date.now()}`;
  const putSetRes = await fetch(`${API}/settings/branding`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${apexData.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ tagline: customTagline, primaryColor: '#ff0055' })
  });
  if (putSetRes.status !== 200) {
    throw new Error(`Apex settings update failed: ${putSetRes.status}`);
  }
  log('✓ Apex updated its custom branding settings');

  // Verify Belvedere does NOT see Apex's custom tagline
  const belvSetRes = await fetch(`${API}/settings`, {
    headers: { Authorization: `Bearer ${belvData.token}` }
  });
  const belvSettings = await belvSetRes.json();
  if (belvSettings.branding?.tagline === customTagline) {
    throw new Error('Data Leakage Detected! Belvedere sees Apex custom branding setting!');
  }
  log('✓ Belvedere settings do not leak Apex custom branding (Isolation verified)');

  // Test 8: Public Agency Marketplace & Per-Agency Public Pages (Phase 2)
  log('\n8. Testing Public Agency Directory & Agency Public Pages (Phase 2)...');
  const agenciesRes = await fetch(`${API}/public/agencies`);
  const agenciesData = await agenciesRes.json();
  log(`✓ Public agencies directory returned ${agenciesData.items?.length} active agencies`);
  if (!agenciesData.items || agenciesData.items.length === 0) {
    throw new Error('Public agencies directory returned empty list');
  }

  const apexSlug = apexData.user.organization_slug || 'apex-realty';
  const agencyPageRes = await fetch(`${API}/public/agencies/${apexSlug}`);
  const agencyPageData = await agencyPageRes.json();
  if (agencyPageRes.status !== 200) {
    throw new Error(`Agency public page failed for ${apexSlug}: ${agencyPageRes.status}`);
  }
  log(`✓ Retrieved public page for agency "${agencyPageData.agency.name}" (${agencyPageData.agency.slug})`);

  // Filter listings by agency
  const apexPubPropsRes = await fetch(`${API}/public/properties?agency=${apexSlug}`);
  const apexPubProps = await apexPubPropsRes.json();
  log(`✓ Public properties filtered for agency "${apexSlug}": ${apexPubProps.items?.length} items`);

  // Test 9: Agency Self-Registration Application (Phase 3)
  log('\n9. Testing Agency Self-Registration Application (Phase 3)...');
  const testApplyEmail = `applicant_${Date.now()}@testagency.com`;
  const applyRes = await fetch(`${API}/public/agencies/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      agency_name: `Horizon Realty ${Date.now()}`,
      admin_email: testApplyEmail,
      admin_password: 'password123',
      city: 'Metropolis',
      notes: 'Applying for multi-tenant brokerage workspace'
    })
  });
  const applyData = await applyRes.json();
  if (applyRes.status !== 201) {
    throw new Error(`Agency self-apply failed: ${JSON.stringify(applyData)}`);
  }
  log(`✓ Self-service agency registration created prospect: "${applyData.agency.name}" (Status: ${applyData.agency.status})`);

  // Super Admin approves the prospect agency
  const approveRes = await fetch(`${API}/platform/organizations/${applyData.agency.id}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${saData.token}` }
  });
  const approveData = await approveRes.json();
  if (approveRes.status !== 200) {
    throw new Error(`Agency approval failed: ${JSON.stringify(approveData)}`);
  }
  log(`✓ Super Admin approved prospect agency -> Active status: ${approveData.organization?.status}`);

  // Test 10: Featured Placement Monetization (Phase 5)
  log('\n10. Testing Featured Placement Monetization (Phase 5)...');
  const featRes = await fetch(`${API}/platform/featured`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${saData.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      target_type: 'organization',
      target_id: apexData.user.tenant_id,
      duration_days: 14,
      amount: 99.00
    })
  });
  const featData = await featRes.json();
  if (featRes.status !== 201) {
    throw new Error(`Featured placement failed: ${JSON.stringify(featData)}`);
  }
  log(`✓ Super Admin granted featured placement #${featData.id} to Apex Realty (ends: ${featData.ends_at})`);

  // Test 11: Dynamic XML Sitemap for SEO (Phase 7)
  log('\n11. Testing Dynamic XML Sitemap for SEO (Phase 7)...');
  const sitemapRes = await fetch(`${API}/public/sitemap.xml`);
  const sitemapText = await sitemapRes.text();
  if (sitemapRes.status !== 200 || !sitemapText.includes('<urlset')) {
    throw new Error('Sitemap endpoint failed or did not return valid XML');
  }
  log(`✓ Sitemap XML returned successfully (${sitemapText.length} bytes, contains <urlset>)`);

  log('\n🎉 ALL MULTI-TENANT ISOLATION, MARKETPLACE, AND SAAS TESTS PASSED SUCCESSFULLY!');
  return { ok: true, logs };
}

if (process.argv[1]?.includes('test-multi-tenant-isolation.js')) {
  runIsolationTests().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
