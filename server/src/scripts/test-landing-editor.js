// Agency Landing-Page & Theme Editor End-to-End Test Suite
// Verifies:
// 1. Super Admin & Tenant logins
// 2. Cross-tenant upload tampering rejection (HTTP 403)
// 3. Authorized tenant asset upload
// 4. Independent tenant-scoped settings updates (hero, nav, theme, section toggles)
// 5. Tenant isolation on settings API
// 6. Public config resolution: Platform Flagship vs Tenant A vs Tenant B vs Unknown

const API = 'http://localhost:4001/api';

async function run() {
  console.log('🧪 Starting Agency Landing-Page & Theme Editor E2E Test Suite...\n');

  // 1. Authenticate users
  console.log('1. Authenticating test users...');
  const saRes = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'superadmin@natstonehomes.com', password: 'admin123' })
  });
  const saData = await saRes.json();
  if (saRes.status !== 200) throw new Error(`Super admin login failed: ${JSON.stringify(saData)}`);
  console.log(`  ✓ Super Admin logged in: ${saData.user.name}`);

  const apexRes = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@apexrealty.test', password: 'password123' })
  });
  const apexData = await apexRes.json();
  if (apexRes.status !== 200) throw new Error(`Apex login failed: ${JSON.stringify(apexData)}`);
  const apexTenantId = apexData.user.tenant_id;
  console.log(`  ✓ Apex Admin logged in (Tenant ID: ${apexTenantId})`);

  const belvRes = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@belvedere.test', password: 'password123' })
  });
  const belvData = await belvRes.json();
  if (belvRes.status !== 200) throw new Error(`Belvedere login failed: ${JSON.stringify(belvData)}`);
  const belvTenantId = belvData.user.tenant_id;
  console.log(`  ✓ Belvedere Admin logged in (Tenant ID: ${belvTenantId})`);

  // 2. Cross-Tenant Upload Security Check
  console.log('\n2. Testing Cross-Tenant Asset Upload Security...');
  const fakeFile = new Blob(['sample-fake-image-content'], { type: 'image/jpeg' });
  const maliciousFormData = new FormData();
  maliciousFormData.append('files', fakeFile, 'tampered-hero.jpg');
  maliciousFormData.append('entity_type', 'site_config');
  maliciousFormData.append('entity_id', String(belvTenantId)); // Apex Admin trying to upload to Belvedere's entity_id

  const tamperRes = await fetch(`${API}/files`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apexData.token}` },
    body: maliciousFormData
  });
  const tamperData = await tamperRes.json();
  if (tamperRes.status !== 403) {
    throw new Error(`Expected 403 Forbidden for cross-tenant upload, got ${tamperRes.status}: ${JSON.stringify(tamperData)}`);
  }
  console.log(`  ✓ Cross-tenant upload blocked correctly with HTTP 403: "${tamperData.error}"`);

  // Legitimate Tenant Upload
  console.log('  Testing authorized tenant site_config asset upload...');
  const legitFormData = new FormData();
  legitFormData.append('files', fakeFile, 'apex-hero-banner.jpg');
  legitFormData.append('entity_type', 'site_config');
  legitFormData.append('entity_id', String(apexTenantId));

  const legitRes = await fetch(`${API}/files`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apexData.token}` },
    body: legitFormData
  });
  const legitData = await legitRes.json();
  if (legitRes.status !== 200 && legitRes.status !== 201) {
    throw new Error(`Legitimate upload failed (${legitRes.status}): ${JSON.stringify(legitData)}`);
  }
  const uploadedUrl = legitData[0]?.url;
  console.log(`  ✓ Legitimate upload succeeded -> File URL: ${uploadedUrl}`);

  // 3. Saving Independent Tenant Settings
  console.log('\n3. Testing Tenant-Scoped Settings Upsert...');
  
  // Apex Realty updates Hero and Nav
  console.log('  Updating Apex Realty Group settings (hero & nav)...');
  const apexHeroPayload = {
    headline: 'Apex Luxury Living Addis',
    subheadline: 'Exclusive Luxury Penthouses in Bole Medhanealem',
    background_image_url: uploadedUrl || 'https://images.unsplash.com/photo-apex-test',
    show_search_bar: true
  };
  const apexHeroRes = await fetch(`${API}/settings/hero`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${apexData.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ value: apexHeroPayload })
  });
  if (!apexHeroRes.ok) throw new Error(`Apex hero update failed: ${await apexHeroRes.text()}`);

  const apexNavPayload = {
    brand_text: 'APEX REALTY GROUP',
    action_button: { label: 'Explore Apex Luxury', href: '#properties' }
  };
  const apexNavRes = await fetch(`${API}/settings/nav`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${apexData.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ value: apexNavPayload })
  });
  if (!apexNavRes.ok) throw new Error(`Apex nav update failed: ${await apexNavRes.text()}`);
  console.log('  ✓ Apex settings saved successfully');

  // Belvedere Estates updates Hero, disables Featured Listings, and sets custom Theme
  console.log('  Updating Belvedere Estates settings (hero, theme, toggle off featured_listings)...');
  const belvHeroPayload = {
    headline: 'Belvedere Classical Residences',
    subheadline: 'Timeless Architecture & Bespoke Mansions',
    background_image_url: 'https://images.unsplash.com/photo-belvedere-classical',
    show_search_bar: false
  };
  const belvHeroRes = await fetch(`${API}/settings/hero`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${belvData.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ value: belvHeroPayload })
  });
  if (!belvHeroRes.ok) throw new Error(`Belvedere hero update failed: ${await belvHeroRes.text()}`);

  const belvFeaturedPayload = {
    enabled: false,
    heading: 'Private Portfolio (Hidden)'
  };
  const belvFeaturedRes = await fetch(`${API}/settings/featured_listings`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${belvData.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ value: belvFeaturedPayload })
  });
  if (!belvFeaturedRes.ok) throw new Error(`Belvedere featured_listings update failed: ${await belvFeaturedRes.text()}`);

  const belvThemePayload = {
    primary_color: '#8b0000',
    font_family: 'Playfair Display'
  };
  const belvThemeRes = await fetch(`${API}/settings/theme`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${belvData.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ value: belvThemePayload })
  });
  if (!belvThemeRes.ok) throw new Error(`Belvedere theme update failed: ${await belvThemeRes.text()}`);
  console.log('  ✓ Belvedere settings saved successfully');

  // 4. Verification on Settings API (Tenant Isolation)
  console.log('\n4. Verifying Tenant Isolation via GET /api/settings...');
  const apexSettingsRes = await fetch(`${API}/settings`, {
    headers: { Authorization: `Bearer ${apexData.token}` }
  });
  const apexSettings = await apexSettingsRes.json();

  const belvSettingsRes = await fetch(`${API}/settings`, {
    headers: { Authorization: `Bearer ${belvData.token}` }
  });
  const belvSettings = await belvSettingsRes.json();

  if (apexSettings.hero?.headline !== 'Apex Luxury Living Addis') {
    throw new Error(`Apex settings mismatch: expected "Apex Luxury Living Addis", got "${apexSettings.hero?.headline}"`);
  }
  if (belvSettings.hero?.headline !== 'Belvedere Classical Residences') {
    throw new Error(`Belvedere settings mismatch: expected "Belvedere Classical Residences", got "${belvSettings.hero?.headline}"`);
  }
  if (belvSettings.featured_listings?.enabled !== false) {
    throw new Error(`Belvedere featured_listings should be disabled, got: ${belvSettings.featured_listings?.enabled}`);
  }
  if (apexSettings.featured_listings?.enabled === false) {
    throw new Error(`Apex featured_listings was erroneously disabled by Belvedere's update! Tenant isolation breached.`);
  }
  console.log('  ✓ Apex settings and Belvedere settings are strictly isolated');

  // 5. Verification on Public Landing Config API (GET /api/public/config)
  console.log('\n5. Verifying Public Landing Page Config (/api/public/config)...');

  // Flagship Default Config
  console.log('  Querying platform default /api/public/config...');
  const defaultCfgRes = await fetch(`${API}/public/config`);
  const defaultCfg = await defaultCfgRes.json();
  if (defaultCfg.hero?.headline === 'Apex Luxury Living Addis' || defaultCfg.hero?.headline === 'Belvedere Classical Residences') {
    throw new Error('Flagship public config was corrupted by tenant settings!');
  }
  if (defaultCfg.featured_listings?.enabled === false) {
    throw new Error('Flagship featured listings was unexpectedly disabled!');
  }
  console.log(`  ✓ Flagship config intact (Default Heading: "${defaultCfg.hero?.heading || defaultCfg.hero?.headline}")`);

  // Apex Public Config
  console.log('  Querying Apex public config (?agency=apex-realty)...');
  const apexPubRes = await fetch(`${API}/public/config?agency=apex-realty`);
  const apexPub = await apexPubRes.json();
  if (apexPub.hero?.headline !== 'Apex Luxury Living Addis') {
    throw new Error(`Apex public config hero headline mismatch: "${apexPub.hero?.headline}"`);
  }
  if (apexPub.nav?.brand_text !== 'APEX REALTY GROUP') {
    throw new Error(`Apex public config nav brand_text mismatch: "${apexPub.nav?.brand_text}"`);
  }
  if (apexPub.agency?.name !== 'Apex Realty Group') {
    throw new Error(`Apex public config agency name mismatch: "${apexPub.agency?.name}"`);
  }
  if (apexPub.multi_tenant?.enabled === true) {
    throw new Error(`Tenant agency site unexpectedly has multi_tenant pitch enabled!`);
  }
  console.log('  ✓ Apex public config verified: headline, nav brand, and multi_tenant suppression');

  // Belvedere Public Config
  console.log('  Querying Belvedere public config (?agency=belvedere-estates)...');
  const belvPubRes = await fetch(`${API}/public/config?agency=belvedere-estates`);
  const belvPub = await belvPubRes.json();
  if (belvPub.hero?.headline !== 'Belvedere Classical Residences') {
    throw new Error(`Belvedere public config hero headline mismatch: "${belvPub.hero?.headline}"`);
  }
  if (belvPub.featured_listings?.enabled !== false) {
    throw new Error(`Belvedere public config featured_listings is not false!`);
  }
  if (belvPub.theme?.primary_color !== '#8b0000') {
    throw new Error(`Belvedere public config theme primary_color mismatch: "${belvPub.theme?.primary_color}"`);
  }
  console.log('  ✓ Belvedere public config verified: hero headline, hidden featured listings, custom primary color');

  // Non-existent agency fallback
  console.log('  Querying unknown agency fallback (?agency=non-existent-xyz)...');
  const fallbackRes = await fetch(`${API}/public/config?agency=non-existent-xyz`);
  if (fallbackRes.status !== 200) {
    throw new Error(`Unknown agency fallback failed with status ${fallbackRes.status}`);
  }
  const fallbackCfg = await fallbackRes.json();
  if (!fallbackCfg.hero) {
    throw new Error('Unknown agency fallback returned invalid config');
  }
  console.log('  ✓ Unknown agency gracefully fell back to default configuration without errors');

  console.log('\n=============================================================');
  console.log('🎉 ALL AGENCY LANDING-PAGE & THEME EDITOR TESTS PASSED! 🎉');
  console.log('=============================================================\n');
}

run().catch((err) => {
  console.error('\n❌ TEST FAILED:', err);
  process.exit(1);
});
