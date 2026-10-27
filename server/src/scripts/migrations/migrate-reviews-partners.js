import { pool, query } from '../../db.js';

export async function runMigration() {
  console.log('Running migration: create partners and reviews tables...');

  await query(`
    CREATE TABLE IF NOT EXISTS partners (
      id            SERIAL PRIMARY KEY,
      name          TEXT NOT NULL,
      logo_url      TEXT,
      website_url   TEXT,
      category      TEXT DEFAULT 'agency',
      display_order INTEGER NOT NULL DEFAULT 0,
      visible       BOOLEAN NOT NULL DEFAULT true,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    ALTER TABLE partners ADD COLUMN IF NOT EXISTS logo_url TEXT;
    ALTER TABLE partners ADD COLUMN IF NOT EXISTS website_url TEXT;
    ALTER TABLE partners ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'agency';
    ALTER TABLE partners ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE partners ADD COLUMN IF NOT EXISTS visible BOOLEAN NOT NULL DEFAULT true;

    CREATE TABLE IF NOT EXISTS reviews (
      id            SERIAL PRIMARY KEY,
      reviewer_name TEXT NOT NULL,
      reviewer_email TEXT,
      reviewer_phone TEXT,
      reviewer_type TEXT NOT NULL DEFAULT 'buyer'
                    CHECK (reviewer_type IN ('buyer','seller','tenant','landlord','owner','investor','agent','partner','client','other')),
      rating        INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
      comment       TEXT NOT NULL,
      target_type   TEXT NOT NULL DEFAULT 'agency'
                    CHECK (target_type IN ('property','agent','service','agency')),
      target_id     INTEGER,
      target_title  TEXT,
      status        TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','approved','rejected','hidden')),
      featured      BOOLEAN NOT NULL DEFAULT false,
      avatar_url    TEXT,
      verified      BOOLEAN NOT NULL DEFAULT false,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS reviewer_email TEXT;
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS reviewer_phone TEXT;
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS reviewer_type TEXT NOT NULL DEFAULT 'buyer';
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS target_type TEXT NOT NULL DEFAULT 'agency';
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS target_id INTEGER;
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS target_title TEXT;
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending';
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS featured BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS avatar_url TEXT;
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS verified BOOLEAN NOT NULL DEFAULT false;

    CREATE INDEX IF NOT EXISTS idx_reviews_status ON reviews(status);
    CREATE INDEX IF NOT EXISTS idx_reviews_target ON reviews(target_type, target_id);
    CREATE INDEX IF NOT EXISTS idx_reviews_featured ON reviews(featured);
  `);

  // Check if partners table has records
  const { rows: partnerRows } = await query('SELECT COUNT(*)::int AS count FROM partners');
  if (partnerRows[0].count === 0) {
    console.log('Seeding initial partners...');
    const partnersData = [
      ['Stonegate Architecture & Design', 'https://stonegate-design.com', 'Architecture & Master Planning', 1, true],
      ['Apex Property Title & Escrow', 'https://apextitle.com', 'Escrow & Closing Legal Services', 2, true],
      ['Horizon Mortgage & Capital', 'https://horizonmortgage.com', 'Premier Residential Lending', 3, true],
      ['Metropolitan Legal Advisory', 'https://metropolitanlegal.com', 'Commercial & Real Estate Law', 4, true],
      ['Vanguard Property Inspections', 'https://vanguardinspections.com', 'Certified Structural Inspections', 5, true],
      ['Terra Construction & Development', 'https://terraconstruct.com', 'Luxury Building & Remodeling', 6, true],
      ['BlueSky Aerial & Virtual Tours', 'https://blueskyaerial.com', '3D Matterport & Drone Imaging', 7, true],
      ['Beacon Land Surveyors', 'https://beaconsurvey.com', 'Topographical & Boundary Surveys', 8, true],
    ];

    for (const [name, website_url, category, display_order, visible] of partnersData) {
      await query(
        `INSERT INTO partners (name, website_url, category, display_order, visible)
         VALUES ($1, $2, $3, $4, $5)`,
        [name, website_url, category, display_order, visible]
      );
    }
    console.log(`✓ Seeded ${partnersData.length} partners.`);
  }

  // Check if reviews table has records
  const { rows: reviewRows } = await query('SELECT COUNT(*)::int AS count FROM reviews');
  if (reviewRows[0].count === 0) {
    console.log('Seeding initial approved reviews...');
    const reviewsData = [
      [
        'David & Elena Vance',
        'david.vance@example.com',
        '+1 (310) 555-0142',
        'buyer',
        5,
        'NATSTONE HOMES made our residential acquisition completely transparent. From the first virtual tour to the escrow closing, their advisors provided institutional-grade market data, prompt communication, and flawless execution.',
        'agency',
        null,
        'NATSTONE HOMES Advisory',
        'approved',
        true,
        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
        true,
      ],
      [
        'Robert Sterling',
        'rsterling@sterlingholdings.com',
        '+1 (202) 555-0199',
        'seller',
        5,
        'Selling our luxury estate required discreet representation and thoroughly vetted buyers. NATSTONE HOMES matched us with qualified purchasers within three weeks and closed above our reserve price without complications.',
        'property',
        null,
        'Sunset Hill Estate',
        'approved',
        true,
        'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80',
        true,
      ],
      [
        'Kassahun Tadesse',
        'kassahun@tadesseinvestments.com',
        '+1 (415) 555-0188',
        'investor',
        5,
        'Their multi-property portfolio tracking and live market telemetry gave our investment group complete visibility over yield, valuation trends, and lease performance. The best real estate platform we have partnered with.',
        'service',
        null,
        'Asset Portfolio Management',
        'approved',
        true,
        'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=300&q=80',
        true,
      ],
      [
        'Sophia Laurent',
        'sophia.laurent@luxliving.org',
        '+1 (212) 555-0174',
        'tenant',
        5,
        'Relocating our family internationally seemed daunting, but the NATSTONE team coordinated every document, lease condition, and key handover effortlessly. Truly a five-star white-glove concierge experience.',
        'agency',
        null,
        'NATSTONE Concierge Services',
        'approved',
        true,
        'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=300&q=80',
        true,
      ],
      [
        'Michael Chen',
        'mchen@metrodevelopment.com',
        '+1 (650) 555-0163',
        'partner',
        5,
        'As an independent architectural developer, showcasing our projects through NATSTONE HOMES’s multi-tenant ecosystem expanded our buyer reach exponentially. Their staff professionalism and client integrity are unmatched.',
        'agency',
        null,
        'Developer Partnership Program',
        'approved',
        true,
        'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?auto=format&fit=crop&w=300&q=80',
        true,
      ],
    ];

    for (const r of reviewsData) {
      await query(
        `INSERT INTO reviews (
          reviewer_name, reviewer_email, reviewer_phone, reviewer_type, rating,
          comment, target_type, target_id, target_title, status, featured,
          avatar_url, verified
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        r
      );
    }
    console.log(`✓ Seeded ${reviewsData.length} approved reviews.`);
  }

  console.log('Migration completed successfully.');
}

export const runReviewsPartnersMigration = runMigration;

// Run immediately if executed directly
if (process.argv[1]?.endsWith('migrate-reviews-partners.js')) {
  runMigration()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
