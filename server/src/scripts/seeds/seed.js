/**
 * Single-Agency CRM Database Seeder
 * Creates the agency (NATSTONE HOMES, tenant_id = 1) and ONE primary admin user.
 * Optional demo properties, team members, and leads can be seeded via:
 *   node src/scripts/seeds/seed.js --with-demo
 * or setting SEED_DEMO_DATA=true.
 */
import bcrypt from 'bcryptjs';
import config from '../../config.js';
import { pool } from '../../db.js';
import { seedDevelopmentProjects } from './seed-development-projects.js';

function checkEnvironmentSafety() {
  const isProductionEnv = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER || process.env.VERCEL || process.env.FLY_APP_NAME || process.env.AWS_EXECUTION_ENV || process.env.IS_PRODUCTION);

  let host = config.db.host;
  if (config.db.connectionString) {
    try {
      const u = new URL(config.db.connectionString);
      host = u.hostname;
    } catch (_) {}
  }

  const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  const hasForceFlag = process.argv.includes('--force-destructive-seed');

  if (isProductionEnv || (!isLocalHost && !hasForceFlag)) {
    console.error('\n🚨 FATAL REFUSAL: Dangerous database seed prevented!');
    console.error(`- NODE_ENV: "${process.env.NODE_ENV}"`);
    console.error(`- Target DB host: "${host}"`);
    console.error('If this is intentionally a remote or staging database wipe, pass: --force-destructive-seed\n');
    process.exit(1);
  }
}

const nowMinus = (days) => new Date(Date.now() - days * 864e5);
const nowPlus = (days) => new Date(Date.now() + days * 864e5);
const iso = (d) => d.toISOString();
const at = (days, hour) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

