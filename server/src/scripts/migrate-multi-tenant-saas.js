import bcrypt from 'bcryptjs';
import { query } from '../db.js';

export async function runSaaSMigration() {
  console.log('🚀 Starting Multi-Tenant Real Estate SaaS Database Migration...');

  // 1. Create organizations (tenants)
  console.log('1. Creating organizations table...');
  await query(`
    CREATE TABLE IF NOT EXISTS organizations (
      id            SERIAL PRIMARY KEY,
      name          TEXT NOT NULL,
      slug          TEXT UNIQUE NOT NULL,
      logo_url      TEXT,
      email         TEXT,
      phone         TEXT,
      address       TEXT,
      city          TEXT,
      website       TEXT,
      status        TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('prospect', 'trial', 'active', 'past_due', 'grace_period', 'suspended', 'cancelled')),
      billing_model TEXT NOT NULL DEFAULT 'subscription'
                    CHECK (billing_model IN ('subscription', 'commission', 'hybrid', 'custom')),
      custom_price  NUMERIC(12,2),
      custom_commission_rate NUMERIC(5,2),
      trial_ends_at TIMESTAMPTZ,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  // 2. Create SaaS subscription plans table
  console.log('2. Creating plans table...');
  await query(`
    CREATE TABLE IF NOT EXISTS plans (
      id            SERIAL PRIMARY KEY,
      name          TEXT NOT NULL,
      code          TEXT UNIQUE NOT NULL,
      description   TEXT,
      base_price    NUMERIC(10,2) NOT NULL DEFAULT 0,
      price_monthly NUMERIC(10,2) NOT NULL DEFAULT 0,
      price_annual  NUMERIC(10,2) NOT NULL DEFAULT 0,
      billing_cycle TEXT NOT NULL DEFAULT 'monthly'
                    CHECK (billing_cycle IN ('monthly', 'quarterly', 'yearly', 'custom')),
      commission_rate NUMERIC(5,2) NOT NULL DEFAULT 0.00,
      user_limit    INTEGER NOT NULL DEFAULT 5,
      max_users     INTEGER NOT NULL DEFAULT 5,
      property_limit INTEGER NOT NULL DEFAULT 100,
      max_properties INTEGER NOT NULL DEFAULT 100,
      lead_limit    INTEGER NOT NULL DEFAULT 1000,
      storage_gb    INTEGER NOT NULL DEFAULT 10,
      features      JSONB NOT NULL DEFAULT '[]',
      active        BOOLEAN NOT NULL DEFAULT true,
      is_active     BOOLEAN NOT NULL DEFAULT true,
      display_order INTEGER NOT NULL DEFAULT 0,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  // 3. Create tenant subscriptions table
  console.log('3. Creating tenant_subscriptions table...');
  await query(`
    CREATE TABLE IF NOT EXISTS tenant_subscriptions (
      id            SERIAL PRIMARY KEY,
      tenant_id     INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      plan_id       INTEGER NOT NULL REFERENCES plans(id),
      billing_model TEXT NOT NULL DEFAULT 'subscription'
                    CHECK (billing_model IN ('subscription', 'commission', 'hybrid', 'custom')),
      billing_cycle TEXT NOT NULL DEFAULT 'monthly'
                    CHECK (billing_cycle IN ('monthly', 'annual')),
      custom_price  NUMERIC(12,2),
      custom_commission_rate NUMERIC(5,2),
      status        TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('trial', 'active', 'past_due', 'grace_period', 'suspended', 'cancelled')),
      start_date    DATE NOT NULL DEFAULT CURRENT_DATE,
      renewal_date  DATE,
      trial_ends_at DATE,
      current_period_start DATE NOT NULL DEFAULT CURRENT_DATE,
      current_period_end   DATE,
      cancelled_at  TIMESTAMPTZ,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id)
    );
  `);

  // 4. Create invoices table
  console.log('4. Creating invoices table...');
  await query(`
    CREATE TABLE IF NOT EXISTS invoices (
      id                  SERIAL PRIMARY KEY,
      invoice_number      TEXT UNIQUE NOT NULL,
      tenant_id           INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      subscription_id     INTEGER REFERENCES tenant_subscriptions(id) ON DELETE SET NULL,
      type                TEXT NOT NULL DEFAULT 'subscription'
                          CHECK (type IN ('subscription', 'commission', 'hybrid', 'custom', 'one_time')),
      amount              NUMERIC(12,2) NOT NULL DEFAULT 0,
      base_amount         NUMERIC(12,2) NOT NULL DEFAULT 0,
      commission_amount   NUMERIC(12,2) NOT NULL DEFAULT 0,
      qualifying_volume   NUMERIC(14,2) DEFAULT 0,
      status              TEXT NOT NULL DEFAULT 'paid'
                          CHECK (status IN ('draft', 'pending', 'paid', 'overdue', 'cancelled')),
      due_date            DATE,
      paid_at             TIMESTAMPTZ,
      description         TEXT,
      line_items          JSONB NOT NULL DEFAULT '[]',
      created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  // 5. Create roles and teams table for RBAC
  console.log('5. Creating roles and teams tables...');
  await query(`
    CREATE TABLE IF NOT EXISTS roles (
      id            SERIAL PRIMARY KEY,
      tenant_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
      name          TEXT NOT NULL,
      code          TEXT NOT NULL,
      description   TEXT,
      is_system     BOOLEAN NOT NULL DEFAULT false,
      permissions   TEXT[] NOT NULL DEFAULT '{}',
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (tenant_id, code)
    );

    CREATE TABLE IF NOT EXISTS teams (
      id            SERIAL PRIMARY KEY,
      tenant_id     INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      name          TEXT NOT NULL,
      leader_id     INTEGER,
      description   TEXT,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  // 6. Update users table: role constraint, tenant_id, team_id, custom_role_id, permissions
  console.log('6. Upgrading users table schema...');
  await query(`
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
    ALTER TABLE users ADD CONSTRAINT users_role_check
      CHECK (role IN ('super_admin', 'admin', 'manager', 'agent', 'accountant', 'property_manager', 'marketing', 'receptionist', 'custom'));

    ALTER TABLE users ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS custom_role_id INTEGER REFERENCES roles(id) ON DELETE SET NULL;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS permissions TEXT[] DEFAULT '{}';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS invitation_token TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS invitation_accepted_at TIMESTAMPTZ;
  `);

  // 7. Add tenant_id to all core business tables with index
  console.log('7. Adding tenant_id to all business tables...');
  const businessTables = [
    'properties',
    'leads',
    'clients',
    'deals',
    'transactions',
    'payments',
    'tasks',
    'appointments',
    'files',
    'maintenance',
    'communications',
    'favorites',
    'activities',
    'reviews',
  ];

  for (const table of businessTables) {
    await query(`
      ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE;
      CREATE INDEX IF NOT EXISTS idx_${table}_tenant ON ${table}(tenant_id);
    `);
  }

  // 8. Seed default Flagship Tenant (id = 1)
  console.log('8. Seeding flagship organization...');
  const { rows: orgRows } = await query("SELECT id FROM organizations WHERE slug = 'natstone-flagship'");
  let flagshipId = orgRows[0]?.id;

  if (!flagshipId) {
    const res = await query(`
      INSERT INTO organizations (name, slug, email, phone, address, city, website, status, billing_model)
      VALUES (
        'NATSTONE HOMES Flagship',
        'natstone-flagship',
        'office@natstonehomes.com',
        '+1 (202) 555-0100',
        '100 Downtown Plaza, Suite 400',
        'Beverly Hills, CA',
        'https://natstonehomes.com',
        'active',
        'subscription'
      ) RETURNING id;
    `);
    flagshipId = res.rows[0].id;
    console.log(`✓ Created Flagship Organization (ID = ${flagshipId})`);
  }

  // 9. Seed SaaS subscription plans
  console.log('9. Seeding standard SaaS plans...');
  const plansData = [
    [
      'Starter Plan',
      'starter',
      'For boutique real estate agencies starting digital asset management.',
      49.00,
      'monthly',
      0.00,
      5,
      100,
      1000,
      10,
      JSON.stringify(['properties.basic', 'leads.basic', 'reports.basic', 'crm.core']),
      1,
    ],
    [
      'Professional Plan',
      'professional',
      'For established brokerage firms requiring team hierarchy and finance tracking.',
      149.00,
      'monthly',
      0.25,
      25,
      1000,
      5000,
      50,
      JSON.stringify(['properties.all', 'leads.all', 'finance.all', 'team.roles', 'reports.advanced', 'automation']),
      2,
    ],
    [
      'Enterprise Plan',
      'enterprise',
      'For large institutional brokerages, multi-branch firms, and developers.',
      299.00,
      'monthly',
      0.50,
      100,
      10000,
      50000,
      250,
      JSON.stringify(['unlimited', 'custom.branding', 'api.access', 'dedicated.support', 'rbac.custom']),
      3,
    ],
  ];

  for (const p of plansData) {
    await query(
      `INSERT INTO plans (name, code, description, base_price, billing_cycle, commission_rate, user_limit, property_limit, lead_limit, storage_gb, features, display_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (code) DO UPDATE SET
         name = EXCLUDED.name,
         description = EXCLUDED.description,
         base_price = EXCLUDED.base_price,
         commission_rate = EXCLUDED.commission_rate,
         user_limit = EXCLUDED.user_limit,
         property_limit = EXCLUDED.property_limit,
         lead_limit = EXCLUDED.lead_limit,
         features = EXCLUDED.features,
         display_order = EXCLUDED.display_order;`,
      p
    );
  }
  console.log('✓ Seeded SaaS plans.');

  // 10. Link Flagship Tenant Subscription
  const { rows: proPlan } = await query("SELECT id FROM plans WHERE code = 'professional'");
  if (proPlan.length > 0) {
    await query(`
      INSERT INTO tenant_subscriptions (
        tenant_id, plan_id, billing_model, status, start_date, renewal_date, current_period_start, current_period_end
      ) VALUES (
        $1, $2, 'subscription', 'active', CURRENT_DATE, CURRENT_DATE + INTERVAL '1 month', CURRENT_DATE, CURRENT_DATE + INTERVAL '1 month'
      ) ON CONFLICT (tenant_id) DO NOTHING;
    `, [flagshipId, proPlan[0].id]);
  }

  // 11. Seed Super Admin account (platform owner)
  console.log('11. Provisioning Super Admin platform owner...');
  const adminPw = await bcrypt.hash('admin123', 10);
  await query(`
    INSERT INTO users (name, email, password_hash, phone, role, title, tenant_id, active)
    VALUES (
      'Platform Owner',
      'superadmin@natstonehomes.com',
      $1,
      '+1 (202) 555-0001',
      'super_admin',
      'SaaS Platform Super Admin',
      NULL,
      true
    ) ON CONFLICT (email) DO UPDATE SET
      role = 'super_admin',
      tenant_id = NULL,
      active = true;
  `, [adminPw]);
  console.log('✓ Provisioned superadmin@natstonehomes.com (Role: super_admin)');

  // 12. Backfill existing data to Flagship Organization (Tenant #1)
  console.log('12. Backfilling existing business records to flagship tenant...');
  await query(`UPDATE users SET tenant_id = $1 WHERE tenant_id IS NULL AND role != 'super_admin'`, [flagshipId]);
  for (const table of businessTables) {
    await query(`UPDATE ${table} SET tenant_id = $1 WHERE tenant_id IS NULL`, [flagshipId]);
  }
  console.log('✓ All existing records mapped to flagship tenant without data loss.');

  // 13. Seed Test Tenant Agencies (Apex, Belvedere, Crestview)
  console.log('13. Provisioning test tenant agencies...');
  const testAgencies = [
    {
      name: 'Apex Realty Group',
      slug: 'apex-realty',
      email: 'contact@apexrealty.test',
      phone: '+1 (310) 555-1001',
      address: '9454 Wilshire Blvd, Suite 600',
      city: 'Beverly Hills, CA',
      billing_model: 'subscription',
      custom_price: 149.00,
      plan_code: 'professional',
      admin: { name: 'Arthur Vance', email: 'admin@apexrealty.test' },
      agent: { name: 'Chloe Montgomery', email: 'agent@apexrealty.test' },
    },
    {
      name: 'Belvedere Luxury Estates',
      slug: 'belvedere-estates',
      email: 'inquiries@belvedere.test',
      phone: '+1 (310) 555-2002',
      address: '10250 Constellation Blvd',
      city: 'Century City, CA',
      billing_model: 'commission',
      custom_commission_rate: 0.50,
      plan_code: 'starter',
      admin: { name: 'Julian Thorne', email: 'admin@belvedere.test' },
      agent: { name: 'Serena Blake', email: 'agent@belvedere.test' },
    },
    {
      name: 'Crestview Commercial Advisory',
      slug: 'crestview-advisory',
      email: 'deals@crestview.test',
      phone: '+1 (213) 555-3003',
      address: '633 W 5th St, 40th Floor',
      city: 'Downtown Los Angeles, CA',
      billing_model: 'hybrid',
      custom_price: 199.00,
      custom_commission_rate: 0.25,
      plan_code: 'enterprise',
      admin: { name: 'Harrison Shaw', email: 'admin@crestview.test' },
      agent: { name: 'Dominic Sterling', email: 'agent@crestview.test' },
    },
  ];

  const defaultPw = await bcrypt.hash('password123', 10);

  for (const agency of testAgencies) {
    let tenantId;
    const { rows: existing } = await query('SELECT id FROM organizations WHERE slug = $1', [agency.slug]);
    if (existing.length > 0) {
      tenantId = existing[0].id;
    } else {
      const { rows: created } = await query(`
        INSERT INTO organizations (name, slug, email, phone, address, city, billing_model, custom_price, custom_commission_rate, status)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'active')
        RETURNING id;
      `, [
        agency.name,
        agency.slug,
        agency.email,
        agency.phone,
        agency.address,
        agency.city,
        agency.billing_model,
        agency.custom_price || null,
        agency.custom_commission_rate || null,
      ]);
      tenantId = created[0].id;
    }

    // Assign plan subscription
    const { rows: plan } = await query('SELECT id FROM plans WHERE code = $1', [agency.plan_code]);
    if (plan.length > 0) {
      await query(`
        INSERT INTO tenant_subscriptions (tenant_id, plan_id, billing_model, custom_price, custom_commission_rate, status, renewal_date, current_period_end)
        VALUES ($1, $2, $3, $4, $5, 'active', CURRENT_DATE + INTERVAL '1 month', CURRENT_DATE + INTERVAL '1 month')
        ON CONFLICT (tenant_id) DO UPDATE SET
          plan_id = EXCLUDED.plan_id,
          billing_model = EXCLUDED.billing_model,
          custom_price = EXCLUDED.custom_price,
          custom_commission_rate = EXCLUDED.custom_commission_rate;
      `, [tenantId, plan[0].id, agency.billing_model, agency.custom_price || null, agency.custom_commission_rate || null]);
    }

    // Create Agency Admin
    let adminUserId;
    const { rows: adminRows } = await query('SELECT id FROM users WHERE email = $1', [agency.admin.email]);
    if (adminRows.length > 0) {
      adminUserId = adminRows[0].id;
      await query('UPDATE users SET tenant_id = $1, role = $2 WHERE id = $3', [tenantId, 'admin', adminUserId]);
    } else {
      const { rows: newAdmin } = await query(`
        INSERT INTO users (name, email, password_hash, role, title, tenant_id, active)
        VALUES ($1, $2, $3, 'admin', 'Principal Agency Broker', $4, true)
        RETURNING id;
      `, [agency.admin.name, agency.admin.email, defaultPw, tenantId]);
      adminUserId = newAdmin[0].id;
    }

    // Create Agency Agent
    let agentUserId;
    const { rows: agentRows } = await query('SELECT id FROM users WHERE email = $1', [agency.agent.email]);
    if (agentRows.length > 0) {
      agentUserId = agentRows[0].id;
      await query('UPDATE users SET tenant_id = $1, role = $2 WHERE id = $3', [tenantId, 'agent', agentUserId]);
    } else {
      const { rows: newAgent } = await query(`
        INSERT INTO users (name, email, password_hash, role, title, tenant_id, active)
        VALUES ($1, $2, $3, 'agent', 'Licensed Property Associate', $4, true)
        RETURNING id;
      `, [agency.agent.name, agency.agent.email, defaultPw, tenantId]);
      agentUserId = newAgent[0].id;
    }

    // Check if properties exist for this tenant
    const { rows: propCount } = await query('SELECT COUNT(*)::int AS count FROM properties WHERE tenant_id = $1', [tenantId]);
    if (propCount[0].count === 0) {
      // Seed a sample exclusive property for this tenant
      await query(`
        INSERT INTO properties (ref_code, title, type, listing_type, price, location, address, bedrooms, bathrooms, size_sqft, status, published, tenant_id, agent_id)
        VALUES (
          $1, $2, 'house', 'sale', 1850000, $3, $4, 4, 3, 3400, 'available', true, $5, $6
        );
      `, [
        `EXCL-${tenantId}-101`,
        `${agency.name} Signature Residence`,
        agency.city,
        agency.address,
        tenantId,
        agentUserId,
      ]);

      // Seed a sample lead for this tenant
      await query(`
        INSERT INTO leads (name, email, phone, intent, status, preferred_location, budget_min, budget_max, tenant_id, assigned_agent_id)
        VALUES ($1, $2, $3, 'buy', 'interested', $4, 1500000, 2200000, $5, $6);
      `, [
        `Prospective Buyer for ${agency.name}`,
        `buyer.${agency.slug}@testclient.com`,
        '+1 (310) 555-9999',
        agency.city,
        tenantId,
        agentUserId,
      ]);

      // Seed a sample deal for this tenant
      await query(`
        INSERT INTO deals (title, stage, value, commission, tenant_id, agent_id)
        VALUES ($1, 'qualified', 1850000, 46250, $2, $3);
      `, [
        `${agency.name} Exclusive Deal #1`,
        tenantId,
        agentUserId,
      ]);

      // Seed a sample financial transaction for this tenant
      await query(`
        INSERT INTO transactions (kind, category, amount, description, tenant_id, agent_id, created_by)
        VALUES ('income', 'Commission', 46250, 'Escrow Closing Commission Fee', $1, $2, $3);
      `, [tenantId, agentUserId, adminUserId]);
    }
  }

  console.log('✓ All test agencies, users, subscriptions, and sample records provisioned successfully!');
  console.log('✨ Multi-Tenant Real Estate SaaS Migration Complete.');
}

if (process.argv[1]?.endsWith('migrate-multi-tenant-saas.js')) {
  runSaaSMigration()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Migration error:', err);
      process.exit(1);
    });
}
