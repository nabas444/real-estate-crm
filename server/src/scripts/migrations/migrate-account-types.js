import { query } from '../../db.js';

export async function runAccountTypesMigration() {
  console.log('🔄 Checking account types and plan audience migration...');

  // 1. Add account_type, max_users, max_properties, notes to organizations
  await query(`
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS account_type TEXT NOT NULL DEFAULT 'agency';
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS max_users INTEGER;
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS max_properties INTEGER;
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS notes TEXT;
  `);

  // Ensure check constraint exists
  await query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'organizations_account_type_check'
      ) THEN
        ALTER TABLE organizations ADD CONSTRAINT organizations_account_type_check
          CHECK (account_type IN ('individual', 'agency'));
      END IF;
    END $$;
  `);

  // Backfill existing rows with null/empty account_type to 'agency'
  await query(`
    UPDATE organizations SET account_type = 'agency' WHERE account_type IS NULL;
  `);

  // 2. Add audience to plans
  await query(`
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'agency';
  `);

  // Ensure check constraint exists for plans.audience
  await query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'plans_audience_check'
      ) THEN
        ALTER TABLE plans ADD CONSTRAINT plans_audience_check
          CHECK (audience IN ('individual', 'agency', 'both'));
      END IF;
    END $$;
  `);

  // Update existing standard agency plans
  await query(`
    UPDATE plans SET audience = 'both' WHERE code = 'starter';
    UPDATE plans SET audience = 'agency' WHERE code IN ('professional', 'enterprise');
  `);

  // 3. Seed Solo Agent Plan (audience: 'individual')
  const soloFeatures = JSON.stringify([
    'properties.basic',
    'leads.basic',
    'reports.basic',
    'crm.core',
    'portal.public'
  ]);

  await query(`
    INSERT INTO plans (
      name, code, description, base_price, price_monthly, price_annual,
      billing_cycle, commission_rate, user_limit, max_users, property_limit,
      max_properties, lead_limit, storage_gb, features, audience, display_order,
      active, is_active
    ) VALUES (
      'Solo Agent Plan',
      'solo',
      'Dedicated workspace for independent agents and solo real estate brokers.',
      29.00,
      29.00,
      290.00,
      'monthly',
      0.00,
      1,
      1,
      50,
      50,
      500,
      5,
      $1,
      'individual',
      0,
      true,
      true
    )
    ON CONFLICT (code) DO UPDATE SET
      name = EXCLUDED.name,
      description = EXCLUDED.description,
      base_price = EXCLUDED.base_price,
      price_monthly = EXCLUDED.price_monthly,
      price_annual = EXCLUDED.price_annual,
      user_limit = EXCLUDED.user_limit,
      max_users = EXCLUDED.max_users,
      property_limit = EXCLUDED.property_limit,
      max_properties = EXCLUDED.max_properties,
      lead_limit = EXCLUDED.lead_limit,
      storage_gb = EXCLUDED.storage_gb,
      features = EXCLUDED.features,
      audience = EXCLUDED.audience,
      display_order = EXCLUDED.display_order,
      active = true,
      is_active = true;
  `, [soloFeatures]);

  console.log('✅ Account types schema & Solo Agent plan migration verified.');
}