async function seed() {
  checkEnvironmentSafety();

  const withDemo = process.argv.includes('--with-demo') || process.env.SEED_DEMO_DATA === 'true';
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@natstonehomes.com').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || 'AdminPassword123!';
  const agencyId = config.agencyId || 1;

  console.log(`\n🌱 Seeding Single-Agency CRM...`);
  console.log(`   Agency ID: ${agencyId}`);
  console.log(`   Admin Email: ${adminEmail}`);
  console.log(`   Include Demo Data: ${withDemo ? 'YES' : 'NO (pass --with-demo to enable)'}\n`);

  if (withDemo) {
    console.log('Clearing existing records for fresh demo seed...');
    await pool.query(`
      TRUNCATE activities, notifications, communications, maintenance, favorites,
               payments, transactions, appointments, tasks, deals, files, leads,
               clients, properties, settings, users, organizations
      RESTART IDENTITY CASCADE;
    `);
  }

  // 1. Ensure Agency exists (tenant_id = 1)
  console.log('• Setting up agency organization...');
  await pool.query(`
    INSERT INTO organizations (
      id, name, slug, email, phone, city, address, website, status, billing_model
    ) VALUES (
      $1, 'NATSTONE HOMES', 'natstone-homes', $2, '+251 91 123 4567',
      'Addis Ababa', 'Bole Airport Road, Downtown Plaza', 'https://natstonehomes.com', 'active', 'manual'
    )
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      slug = EXCLUDED.slug,
      status = 'active';
  `, [agencyId, adminEmail]);

  // Ensure sequence is aligned
  await pool.query(`SELECT setval(pg_get_serial_sequence('organizations', 'id'), GREATEST((SELECT COALESCE(MAX(id), 1) FROM organizations), $1))`, [agencyId]).catch(() => {});

  // 2. Create the Primary Agency Admin
  console.log('• Setting up primary admin account...');
  const adminPasswordHash = await bcrypt.hash(adminPassword, 10);
  const adminRes = await pool.query(`
    INSERT INTO users (
      name, email, password_hash, phone, role, title, tenant_id, active, permissions
    ) VALUES (
      'Agency Administrator', $1, $2, '+251 91 123 4567', 'admin', 'Principal Broker', $3, true, '["*"]'
    )
    ON CONFLICT (email) DO UPDATE SET
      role = 'admin',
      tenant_id = $3,
      active = true,
      permissions = '["*"]'
    RETURNING id;
  `, [adminEmail, adminPasswordHash, agencyId]);
  const primaryAdminId = adminRes.rows[0].id;

  // 3. Configure default settings
  const setting = (k, v) =>
    pool.query(`
      INSERT INTO settings (key, value, tenant_id)
      VALUES ($1, $2, $3)
      ON CONFLICT DO NOTHING
    `, [k, JSON.stringify(v), agencyId]);

  await setting('company', {
    name: 'NATSTONE HOMES',
    office: 'Addis Ababa Headquarters',
    email: adminEmail,
    phone: '+251 91 123 4567',
    address: 'Bole Airport Road, Downtown Plaza, Addis Ababa',
  });

  await setting('branding', {
    primaryColor: '#0066ff',
    secondaryColor: '#5c6b8c',
    tagline: 'Premier Real Estate Brokerage',
    aboutText: 'NATSTONE HOMES is a leading real estate brokerage and advisory firm.'
  });

  // 4. Optional Demo Data
  if (withDemo) {
    console.log('• Seeding demo team members...');
    const staffPw = await bcrypt.hash('StaffPassword123!', 10);
    const staff = await pool.query(
      `INSERT INTO users (name, email, password_hash, phone, role, title, avatar_url, commission_rate, tenant_id, active) VALUES
        ('Marcus Vale', 'marcus@crm.test', $1, '+251 91 555 0122', 'manager', 'Sales Manager', 'https://i.pravatar.cc/150?img=12', 2.50, $2, true),
        ('Elena Ruiz', 'elena@crm.test', $1, '+251 91 555 0133', 'agent', 'Senior Property Agent', 'https://i.pravatar.cc/150?img=32', 2.00, $2, true),
        ('David Okonkwo', 'david@crm.test', $1, '+251 91 555 0144', 'agent', 'Commercial Specialist', 'https://i.pravatar.cc/150?img=15', 2.00, $2, true),
        ('Priya Nair', 'priya@crm.test', $1, '+251 91 555 0155', 'accountant', 'Financial Controller', 'https://i.pravatar.cc/150?img=45', 0.00, $2, true)
       RETURNING id, role`,
      [staffPw, agencyId]
    );
    const [marcus, elena, david] = staff.rows.map((r) => r.id);

    console.log('• Seeding demo properties...');
    const props = await pool.query(
      `INSERT INTO properties
        (ref_code,title,type,listing_type,price,location,address,neighborhood,bedrooms,bathrooms,floor,size_sqft,year_built,parking,furnished,description,features,status,featured,published,views,inquiries,lead_source,latitude,longitude,agent_id,tenant_id)
       VALUES
        ('NAT-1001','The Hawthorne Luxury Villa','villa','sale',1240000,'Downtown','142 Hawthorne Blvd','Old Town',5,4,NULL,4200,2022,3,true,'A striking modern villa with open-plan living, chef''s kitchen and landscaped garden.','{"Garden","Pool","Smart Home","Fireplace"}','available',true,true,412,12,'website',9.0054,38.7852,$1,$5),
        ('NAT-1002','142 Birchwood Family Residence','house','sale',910000,'Northside','142 Birchwood Lane','Birchwood',4,3,NULL,3100,2020,2,false,'Charming family home on a quiet tree-lined street.','{"Backyard","Garage"}','available',false,true,205,6,'facebook',9.0150,38.7900,$1,$5),
        ('NAT-1003','88 Thorian Park Skyline View','apartment','sale',650000,'Midtown','88 Thorian Park Rd','Thorian Park',3,2,4,1800,2021,1,true,'Bright corner apartment with skyline views.','{"Balcony","Gym","Concierge"}','available',false,true,178,4,'instagram',9.0200,38.7700,$2,$5),
        ('NAT-1004','5 Linda Panoramic Estate','villa','sale',1100000,'Hillcrest','5 Linda Mansion Court','Hillcrest',6,5,NULL,5200,2019,4,true,'Grand mansion with panoramic views and private pool.','{"Pool","Home Theater","Wine Cellar"}','reserved',true,true,320,9,'referral',9.0300,38.7600,$2,$5),
        ('NAT-1005','Halbert Avenue Penthouse Loft','apartment','rent',3200,'Downtown','12 Halbert Avenue','Old Town',2,2,7,1400,2023,1,true,'Industrial-chic loft in the heart of downtown.','{"Loft","Gym","Parking"}','available',false,true,510,15,'website',9.0060,38.7840,$3,$5),
        ('NAT-1006','Bole Commercial Office Floor','office','rent',5400,'Business District','300 Bole Road','Bole CBD',NULL,2,10,3200,2022,10,false,'Premium office floor with executive meeting suites.','{"Fiber","Parking","24/7 Access"}','available',false,true,64,1,'website',9.0080,38.7810,$3,$5)
       RETURNING id`,
      [primaryAdminId, elena.id, david.id, marcus.id, agencyId]
    );
    const P = props.rows.map((r) => r.id);

    console.log('• Seeding demo clients...');
    const clients = await pool.query(
      `INSERT INTO clients (name,type,phone,email,address,notes,assigned_agent_id,tenant_id) VALUES
        ('Amelia Chen','buyer','+1 202 555 0201','amelia.chen@example.com','12 Elm St','Looking for a 4-5 bed family home.',$1,$3),
        ('Nathan Rivers','seller','+1 202 555 0202','nathan.rivers@example.com','88 Oak Ave','Selling prime investment property.',$1,$3),
        ('Marta Germanrin','buyer','+1 202 555 0203','marta.g@example.com','5 Pine Rd','Relocating, wants downtown penthouse.',$2,$3)
       RETURNING id`,
      [primaryAdminId, elena.id, agencyId]
    );
    const C = clients.rows.map((r) => r.id);

    console.log('• Seeding demo leads...');
    await pool.query(
      `INSERT INTO leads (name,phone,email,source,interested_property_id,property_type,budget_min,budget_max,preferred_location,intent,status,score,assigned_agent_id,notes,tenant_id) VALUES
        ('Dawit Tadesse','+251 91 555 0301','dawit.t@example.com','website',$1,'villa',800000,1300000,'Downtown','buy','viewing',92,$2,'Requested weekend private showing.',$3),
        ('Sara Bekele','+251 91 555 0302','sara.b@example.com','portal',$2,'apartment',500000,700000,'Midtown','buy','contacted',85,$2,'Requested brochure and payment plan details.',$3)`,
      [P[0], P[2], agencyId]
    );

    console.log('• Seeding development projects...');
    await seedDevelopmentProjects();
  }

  console.log('\n✅ Single-Agency CRM Database seed complete!');
  console.log(`   Admin Login: ${adminEmail}`);
  console.log(`   Password:    ${adminPassword}`);
  console.log('========================================================\n');
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('✗ Seed failed:', err);
    process.exit(1);
  });
