/**
 * Comprehensive E2E Verification for NATSTONE HOMES Multi-Tenant SaaS
 */

const BASE_URL = process.env.PORT ? `http://localhost:${process.env.PORT}/api` : 'http://localhost:4001/api';

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers || {})
    }
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, data };
}

async function run() {
  console.log('========================================================');
  console.log('   NATSTONE HOMES MULTI-TENANT SAAS E2E VERIFICATION   ');
  console.log('========================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  [PASS] ${message}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${message}`);
      failed++;
    }
  }

  // ── 1. SUPER ADMIN AUTHENTICATION & PLATFORM SUITE ────────────────────
  console.log('--- 1. LEVEL 1: SUPER ADMIN & PLATFORM SUITE ---');
  const superLogin = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'superadmin@natstonehomes.com', password: 'admin123' })
  });

  assert(superLogin.ok && superLogin.data?.user?.role === 'super_admin', 'Super Admin authentication succeeded');
  const superToken = superLogin.data?.token;

  // Platform Dashboard
  const dashRes = await request('/platform/dashboard', { token: superToken });
  assert(
    dashRes.ok && dashRes.data?.counts?.total_agencies >= 3,
    `Platform Dashboard returned metrics (${dashRes.data?.counts?.total_agencies} agencies, MRR $${dashRes.data?.mrr})`
  );

  // Platform Organizations
  const orgsRes = await request('/platform/organizations', { token: superToken });
  assert(
    orgsRes.ok && Array.isArray(orgsRes.data) && orgsRes.data.length >= 3,
    `Platform Organizations retrieved (${orgsRes.data?.length} organizations found)`
  );

  // Platform Plans
  const plansRes = await request('/platform/plans', { token: superToken });
  assert(
    plansRes.ok && Array.isArray(plansRes.data) && plansRes.data.length >= 3,
    `Platform Plans retrieved (${plansRes.data?.length} tiers available)`
  );

  // Platform Invoices & Create Test Invoice
  const invRes = await request('/platform/invoices', { token: superToken });
  assert(invRes.ok && Array.isArray(invRes.data), `Platform Invoices ledger retrieved (${invRes.data?.length} invoices)`);

  const apexOrg = orgsRes.data.find(o => o.slug === 'apex-realty') || orgsRes.data[0];
  const newInvoice = await request('/platform/invoices', {
    method: 'POST',
    token: superToken,
    body: JSON.stringify({
      tenant_id: apexOrg.id,
      amount: 199.00,
      currency: 'USD',
      status: 'unpaid',
      line_items: [{ description: 'E2E Test Platform Usage Fee', amount: 199.00 }]
    })
  });
  if (!newInvoice.ok) {
    console.error('Invoice creation error:', newInvoice);
  }
  assert(newInvoice.ok && newInvoice.data?.invoice_number, `Created manual platform invoice #${newInvoice.data?.invoice_number}`);

  // Mark invoice as paid
  if (newInvoice.data?.id) {
    const payRes = await request(`/platform/invoices/${newInvoice.data.id}/status`, {
      method: 'PUT',
      token: superToken,
      body: JSON.stringify({ status: 'paid', payment_method: 'Test Suite Automation' })
    });
    assert(payRes.ok && payRes.data?.status === 'paid', `Marked invoice #${newInvoice.data.invoice_number} as PAID`);
  }

  // Global Audit Logs
  const auditRes = await request('/platform/audit-logs?limit=10', { token: superToken });
  assert(
    auditRes.ok && Array.isArray(auditRes.data) && auditRes.data.length > 0,
    `Global Audit Logs stream retrieved (${auditRes.data?.length} recent events)`
  );

  // ── 2. LEVEL 2: TENANT AGENCY (APEX REALTY GROUP) ─────────────────────
  console.log('\n--- 2. LEVEL 2: TENANT AGENCY (APEX REALTY) ---');
  const apexLogin = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@apexrealty.test', password: 'password123' })
  });
  assert(apexLogin.ok && apexLogin.data?.user?.tenant_id, `Apex Realty Admin logged in (Tenant ID #${apexLogin.data?.user?.tenant_id})`);
  const apexToken = apexLogin.data?.token;

  // Verify Tenant Isolation: Apex cannot access Platform Owner endpoints
  const blockedPlatform = await request('/platform/dashboard', { token: apexToken });
  assert(blockedPlatform.status === 403, 'Tenant blocked from /api/platform/dashboard (HTTP 403 Forbidden verified)');

  // Agency Billing & Quota
  const apexBilling = await request('/tenant/billing', { token: apexToken });
  assert(
    apexBilling.ok && apexBilling.data?.usage?.max_users > 0,
    `Apex Billing & Usage: ${apexBilling.data?.usage?.current_users}/${apexBilling.data?.usage?.max_users} users, ${apexBilling.data?.usage?.current_properties}/${apexBilling.data?.usage?.max_properties} properties`
  );

  // Agency Team Members
  const apexTeam = await request('/tenant/team', { token: apexToken });
  assert(apexTeam.ok && Array.isArray(apexTeam.data), `Apex Team Members: ${apexTeam.data?.length} staff members`);

  // Agency Custom Roles & RBAC
  const apexRoles = await request('/tenant/roles', { token: apexToken });
  assert(
    apexRoles.ok && Array.isArray(apexRoles.data?.systemRoles),
    `Apex Roles & RBAC: ${apexRoles.data?.systemRoles?.length} system roles, ${apexRoles.data?.customRoles?.length} custom roles`
  );

  // Agency Departments
  const apexTeams = await request('/tenant/teams', { token: apexToken });
  assert(apexTeams.ok && Array.isArray(apexTeams.data), `Apex Departments/Teams: ${apexTeams.data?.length} departments`);

  // Apex Properties Isolation
  const apexProps = await request('/properties', { token: apexToken });
  const apexList = apexProps.data?.items || [];
  assert(apexProps.ok && Array.isArray(apexList), `Apex Properties list retrieved: ${apexList.length} properties`);

  // ── 3. LEVEL 2: TENANT AGENCY (BELVEDERE LUXURY ESTATES) ───────────────
  console.log('\n--- 3. LEVEL 2: TENANT AGENCY (BELVEDERE ESTATES) ---');
  const belvLogin = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@belvedere.test', password: 'password123' })
  });
  assert(belvLogin.ok && belvLogin.data?.user?.tenant_id, `Belvedere Admin logged in (Tenant ID #${belvLogin.data?.user?.tenant_id})`);
  const belvToken = belvLogin.data?.token;

  // Belvedere Properties Isolation
  const belvProps = await request('/properties', { token: belvToken });
  const belvList = belvProps.data?.items || [];
  assert(belvProps.ok && Array.isArray(belvList), `Belvedere Properties list: ${belvList.length} properties`);

  // Cross-tenant overlap check
  const apexIds = new Set(apexList.map(p => p.id));
  const belvIds = new Set(belvList.map(p => p.id));
  const overlap = [...apexIds].filter(id => belvIds.has(id));
  assert(overlap.length === 0, 'ZERO property overlap between Apex Realty and Belvedere Estates (100% Isolation)');

  // ── 4. PUBLIC PORTAL & UNPROTECTED ROUTES ─────────────────────────────
  console.log('\n--- 4. PUBLIC PORTAL PRESERVATION ---');
  const publicProps = await request('/public/properties');
  const publicList = publicProps.data?.items || [];
  assert(publicProps.ok && Array.isArray(publicList), `Public Portal properties endpoint is operational (${publicList.length} public properties)`);

  const publicStats = await request('/public/stats');
  assert(publicStats.ok && publicStats.data !== null, 'Public Portal stats endpoint is operational without auth');

  console.log('\n========================================================');
  console.log(`   VERIFICATION COMPLETE: ${passed} PASSED, ${failed} FAILED   `);
  console.log('========================================================');

  process.exit(failed > 0 ? 1 : 0);
}

run().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
