import { query, pool } from '../../db.js';
import { logger } from '../../util/logger.js';
import config from '../../config.js';

/**
 * Idempotent Cars Module Schema Migration
 * Defines all vehicle inventory, catalog, inspection, expense, financing, and trade-in tables.
 * Safely extends leads, appointments, deals, saved_searches, and favorites.
 */
export async function runVehiclesMigration() {
  const agencyId = config.agencyId || 1;
  logger.info(`[Migrations] Running Cars Module Migration (Agency ID: ${agencyId})...`);

  // 1. Extensions
  await query(`CREATE EXTENSION IF NOT EXISTS pg_trgm;`);

  // 2. Makes & Models
  await query(`
    CREATE TABLE IF NOT EXISTS vehicle_makes (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      logo_url TEXT,
      sort_order INTEGER DEFAULT 0,
      active BOOLEAN DEFAULT true,
      created_at TIMESTAMPTZ DEFAULT now(),
      CONSTRAINT uq_vehicle_makes_slug UNIQUE (tenant_id, slug)
    );
    CREATE INDEX IF NOT EXISTS idx_vehicle_makes_tenant ON vehicle_makes(tenant_id, sort_order);
    CREATE INDEX IF NOT EXISTS idx_vehicle_makes_name_trgm ON vehicle_makes USING gin (name gin_trgm_ops);

    CREATE TABLE IF NOT EXISTS vehicle_models (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
      make_id INTEGER REFERENCES vehicle_makes(id) ON DELETE CASCADE NOT NULL,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      default_body_type TEXT,
      sort_order INTEGER DEFAULT 0,
      active BOOLEAN DEFAULT true,
      created_at TIMESTAMPTZ DEFAULT now(),
      CONSTRAINT uq_vehicle_models_slug UNIQUE (tenant_id, make_id, slug)
    );
    CREATE INDEX IF NOT EXISTS idx_vehicle_models_make ON vehicle_models(tenant_id, make_id, sort_order);
    CREATE INDEX IF NOT EXISTS idx_vehicle_models_name_trgm ON vehicle_models USING gin (name gin_trgm_ops);

    -- 3. Feature Catalog
    CREATE TABLE IF NOT EXISTS vehicle_feature_catalog (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
      key TEXT NOT NULL,
      label TEXT NOT NULL,
      category TEXT NOT NULL,
      icon TEXT,
      sort_order INTEGER DEFAULT 0,
      active BOOLEAN DEFAULT true,
      created_at TIMESTAMPTZ DEFAULT now(),
      CONSTRAINT uq_vehicle_features_key UNIQUE (tenant_id, key)
    );
    CREATE INDEX IF NOT EXISTS idx_vehicle_features_cat ON vehicle_feature_catalog(tenant_id, category, sort_order);
  `);

  // 4. Vehicles Core Table
  await query(`
    CREATE TABLE IF NOT EXISTS vehicles (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
      stock_no TEXT NOT NULL,
      slug TEXT NOT NULL,
      vin TEXT,
      plate_number TEXT,
      plate_region TEXT,
      make_id INTEGER REFERENCES vehicle_makes(id) ON DELETE SET NULL,
      model_id INTEGER REFERENCES vehicle_models(id) ON DELETE SET NULL,
      trim TEXT,
      year INTEGER,
      body_type TEXT,
      condition TEXT DEFAULT 'used' CHECK (condition IN ('new', 'used', 'certified')),
      origin TEXT DEFAULT 'local',
      mileage_km INTEGER DEFAULT 0,
      fuel_type TEXT,
      transmission TEXT,
      drivetrain TEXT,
      engine_cc INTEGER,
      power_hp INTEGER,
      battery_kwh NUMERIC,
      range_km INTEGER,
      charge_type TEXT,
      seats INTEGER,
      doors INTEGER,
      steering TEXT DEFAULT 'lhd',
      color_exterior TEXT,
      color_interior TEXT,
      duty_status TEXT DEFAULT 'tax_paid',
      ownership_doc_status TEXT,
      inspection_sticker_until DATE,
      accident_history TEXT DEFAULT 'none',
      owners_count INTEGER DEFAULT 1,
      price NUMERIC(14,2) NOT NULL DEFAULT 0,
      currency VARCHAR(10) DEFAULT 'ETB',
      original_price NUMERIC(14,2),
      price_negotiable BOOLEAN DEFAULT true,
      min_price NUMERIC(14,2),
      purchase_price NUMERIC(14,2),
      acquisition_type TEXT DEFAULT 'owned',
      consignor_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
      consignment_commission NUMERIC(6,2),
      description TEXT,
      highlights TEXT[] DEFAULT '{}',
      features TEXT[] DEFAULT '{}',
      video_url TEXT,
      location TEXT,
      latitude NUMERIC(10,6),
      longitude NUMERIC(10,6),
      status TEXT DEFAULT 'draft' CHECK (status IN ('draft','available','reserved','sold','on_hold','in_transit','archived')),
      published BOOLEAN DEFAULT false,
      featured BOOLEAN DEFAULT false,
      featured_until TIMESTAMPTZ,
      agent_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      views INTEGER DEFAULT 0,
      inquiries INTEGER DEFAULT 0,
      listed_at TIMESTAMPTZ,
      sold_at TIMESTAMPTZ,
      sold_price NUMERIC(14,2),
      search_tsv tsvector,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      CONSTRAINT uq_vehicles_stock_no UNIQUE (tenant_id, stock_no),
      CONSTRAINT uq_vehicles_slug UNIQUE (tenant_id, slug)
    );

    CREATE INDEX IF NOT EXISTS idx_vehicles_tenant ON vehicles(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_vehicles_status_pub ON vehicles(tenant_id, status, published);
    CREATE INDEX IF NOT EXISTS idx_vehicles_make_model ON vehicles(tenant_id, make_id, model_id);
    CREATE INDEX IF NOT EXISTS idx_vehicles_year ON vehicles(tenant_id, year);
    CREATE INDEX IF NOT EXISTS idx_vehicles_price ON vehicles(tenant_id, price);
    CREATE INDEX IF NOT EXISTS idx_vehicles_mileage ON vehicles(tenant_id, mileage_km);
    CREATE INDEX IF NOT EXISTS idx_vehicles_body ON vehicles(tenant_id, body_type);
    CREATE INDEX IF NOT EXISTS idx_vehicles_fuel ON vehicles(tenant_id, fuel_type);
    CREATE INDEX IF NOT EXISTS idx_vehicles_tsv ON vehicles USING GIN(search_tsv);
    CREATE INDEX IF NOT EXISTS idx_vehicles_features ON vehicles USING GIN(features);
  `);

  // 5. Updated_at & Search TSV Triggers for Vehicles
  await query(`
    CREATE OR REPLACE FUNCTION set_vehicle_updated_at() RETURNS trigger AS $$
    BEGIN
      NEW.updated_at = now();
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    DROP TRIGGER IF EXISTS trg_vehicles_updated ON vehicles;
    CREATE TRIGGER trg_vehicles_updated BEFORE UPDATE ON vehicles
      FOR EACH ROW EXECUTE FUNCTION set_vehicle_updated_at();

    CREATE OR REPLACE FUNCTION vehicles_search_tsv_update() RETURNS trigger AS $$
    BEGIN
      NEW.search_tsv := setweight(to_tsvector('simple', COALESCE(NEW.stock_no, '')), 'A') ||
                        setweight(to_tsvector('simple', COALESCE(NEW.trim, '')), 'A') ||
                        setweight(to_tsvector('simple', COALESCE(NEW.year::text, '')), 'B') ||
                        setweight(to_tsvector('simple', COALESCE(NEW.body_type, '')), 'B') ||
                        setweight(to_tsvector('simple', COALESCE(NEW.fuel_type, '')), 'B') ||
                        setweight(to_tsvector('simple', COALESCE(NEW.color_exterior, '')), 'C') ||
                        setweight(to_tsvector('simple', COALESCE(NEW.location, '')), 'C') ||
                        setweight(to_tsvector('simple', COALESCE(NEW.description, '')), 'D');
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    DROP TRIGGER IF EXISTS trg_vehicles_tsv ON vehicles;
    CREATE TRIGGER trg_vehicles_tsv BEFORE INSERT OR UPDATE ON vehicles
      FOR EACH ROW EXECUTE FUNCTION vehicles_search_tsv_update();
  `);

  // 6. Supporting Tables
  await query(`
    -- Inspections
    CREATE TABLE IF NOT EXISTS vehicle_inspections (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
      vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE CASCADE NOT NULL,
      inspected_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      inspected_at TIMESTAMPTZ DEFAULT now(),
      overall_score NUMERIC(4,1),
      checklist JSONB DEFAULT '{}',
      notes TEXT,
      show_publicly BOOLEAN DEFAULT false,
      report_file_id INTEGER REFERENCES files(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_vehicle_inspections_veh ON vehicle_inspections(tenant_id, vehicle_id);

    -- Expenses
    CREATE TABLE IF NOT EXISTS vehicle_expenses (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
      vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE CASCADE NOT NULL,
      category TEXT NOT NULL,
      amount NUMERIC(14,2) NOT NULL DEFAULT 0,
      currency VARCHAR(10) DEFAULT 'ETB',
      paid_at DATE DEFAULT CURRENT_DATE,
      vendor TEXT,
      notes TEXT,
      receipt_file_id INTEGER REFERENCES files(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_vehicle_expenses_veh ON vehicle_expenses(tenant_id, vehicle_id);

    -- Price History
    CREATE TABLE IF NOT EXISTS vehicle_price_history (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
      vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE CASCADE NOT NULL,
      old_price NUMERIC(14,2) NOT NULL,
      new_price NUMERIC(14,2) NOT NULL,
      currency VARCHAR(10) DEFAULT 'ETB',
      changed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      changed_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_vehicle_price_history_veh ON vehicle_price_history(tenant_id, vehicle_id);

    -- Finance Partners
    CREATE TABLE IF NOT EXISTS vehicle_finance_partners (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
      name TEXT NOT NULL,
      type TEXT DEFAULT 'bank',
      logo_url TEXT,
      min_down_payment_pct NUMERIC(5,2) DEFAULT 20.00,
      max_term_months INTEGER DEFAULT 60,
      interest_rate_pct NUMERIC(5,2) DEFAULT 18.00,
      notes TEXT,
      sort_order INTEGER DEFAULT 0,
      active BOOLEAN DEFAULT true,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_vehicle_fin_partners ON vehicle_finance_partners(tenant_id, active, sort_order);

    -- Trade-in / Valuation Requests
    CREATE TABLE IF NOT EXISTS vehicle_trade_in_requests (
      id SERIAL PRIMARY KEY,
      tenant_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE DEFAULT 1,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      make TEXT NOT NULL,
      model TEXT NOT NULL,
      year INTEGER,
      mileage_km INTEGER,
      condition TEXT,
      expected_price NUMERIC(14,2),
      notes TEXT,
      status TEXT DEFAULT 'new' CHECK (status IN ('new','reviewing','inspected','offer_made','accepted','rejected','converted')),
      valuation_amount NUMERIC(14,2),
      assigned_agent_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
      interested_vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_vehicle_trade_ins_status ON vehicle_trade_in_requests(tenant_id, status);
  `);

  // 7. Extend Existing Tables Safely & Guarded
  await query(`
    -- Leads
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS interest_type TEXT DEFAULT 'property';
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS interested_vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE SET NULL;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS trade_in_details JSONB;
    ALTER TABLE leads ADD COLUMN IF NOT EXISTS wants_financing BOOLEAN DEFAULT false;

    DO $$
    BEGIN
      ALTER TABLE leads DROP CONSTRAINT IF EXISTS leads_interest_type_check;
      ALTER TABLE leads ADD CONSTRAINT leads_interest_type_check CHECK (interest_type IN ('property', 'project', 'vehicle'));
    EXCEPTION WHEN OTHERS THEN NULL;
    END $$;

    -- Appointments (Test Drives)
    ALTER TABLE appointments ADD COLUMN IF NOT EXISTS vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE SET NULL;
    ALTER TABLE appointments ADD COLUMN IF NOT EXISTS driver_license_checked BOOLEAN DEFAULT false;

    DO $$
    BEGIN
      ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_type_check;
      ALTER TABLE appointments ADD CONSTRAINT appointments_type_check CHECK (type IN ('viewing', 'meeting', 'call', 'test_drive', 'other'));
    EXCEPTION WHEN OTHERS THEN NULL;
    END $$;

    -- Deals (Vehicle Pipeline)
    ALTER TABLE deals ADD COLUMN IF NOT EXISTS vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE SET NULL;
    ALTER TABLE deals ADD COLUMN IF NOT EXISTS pipeline TEXT NOT NULL DEFAULT 'property';

    DO $$
    BEGIN
      ALTER TABLE deals DROP CONSTRAINT IF EXISTS deals_pipeline_check;
      ALTER TABLE deals ADD CONSTRAINT deals_pipeline_check CHECK (pipeline IN ('property', 'vehicle'));

      ALTER TABLE deals DROP CONSTRAINT IF EXISTS deals_stage_check;
      ALTER TABLE deals ADD CONSTRAINT deals_stage_check CHECK (stage IN (
        'new','qualified','viewing','negotiation','agreement','closed_won','closed_lost',
        'inquiry','test_drive','deposit_received','paperwork','paid','delivered','lost'
      ));
    EXCEPTION WHEN OTHERS THEN NULL;
    END $$;

    -- Saved Searches
    ALTER TABLE saved_searches ADD COLUMN IF NOT EXISTS module TEXT NOT NULL DEFAULT 'property';
    ALTER TABLE saved_searches ADD COLUMN IF NOT EXISTS notified_vehicle_ids INTEGER[] DEFAULT '{}';

    DO $$
    BEGIN
      ALTER TABLE saved_searches DROP CONSTRAINT IF EXISTS saved_searches_module_check;
      ALTER TABLE saved_searches ADD CONSTRAINT saved_searches_module_check CHECK (module IN ('property', 'vehicle'));
    EXCEPTION WHEN OTHERS THEN NULL;
    END $$;

    -- Favorites (Staff)
    ALTER TABLE favorites ALTER COLUMN property_id DROP NOT NULL;
    ALTER TABLE favorites ADD COLUMN IF NOT EXISTS vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE CASCADE;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_fav_client_vehicle ON favorites(client_id, vehicle_id) WHERE vehicle_id IS NOT NULL;

    DO $$
    BEGIN
      ALTER TABLE favorites DROP CONSTRAINT IF EXISTS chk_fav_target;
      ALTER TABLE favorites ADD CONSTRAINT chk_fav_target CHECK (
        (property_id IS NOT NULL AND vehicle_id IS NULL) OR
        (property_id IS NULL AND vehicle_id IS NOT NULL)
      );
    EXCEPTION WHEN OTHERS THEN NULL;
    END $$;

    -- Client Favorites (Portal)
    ALTER TABLE client_favorites ALTER COLUMN property_id DROP NOT NULL;
    ALTER TABLE client_favorites ADD COLUMN IF NOT EXISTS vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE CASCADE;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_cf_client_vehicle ON client_favorites(client_id, vehicle_id) WHERE vehicle_id IS NOT NULL;

    DO $$
    BEGIN
      ALTER TABLE client_favorites DROP CONSTRAINT IF EXISTS chk_cf_target;
      ALTER TABLE client_favorites ADD CONSTRAINT chk_cf_target CHECK (
        (property_id IS NOT NULL AND vehicle_id IS NULL) OR
        (property_id IS NULL AND vehicle_id IS NOT NULL)
      );
    EXCEPTION WHEN OTHERS THEN NULL;
    END $$;
  `);

  // 8. Module Settings Defaults (Idempotent)
  const safeAgencyId = parseInt(agencyId, 10) || 1;
  await query(`
    INSERT INTO settings (tenant_id, key, value, updated_at)
    SELECT ${safeAgencyId}, 'modules.cars_enabled', 'false'::jsonb, now()
    WHERE NOT EXISTS (SELECT 1 FROM settings WHERE tenant_id = ${safeAgencyId} AND key = 'modules.cars_enabled');

    INSERT INTO settings (tenant_id, key, value, updated_at)
    SELECT ${safeAgencyId}, 'cars.settings', '{"defaultCurrency":"ETB","mileageUnit":"km","listingExpiryDays":90,"watermarkPhotos":false,"showVinPublicly":false,"showPlatePublicly":false,"showInspectionScorePublicly":true}'::jsonb, now()
    WHERE NOT EXISTS (SELECT 1 FROM settings WHERE tenant_id = ${safeAgencyId} AND key = 'cars.settings');

    INSERT INTO settings (tenant_id, key, value, updated_at)
    SELECT ${safeAgencyId}, 'cars.landing', '{"heroTitle":"Find Your Perfect Car with Confidence","heroSubtitle":"Verified inventory, inspected quality, and transparent pricing in Addis Ababa.","budgetRanges":[{"label":"Under 1M ETB","max":1000000},{"label":"1M - 2M ETB","min":1000000,"max":2000000},{"label":"2M - 4M ETB","min":2000000,"max":4000000},{"label":"4M+ ETB","min":4000000}],"contactChannels":{"phone":"+251911000000","whatsapp":"+251911000000","telegram":"propertee_cars"}}'::jsonb, now()
    WHERE NOT EXISTS (SELECT 1 FROM settings WHERE tenant_id = ${safeAgencyId} AND key = 'cars.landing');
  `);

  logger.info('[Migrations] ✅ Cars Module migration completed successfully.');
}
