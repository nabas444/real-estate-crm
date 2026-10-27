import { query } from '../../db.js';

export async function runI18nCurrencyMigration() {
  console.log('🌍 Starting i18n & Multi-Currency Migration...');

  // 1. Extend properties table
  console.log('Adding currency columns to properties...');
  await query(`
    ALTER TABLE properties ADD COLUMN IF NOT EXISTS currency VARCHAR(10) NOT NULL DEFAULT 'ETB';
  `);

  // 2. Extend deals, transactions, payments
  console.log('Adding currency columns to deals, transactions, payments...');
  await query(`
    ALTER TABLE deals ADD COLUMN IF NOT EXISTS currency VARCHAR(10) NOT NULL DEFAULT 'ETB';
    ALTER TABLE transactions ADD COLUMN IF NOT EXISTS currency VARCHAR(10) NOT NULL DEFAULT 'ETB';
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS currency VARCHAR(10) NOT NULL DEFAULT 'ETB';
  `);

  // 3. Extend organizations with default language & currency preferences
  console.log('Adding locale & currency preferences to organizations...');
  await query(`
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS default_currency VARCHAR(10) NOT NULL DEFAULT 'ETB';
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS default_language VARCHAR(10) NOT NULL DEFAULT 'en';
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS supported_currencies JSONB DEFAULT '["ETB","USD","EUR","GBP","AED","SAR"]'::jsonb;
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS supported_languages JSONB DEFAULT '["en","am","om","ar","fr"]'::jsonb;
  `);

  // 4. Extend users with preferred language & currency
  console.log('Adding preferred language & currency to users...');
  await query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS preferred_currency VARCHAR(10) DEFAULT 'ETB';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS preferred_language VARCHAR(10) DEFAULT 'en';
  `);

  // 5. Create currency_settings table
  console.log('Creating currency_settings table...');
  await query(`
    CREATE TABLE IF NOT EXISTS currency_settings (
      code VARCHAR(10) PRIMARY KEY,
      name VARCHAR(50) NOT NULL,
      symbol VARCHAR(10) NOT NULL,
      symbol_native VARCHAR(20) NOT NULL,
      decimal_digits INT DEFAULT 2,
      rounding NUMERIC(5,2) DEFAULT 0,
      name_plural VARCHAR(50),
      is_enabled BOOLEAN DEFAULT true,
      is_base BOOLEAN DEFAULT false,
      format_template VARCHAR(50) DEFAULT '{symbol} {amount}',
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
  `);

  // 6. Create exchange_rates table
  console.log('Creating exchange_rates table...');
  await query(`
    CREATE TABLE IF NOT EXISTS exchange_rates (
      id SERIAL PRIMARY KEY,
      base_currency VARCHAR(10) NOT NULL DEFAULT 'USD',
      target_currency VARCHAR(10) NOT NULL,
      rate NUMERIC(18, 6) NOT NULL,
      source VARCHAR(50) DEFAULT 'frankfurter',
      last_updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      UNIQUE(base_currency, target_currency)
    );
    ALTER TABLE exchange_rates ADD COLUMN IF NOT EXISTS source VARCHAR(50) DEFAULT 'frankfurter';
    ALTER TABLE exchange_rates ADD COLUMN IF NOT EXISTS last_updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
  `);

  // 7. Create content_translations table for dynamic DB content
  console.log('Creating content_translations table...');
  await query(`
    CREATE TABLE IF NOT EXISTS content_translations (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
      entity_type VARCHAR(50) NOT NULL,
      entity_id VARCHAR(100) NOT NULL,
      field_name VARCHAR(50) NOT NULL,
      language_code VARCHAR(10) NOT NULL,
      translated_text TEXT NOT NULL,
      is_auto_translated BOOLEAN DEFAULT false,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_content_translations_unique 
      ON content_translations (COALESCE(tenant_id, 0), entity_type, entity_id, field_name, language_code);

    CREATE INDEX IF NOT EXISTS idx_content_translations_lookup
      ON content_translations (entity_type, entity_id, language_code);
  `);

  // 8. Seed Currencies
  console.log('Seeding standard currencies into currency_settings...');
  const currencies = [
    { code: 'ETB', name: 'Ethiopian Birr', symbol: 'ETB', symbol_native: 'ብር', decimal_digits: 2, is_base: false, format_template: '{amount} {symbol}' },
    { code: 'USD', name: 'US Dollar', symbol: '$', symbol_native: '$', decimal_digits: 2, is_base: true, format_template: '{symbol}{amount}' },
    { code: 'EUR', name: 'Euro', symbol: '€', symbol_native: '€', decimal_digits: 2, is_base: false, format_template: '{symbol}{amount}' },
    { code: 'GBP', name: 'British Pound', symbol: '£', symbol_native: '£', decimal_digits: 2, is_base: false, format_template: '{symbol}{amount}' },
    { code: 'AED', name: 'UAE Dirham', symbol: 'AED', symbol_native: 'د.إ', decimal_digits: 2, is_base: false, format_template: '{symbol} {amount}' },
    { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR', symbol_native: '﷼', decimal_digits: 2, is_base: false, format_template: '{symbol} {amount}' },
  ];

  for (const c of currencies) {
    await query(`
      INSERT INTO currency_settings (code, name, symbol, symbol_native, decimal_digits, is_base, format_template)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (code) DO UPDATE SET
        name = EXCLUDED.name,
        symbol = EXCLUDED.symbol,
        symbol_native = EXCLUDED.symbol_native,
        decimal_digits = EXCLUDED.decimal_digits,
        is_base = EXCLUDED.is_base,
        format_template = EXCLUDED.format_template,
        updated_at = NOW();
    `, [c.code, c.name, c.symbol, c.symbol_native, c.decimal_digits, c.is_base, c.format_template]);
  }

  // 9. Seed Initial Exchange Rates (Base USD)
  console.log('Seeding exchange rates...');
  const initialRates = [
    { target: 'USD', rate: 1.0 },
    { target: 'ETB', rate: 125.50 },
    { target: 'EUR', rate: 0.92 },
    { target: 'GBP', rate: 0.79 },
    { target: 'AED', rate: 3.6725 },
    { target: 'SAR', rate: 3.75 },
  ];

  for (const r of initialRates) {
    await query(`
      INSERT INTO exchange_rates (base_currency, target_currency, rate, source, last_updated_at)
      VALUES ('USD', $1, $2, 'seed_fallback', NOW())
      ON CONFLICT (base_currency, target_currency) DO UPDATE SET
        rate = EXCLUDED.rate,
        last_updated_at = NOW();
    `, [r.target, r.rate]);
  }

  console.log('✅ i18n & Multi-Currency migration complete!');
}

// Auto-run when executed directly
if (process.argv[1]?.endsWith('migrate-i18n-currency.js')) {
  runI18nCurrencyMigration()
    .then(() => {
      console.log('Migration successfully completed.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
