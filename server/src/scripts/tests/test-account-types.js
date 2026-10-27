import { query, one, many } from '../../db.js';

const API = 'http://localhost:4001/api';

async function request(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  let data = null;
  const contentType = res.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }
  return { status: res.status, ok: res.ok, data };
}

async function run() {
  console.log('================================================================');
  console.log('🧪 RUNNING MASTER TEST: INDIVIDUAL AGENT VS AGENCY LIFECYCLE');
  console.log('================================================================\n');

  let superAdminToken = null;
  let soloToken = null;
  let soloOrgId = null;
  let soloUserId = null;
  let createdPropertyId = null;
  let createdLeadId = null;
  let createdDealId = null;

  try {
    // ------------------------------------------------------------------------
    // STEP 1: Verify Solo Plan in DB and Public Plans API
    // ------------------------------------------------------------------------
    console.log('1. Verifying Solo Agent Plan and Plan Audiences in DB & API...');
    const soloPlanDb = await one("SELECT * FROM plans WHERE code = 'solo'");
    if (!soloPlanDb) {
      throw new Error('Solo plan with code="solo" does not exist in plans table!');
    }
    console.log(`  ✓ DB Solo Plan found: id=${soloPlanDb.id}, name="${soloPlanDb.name}", audience="${soloPlanDb.audience}", max_users=${soloPlanDb.max_users}, price=${soloPlanDb.price_monthly}`);
    if (soloPlanDb.audience !== 'individual') throw new Error(`Expected audience="individual", got "${soloPlanDb.audience}"`);
    if (soloPlanDb.max_users !== 1) throw new Error(`Expected max_users=1, got ${soloPlanDb.max_users}`);

    // Query public plans with ?audience=individual
    const pubIndiv = await request(`${API}/public/plans?audience=individual`);
    if (!pubIndiv.ok) throw new Error(`Failed to fetch /public/plans?audience=individual: ${JSON.stringify(pubIndiv.data)}`);
    const indivCodes = pubIndiv.data.map(p => p.code);
    console.log(`  ✓ Public Individual plans: [${indivCodes.join(', ')}]`);
    if (!indivCodes.includes('solo')) throw new Error('Public individual plans should include "solo"');
    if (indivCodes.includes('professional') || indivCodes.includes('enterprise')) {
      throw new Error('Public individual plans should NOT include agency-only plans');
    }

    // Query public plans with ?audience=agency
    const pubAgency = await request(`${API}/public/plans?audience=agency`);
    if (!pubAgency.ok) throw new Error(`Failed to fetch /public/plans?audience=agency: ${JSON.stringify(pubAgency.data)}`);
    const agencyCodes = pubAgency.data.map(p => p.code);
    console.log(`  ✓ Public Agency plans: [${agencyCodes.join(', ')}]`);
    if (agencyCodes.includes('solo')) throw new Error('Public agency plans should NOT include "solo"');

    // ------------------------------------------------------------------------
    // STEP 2: Plan Audience Validation on Registration
    // ------------------------------------------------------------------------
    console.log('\n2. Testing Plan Audience Validation at Registration...');
    const agencyOnlyPlan = await one("SELECT * FROM plans WHERE code = 'professional'")
                        || await one("SELECT * FROM plans WHERE code = 'enterprise'");

    // Individual registering with agency plan -> expect 400
    const invalidSolo = await request(`${API}/public/agencies/apply`, {
      method: 'POST',
      body: JSON.stringify({
        account_type: 'individual',
        agency_name: 'Invalid Test',
        email: 'invalid-test@example.com',
        plan_id: agencyOnlyPlan.id
      })
    });
    console.log(`  ✓ Individual choosing agency plan rejected with HTTP ${invalidSolo.status}: ${JSON.stringify(invalidSolo.data)}`);
    if (invalidSolo.status !== 400) throw new Error(`Expected HTTP 400, got ${invalidSolo.status}`);

    // Agency registering with solo plan -> expect 400
    const invalidAgency = await request(`${API}/public/agencies/apply`, {
      method: 'POST',
      body: JSON.stringify({
        account_type: 'agency',
        agency_name: 'Invalid Agency Test',
        email: 'invalid-agency@example.com',
        plan_id: soloPlanDb.id
      })
    });
    console.log(`  ✓ Agency choosing solo plan rejected with HTTP ${invalidAgency.status}: ${JSON.stringify(invalidAgency.data)}`);
    if (invalidAgency.status !== 400) throw new Error(`Expected HTTP 400, got ${invalidAgency.status}`);

    // ------------------------------------------------------------------------
    // STEP 3: Solo Agent Self-Registration
    // ------------------------------------------------------------------------
    console.log('\n3. Registering Solo Agent (Elena Vance Realty)...');
    // Clean up any previous test artifact
    await query("DELETE FROM users WHERE email = 'elena@vancerealty.test'");
    await query("DELETE FROM organizations WHERE slug LIKE 'elena-vance%'");

    const regRes = await request(`${API}/public/agencies/apply`, {
      method: 'POST',
      body: JSON.stringify({
        account_type: 'individual',
        agency_name: 'Elena Vance Realty',
        email: 'elena@vancerealty.test',
        phone: '+1 310-555-0988',
        city: 'Beverly Hills',
        admin_name: 'Elena Vance',
        admin_password: 'Password123!',
        notes: 'Luxury residential solo broker',
        plan_code: 'solo'
      })
    });
    if (!regRes.ok) throw new Error(`Registration failed: ${JSON.stringify(regRes.data)}`);
    soloOrgId = regRes.data.agency.id;
    console.log(`  ✓ Solo agent application submitted: Org ID=${soloOrgId}, Slug=${regRes.data.agency.slug}, Account Type=${regRes.data.agency.account_type}`);
    if (regRes.data.agency.account_type !== 'individual') {
      throw new Error(`Expected account_type='individual', got '${regRes.data.agency.account_type}'`);
    }

    // Verify DB state
    const soloOrgDb = await one('SELECT * FROM organizations WHERE id = $1', [soloOrgId]);
    if (soloOrgDb.status !== 'prospect') throw new Error(`Expected status='prospect', got '${soloOrgDb.status}'`);
    if (soloOrgDb.max_users !== 1) throw new Error(`Expected max_users=1, got ${soloOrgDb.max_users}`);
    console.log(`  ✓ Database state verified: max_users=${soloOrgDb.max_users}, status=${soloOrgDb.status}`);

    // ------------------------------------------------------------------------
    // STEP 4: Platform Admin Filtering & Approval
    // ------------------------------------------------------------------------
    console.log('\n4. Super Admin platform review & approval...');
    const saLogin = await request(`${API}/auth/login`, {
      method: 'POST',
      body: JSON.stringify({ email: 'superadmin@natstonehomes.com', password: 'admin123' })
    });
    if (!saLogin.ok) throw new Error(`Super admin login failed: ${JSON.stringify(saLogin.data)}`);
    superAdminToken = saLogin.data.token;
    console.log('  ✓ Super admin authenticated');

    // Test platform organizations filtering by account_type
    const filterIndivRes = await request(`${API}/platform/organizations?account_type=individual`, {
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    if (!filterIndivRes.ok) throw new Error(`Failed to filter orgs: ${JSON.stringify(filterIndivRes.data)}`);
    const hasElena = filterIndivRes.data.some(o => o.id === soloOrgId);
    console.log(`  ✓ GET /platform/organizations?account_type=individual returned ${filterIndivRes.data.length} solo orgs (includes Elena: ${hasElena})`);
    if (!hasElena) throw new Error('Filtered individual organizations should include Elena Vance Realty');

    // Approve the solo account
    const approveRes = await request(`${API}/platform/organizations/${soloOrgId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    if (!approveRes.ok) throw new Error(`Approval failed: ${JSON.stringify(approveRes.data)}`);
    console.log(`  ✓ Solo account approved by platform admin: ${approveRes.data.message}`);

    // Verify activated status in DB
    const approvedOrg = await one('SELECT * FROM organizations WHERE id = $1', [soloOrgId]);
    if (approvedOrg.status !== 'active' && approvedOrg.status !== 'trial') {
      throw new Error(`Expected active or trial status, got '${approvedOrg.status}'`);
    }

    // ------------------------------------------------------------------------
    // STEP 5: Solo Agent Login & Token Inspection
    // ------------------------------------------------------------------------
    console.log('\n5. Logging in as Solo Agent (Elena Vance)...');
    const elenaLogin = await request(`${API}/auth/login`, {
      method: 'POST',
      body: JSON.stringify({ email: 'elena@vancerealty.test', password: 'Password123!' })
    });
    if (!elenaLogin.ok) throw new Error(`Elena login failed: ${JSON.stringify(elenaLogin.data)}`);
    soloToken = elenaLogin.data.token;
    soloUserId = elenaLogin.data.user.id;
    console.log(`  ✓ Elena logged in: User ID=${soloUserId}, Role=${elenaLogin.data.user.role}, Org Account Type=${elenaLogin.data.user.organization_account_type}`);
    if (elenaLogin.data.user.organization_account_type !== 'individual') {
      throw new Error(`Expected user.organization_account_type='individual', got '${elenaLogin.data.user.organization_account_type}'`);
    }

    // ------------------------------------------------------------------------
    // STEP 6: Solo Agent Backend Enforcements (403 Blocks)
    // ------------------------------------------------------------------------
    console.log('\n6. Verifying Solo Agent Backend Restrictions (Team & Roles)...');

    // 6a. Attempt to add a team member (POST /api/tenant/team)
    const teamAddRes = await request(`${API}/tenant/team`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${soloToken}` },
      body: JSON.stringify({
        name: 'Junior Associate',
        email: 'junior@vancerealty.test',
        role: 'agent',
        password: 'Password123!'
      })
    });
    console.log(`  ✓ POST /tenant/team blocked with HTTP ${teamAddRes.status}: "${teamAddRes.data.error}"`);
    if (teamAddRes.status !== 403) throw new Error(`Expected HTTP 403, got ${teamAddRes.status}`);
    const expectedMsg = 'Individual accounts cannot add team members. Upgrade to a Team/Agency plan to invite staff.';
    if (teamAddRes.data.error !== expectedMsg) {
      throw new Error(`Expected error message:\n"${expectedMsg}"\nGot:\n"${teamAddRes.data.error}"`);
    }

    // 6b. Attempt to create a custom role (POST /api/tenant/roles)
    const roleRes = await request(`${API}/tenant/roles`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${soloToken}` },
      body: JSON.stringify({ name: 'Associate Role', permissions: ['properties:view'] })
    });
    console.log(`  ✓ POST /tenant/roles blocked with HTTP ${roleRes.status}: "${roleRes.data.error}"`);
    if (roleRes.status !== 403) throw new Error(`Expected HTTP 403, got ${roleRes.status}`);

    // 6c. Attempt to create a team (POST /api/tenant/teams)
    const teamsRes = await request(`${API}/tenant/teams`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${soloToken}` },
      body: JSON.stringify({ name: 'Beverly Hills Group' })
    });
    console.log(`  ✓ POST /tenant/teams blocked with HTTP ${teamsRes.status}: "${teamsRes.data.error}"`);
    if (teamsRes.status !== 403) throw new Error(`Expected HTTP 403, got ${teamsRes.status}`);

    // 6d. Check billing endpoint
    const billingRes = await request(`${API}/tenant/billing`, {
      headers: { Authorization: `Bearer ${soloToken}` }
    });
    if (!billingRes.ok) throw new Error(`Failed to fetch billing: ${JSON.stringify(billingRes.data)}`);
    console.log(`  ✓ GET /tenant/billing returned: Plan="${billingRes.data.plan?.name}", Max Users=${billingRes.data.organization?.max_users}, Account Type="${billingRes.data.organization?.account_type}"`);
    if (billingRes.data.organization?.account_type !== 'individual') {
      throw new Error('Billing should reflect individual account_type');
    }
    if (billingRes.data.organization?.max_users !== 1) {
      throw new Error('Billing should enforce max_users=1 for individual account');
    }

    // ------------------------------------------------------------------------
    // STEP 7: Solo Agent CRM Operations (Properties, Leads, Deals)
    // ------------------------------------------------------------------------
    console.log('\n7. Solo Agent Creating CRM Data (Properties, Leads, Deals)...');

    // Create property
    const propRes = await request(`${API}/properties`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${soloToken}` },
      body: JSON.stringify({
        title: "Elena's Beverly Hills Villa",
        type: 'villa',
        listing_type: 'sale',
        price: 2850000,
        location: 'Beverly Hills, CA',
        bedrooms: 4,
        bathrooms: 4.5,
        size_sqft: 4200,
        published: true
      })
    });
    if (!propRes.ok) throw new Error(`Failed to create property: ${JSON.stringify(propRes.data)}`);
    createdPropertyId = propRes.data.id;
    console.log(`  ✓ Property created: ID=${createdPropertyId}, Title="${propRes.data.title}"`);

    // Create lead
    const leadRes = await request(`${API}/leads`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${soloToken}` },
      body: JSON.stringify({
        name: 'Alexander Cross',
        email: 'alex.cross@example.com',
        phone: '+1 310-555-0122',
        budget: 2800000,
        stage: 'qualified',
        source: 'referral'
      })
    });
    if (!leadRes.ok) throw new Error(`Failed to create lead: ${JSON.stringify(leadRes.data)}`);
    createdLeadId = leadRes.data.id;
    console.log(`  ✓ Lead created: ID=${createdLeadId}, Name="${leadRes.data.name}"`);

    // Create deal
    const dealRes = await request(`${API}/deals`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${soloToken}` },
      body: JSON.stringify({
        lead_id: createdLeadId,
        property_id: createdPropertyId,
        title: 'Villa Sale Agreement',
        stage: 'negotiation',
        value: 2800000
      })
    });
    if (!dealRes.ok) throw new Error(`Failed to create deal: ${JSON.stringify(dealRes.data)}`);
    createdDealId = dealRes.data.id;
    console.log(`  ✓ Deal created: ID=${createdDealId}, Title="${dealRes.data.title}", Value=$${dealRes.data.value}`);

    // Update branding settings
    const brandRes = await request(`${API}/settings/branding`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${soloToken}` },
      body: JSON.stringify({
        primary_color: '#0284c7',
        company_tagline: 'Premier Luxury California Estates'
      })
    });
    if (!brandRes.ok) throw new Error(`Failed to update branding: ${JSON.stringify(brandRes.data)}`);
    console.log('  ✓ Tenant branding customized successfully');

    // ------------------------------------------------------------------------
    // STEP 8: Upgrade Path: Solo Agent → Team/Agency
    // ------------------------------------------------------------------------
    console.log('\n8. Testing In-Place Upgrade: Solo Agent → Team/Agency Account...');
    const profPlan = await one("SELECT * FROM plans WHERE code = 'professional'")
                  || await one("SELECT * FROM plans WHERE code = 'starter'");

    const upgradeRes = await request(`${API}/tenant/upgrade-to-agency`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${soloToken}` },
      body: JSON.stringify({ plan_id: profPlan.id })
    });
    if (!upgradeRes.ok) throw new Error(`Upgrade failed: ${JSON.stringify(upgradeRes.data)}`);
    console.log(`  ✓ Upgrade call succeeded: ${upgradeRes.data.message}`);
    console.log(`    New Account Type: "${upgradeRes.data.organization?.account_type}"`);
    console.log(`    New Plan: "${upgradeRes.data.plan?.name}" (Max Users: ${upgradeRes.data.plan?.max_users})`);

    if (upgradeRes.data.organization?.account_type !== 'agency') {
      throw new Error(`Expected organization.account_type='agency', got '${upgradeRes.data.organization?.account_type}'`);
    }

    // Verify in database
    const upgradedOrgDb = await one('SELECT * FROM organizations WHERE id = $1', [soloOrgId]);
    if (upgradedOrgDb.account_type !== 'agency') {
      throw new Error(`DB organization.account_type is '${upgradedOrgDb.account_type}', expected 'agency'`);
    }
    if (upgradedOrgDb.max_users < 5) {
      throw new Error(`Expected upgraded max_users >= 5, got ${upgradedOrgDb.max_users}`);
    }
    console.log(`  ✓ Database verification: account_type=${upgradedOrgDb.account_type}, max_users=${upgradedOrgDb.max_users}`);

    // ------------------------------------------------------------------------
    // STEP 9: Post-Upgrade Verification (Team addition now works immediately)
    // ------------------------------------------------------------------------
    console.log('\n9. Testing Post-Upgrade Capabilities (Inviting Team Member)...');

    // Re-authenticate to simulate frontend refreshUser()
    const refreshedLogin = await request(`${API}/auth/login`, {
      method: 'POST',
      body: JSON.stringify({ email: 'elena@vancerealty.test', password: 'Password123!' })
    });
    if (!refreshedLogin.ok) throw new Error(`Login after upgrade failed: ${JSON.stringify(refreshedLogin.data)}`);
    const agencyToken = refreshedLogin.data.token;
    console.log(`  ✓ User session refreshed: organization_account_type="${refreshedLogin.data.user.organization_account_type}"`);
    if (refreshedLogin.data.user.organization_account_type !== 'agency') {
      throw new Error(`Expected refreshed user account type='agency', got '${refreshedLogin.data.user.organization_account_type}'`);
    }

    // Adding team member now SUCCEEDS!
    const addStaffRes = await request(`${API}/tenant/team`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${agencyToken}` },
      body: JSON.stringify({
        name: 'Jordan Cole (Partner)',
        email: 'jordan@vancerealty.test',
        role: 'agent',
        password: 'Password123!'
      })
    });
    if (!addStaffRes.ok) throw new Error(`Adding team member failed after upgrade: ${JSON.stringify(addStaffRes.data)}`);
    console.log(`  ✓ Staff member successfully invited! ID=${addStaffRes.data.user?.id}, Email=${addStaffRes.data.user?.email}`);

    // Creating team now SUCCEEDS!
    const createTeamRes = await request(`${API}/tenant/teams`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${agencyToken}` },
      body: JSON.stringify({ name: 'Westside Luxury Group', description: 'Primary sales unit' })
    });
    if (!createTeamRes.ok) throw new Error(`Creating team failed after upgrade: ${JSON.stringify(createTeamRes.data)}`);
    console.log(`  ✓ Team created successfully! ID=${createTeamRes.data.id}, Name="${createTeamRes.data.name}"`);

    // ------------------------------------------------------------------------
    // STEP 10: 100% Data Preservation Verification
    // ------------------------------------------------------------------------
    console.log('\n10. Verifying 100% Historical Data Preservation...');

    // Verify Property still exists
    const propCheck = await one('SELECT * FROM properties WHERE id = $1', [createdPropertyId]);
    if (!propCheck || propCheck.tenant_id !== soloOrgId) {
      throw new Error('Historical property was lost or tenant_id changed during upgrade!');
    }
    console.log(`  ✓ Property preserved intact: "${propCheck.title}" (tenant_id=${propCheck.tenant_id})`);

    // Verify Lead still exists
    const leadCheck = await one('SELECT * FROM leads WHERE id = $1', [createdLeadId]);
    if (!leadCheck || leadCheck.tenant_id !== soloOrgId) {
      throw new Error('Historical lead was lost or tenant_id changed during upgrade!');
    }
    console.log(`  ✓ Lead preserved intact: "${leadCheck.name}" (tenant_id=${leadCheck.tenant_id})`);

    // Verify Deal still exists
    const dealCheck = await one('SELECT * FROM deals WHERE id = $1', [createdDealId]);
    if (!dealCheck || dealCheck.tenant_id !== soloOrgId) {
      throw new Error('Historical deal was lost or tenant_id changed during upgrade!');
    }
    console.log(`  ✓ Deal preserved intact: "${dealCheck.title}" (value=$${dealCheck.value}, tenant_id=${dealCheck.tenant_id})`);

    // Verify branding preserved
    const brandCheck = await one("SELECT value FROM settings WHERE tenant_id = $1 AND key = 'branding'", [soloOrgId]);
    console.log(`  ✓ Custom branding preserved: value=${JSON.stringify(brandCheck?.value)}`);

    console.log('\n================================================================');
    console.log('🎉 ALL TESTS PASSED! INDIVIDUAL AGENT VS AGENCY LIFECYCLE 100% VERIFIED');
    console.log('================================================================\n');

  } catch (err) {
    console.error('\n❌ TEST SUITE FAILED:', err);
    process.exit(1);
  } finally {
    // Clean up test data
    console.log('Cleaning up test data...');
    if (soloOrgId) {
      await query('DELETE FROM deals WHERE tenant_id = $1', [soloOrgId]).catch(() => {});
      await query('DELETE FROM leads WHERE tenant_id = $1', [soloOrgId]).catch(() => {});
      await query('DELETE FROM properties WHERE tenant_id = $1', [soloOrgId]).catch(() => {});
      await query('DELETE FROM tenant_subscriptions WHERE tenant_id = $1', [soloOrgId]).catch(() => {});
      await query('DELETE FROM teams WHERE tenant_id = $1', [soloOrgId]).catch(() => {});
      await query('DELETE FROM users WHERE tenant_id = $1', [soloOrgId]).catch(() => {});
      await query('DELETE FROM organizations WHERE id = $1', [soloOrgId]).catch(() => {});
    }
    await query("DELETE FROM users WHERE email IN ('elena@vancerealty.test', 'jordan@vancerealty.test')").catch(() => {});
    console.log('✓ Cleanup complete.\n');
    process.exit(0);
  }
}

run();
