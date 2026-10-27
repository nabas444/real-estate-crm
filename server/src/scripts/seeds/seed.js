/**
 * Seeds demo data so the CRM looks populated on first run
 * (matches the names shown in the dashboard design).
 * Usage:  npm run db:seed
 */
import bcrypt from 'bcryptjs';
import config from '../../config.js';
import { pool } from '../../db.js';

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
    console.error('Seeding database truncates existing tables and inserts demo records with sample passwords.');
    console.error('If this is intentionally a remote or staging database wipe, you must explicitly pass: --force-destructive-seed\n');
    process.exit(1);
  }
}

const nowMinus = (days) => new Date(Date.now() - days * 864e5);
const nowPlus = (days) => new Date(Date.now() + days * 864e5);
const iso = (d) => d.toISOString();
// ISO timestamp `days` from now at the given local `hour`.
const at = (days, hour) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

async function seed() {
  checkEnvironmentSafety();
  console.log('Clearing existing data...');
  await pool.query(`
    TRUNCATE activities, notifications, communications, maintenance, favorites,
             payments, transactions, appointments, tasks, deals, files, leads,
             clients, properties, settings, users
    RESTART IDENTITY CASCADE;
  `);

  // ── Users ────────────────────────────────────────────────────────────────
  const pw = await bcrypt.hash('password123', 10);
  const adminPw = await bcrypt.hash('admin123', 10);

  const users = await pool.query(
    `INSERT INTO users (name, email, password_hash, phone, role, title, avatar_url, commission_rate, tenant_id) VALUES
      ('Sarah Coldwell','admin@crm.test',$1,'+1 202 555 0111','admin','Senior Broker','https://i.pravatar.cc/150?img=47',3.00, 1),
      ('Marcus Vale','marcus@crm.test',$2,'+1 202 555 0122','manager','Sales Manager','https://i.pravatar.cc/150?img=12',2.50, 1),
      ('Elena Ruiz','elena@crm.test',$2,'+1 202 555 0133','agent','Property Agent','https://i.pravatar.cc/150?img=32',2.00, 1),
      ('David Okonkwo','david@crm.test',$2,'+1 202 555 0144','agent','Property Agent','https://i.pravatar.cc/150?img=15',2.00, 1),
      ('Priya Nair','priya@crm.test',$2,'+1 202 555 0155','accountant','Accountant','https://i.pravatar.cc/150?img=45',0.00, 1)
     RETURNING id, role`,
    [adminPw, pw]
  );
  const [sarah, marcus, elena, david] = users.rows.map((r) => r.id);

  // Ensure SaaS platform owner exists
  await pool.query(
    `INSERT INTO users (name, email, password_hash, phone, role, title, tenant_id, active)
     VALUES ('Platform Owner', 'superadmin@natstonehomes.com', $1, '+1 (202) 555-0001', 'super_admin', 'SaaS Platform Super Admin', NULL, true)
     ON CONFLICT (email) DO NOTHING;`,
    [adminPw]
  );

  // ── Properties ───────────────────────────────────────────────────────────
  const props = await pool.query(
    `INSERT INTO properties
      (ref_code,title,type,listing_type,price,location,address,neighborhood,bedrooms,bathrooms,floor,size_sqft,year_built,parking,furnished,description,features,status,featured,published,views,inquiries,lead_source,latitude,longitude,agent_id)
     VALUES
      ('HV-1001','The Hawthorne Residence','villa','sale',1240000,'Downtown','142 Hawthorne Blvd','Old Town',5,4,NULL,4200,2019,3,true,'A striking modern villa with open-plan living, chef''s kitchen and landscaped garden.','{"Garden","Pool","Smart Home","Fireplace"}','available',true,true,412,12,'website',38.9072,-77.0369,$1),
      ('HV-1002','142 Birchwood Lane','house','sale',910000,'Northside','142 Birchwood Lane','Birchwood',4,3,NULL,3100,2015,2,false,'Charming family home on a quiet tree-lined street.','{"Backyard","Garage"}','available',false,true,205,6,'facebook',38.9200,-77.0500,$1),
      ('HV-1003','88 Thorian Park Rd','apartment','sale',650000,'Midtown','88 Thorian Park Rd','Thorian Park',3,2,4,1800,2018,1,true,'Bright corner apartment with skyline views.','{"Balcony","Gym","Concierge"}','available',false,true,178,4,'instagram',38.9010,-77.0300,$3),
      ('HV-1004','5 Linda Mansion Court','villa','sale',1100000,'Hillcrest','5 Linda Mansion Court','Hillcrest',6,5,NULL,5200,2012,4,true,'Grand mansion with panoramic views and private pool.','{"Pool","Home Theater","Wine Cellar"}','reserved',true,true,320,9,'referral',38.9300,-77.0600,$3),
      ('HV-1005','22 Villa Mary Avenue','house','sale',710000,'Westend','22 Villa Mary Avenue','Westend',4,2,NULL,2600,2010,2,false,'Renovated townhouse close to schools and parks.','{"Renovated","Garden"}','available',false,true,142,3,'walk_in',38.9100,-77.0700,$4),
      ('HV-1006','Mandragora Manor','villa','sale',1050000,'Lakeside','9 Mandragora Way','Lakeside',5,4,NULL,4600,2016,3,true,'Lakefront manor with dock and boathouse.','{"Waterfront","Dock","Garden"}','available',true,true,289,8,'website',38.9400,-77.0200,$4),
      ('HV-1007','Halbert Avenue Loft','apartment','rent',3200,'Downtown','12 Halbert Avenue','Old Town',2,2,7,1400,2020,1,true,'Industrial-chic loft in the heart of downtown.','{"Loft","Gym","Parking"}','rented',false,true,510,15,'tiktok',38.9060,-77.0350,$3),
      ('HV-1008','Pomeroy Estate','building','sale',3400000,'Riverside','1 Pomeroy Estate','Riverside',12,10,NULL,14000,2008,20,false,'Multi-unit investment building with strong rental yield.','{"Investment","Elevator","Parking"}','pending',false,true,96,2,'referral',38.9500,-77.0100,$2),
      ('HV-1009','Cedar Point Office','office','rent',5400,'Business District','300 Cedar Point','CBD',NULL,2,10,3200,2017,10,false,'Premium office floor with meeting rooms and city views.','{"Fiber","Parking","24/7 Access"}','available',false,true,64,1,'website',38.8990,-77.0250,$2),
      ('HV-1010','Sunset Land Parcel','land','sale',480000,'Outskirts','Lot 44 Sunset Rd','Sunset Valley',NULL,NULL,NULL,43560,NULL,0,false,'Prime buildable land with road access and utilities nearby.','{"Buildable","Utilities"}','available',false,true,38,0,'other',38.8800,-77.0900,$4),
      ('HV-1011','Maple Court Shop','shop','rent',2100,'Market Street','56 Maple Court','Market Row',NULL,1,1,900,2005,0,false,'High-footfall retail unit on Market Street.','{"Storefront","Storage"}','available',false,true,54,2,'phone',38.9080,-77.0410,$3),
      ('HV-1012','Grove Warehouse','warehouse','rent',8800,'Industrial Park','88 Grove Rd','Industrial Park',NULL,2,NULL,22000,2011,15,false,'Logistics warehouse with loading docks.','{"Loading Dock","High Ceiling"}','sold',false,true,41,1,'referral',38.8700,-77.1000,$2)
     RETURNING id`,
    [sarah, marcus, elena, david]
  );
  const P = props.rows.map((r) => r.id);

  // Property photos (using stable Unsplash images so galleries render immediately)
  const photo = (pid, url, order) =>
    pool.query(
      `INSERT INTO files (original_name,stored_name,url,mime_type,size,entity_type,entity_id,category,sort_order,uploaded_by)
       VALUES ($1,$2,$3,'image/jpeg',0,'property',$4,'photo',$5,$6)`,
      [`photo-${order}.jpg`, `seed-${pid}-${order}.jpg`, url, pid, order, sarah]
    );
  const galleries = [
    'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1580587771525-78b9dba3b914?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1523217582562-09d0def993a6?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1570129477492-45c003edd2be?auto=format&fit=crop&w=1000&q=80',
    'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1000&q=80',
  ];
  for (let i = 0; i < P.length; i++) {
    await photo(P[i], galleries[i % galleries.length], 0);
    await photo(P[i], galleries[(i + 2) % galleries.length], 1);
  }

  // ── Clients ──────────────────────────────────────────────────────────────
  const clients = await pool.query(
    `INSERT INTO clients (name,type,phone,email,address,notes,assigned_agent_id) VALUES
      ('Amelia Chen','buyer','+1 202 555 0201','amelia.chen@example.com','12 Elm St','Looking for a 4-5 bed family home, budget ~$850k.',$1),
      ('Nathan Rivers','seller','+1 202 555 0202','nathan.rivers@example.com','88 Oak Ave','Selling investment property.',$2),
      ('Marta Germanrin','buyer','+1 202 555 0203','marta.g@example.com','5 Pine Rd','Relocating, wants downtown apartment.',$3),
      ('Priya Sharma','investor','+1 202 555 0204','priya.s@example.com','44 Maple Dr','Portfolio investor, cash buyer.',$3),
      ('James Okoro','landlord','+1 202 555 0205','james.o@example.com','9 Birch Ln','Owns 3 rental units.',$4),
      ('Lucia Fontana','tenant','+1 202 555 0206','lucia.f@example.com','12 Halbert Ave','Rents Halbert Avenue loft.',$3)
     RETURNING id`,
    [elena, marcus, elena, david]
  );
  const C = clients.rows.map((r) => r.id);

  // ── Leads ────────────────────────────────────────────────────────────────
  await pool.query(
    `INSERT INTO leads (name,phone,email,source,interested_property_id,property_type,budget_min,budget_max,preferred_location,intent,status,score,assigned_agent_id,notes,last_contact,next_followup) VALUES
      ('Amelia Chen','+1 202 555 0201','amelia.chen@example.com','website',$5,'house',800000,900000,'Northside','buy','viewing',92,$1,'Wants viewing this weekend.',$9,$10),
      ('David Okafor','+1 202 555 0301','david.okafor@example.com','facebook',$6,'apartment',580000,660000,'Midtown','buy','contacted',78,$2,'Requested floor plans.',$9,$11),
      ('Marta Germanrin','+1 202 555 0203','marta.g@example.com','instagram',$7,'apartment',700000,800000,'Downtown','buy','interested',87,$3,'Prefers high floor.',$9,$10),
      ('Nathan Heavens','+1 202 555 0302','nathan.h@example.com','referral',$8,'villa',600000,700000,'Hillcrest','buy','new',76,$3,'New enquiry from referral.',NULL,$11),
      ('Priya Heretho','+1 202 555 0303','priya.h@example.com','tiktok',NULL,'house',500000,600000,'Westend','buy','negotiation',63,$4,'Negotiating price.',$9,$10),
      ('Omar Haddad','+1 202 555 0304','omar.h@example.com','walk_in',NULL,'shop',NULL,NULL,'Market Street','rent','new',40,$2,'Wants retail unit.',NULL,$11),
      ('Grace Miller','+1 202 555 0305','grace.m@example.com','youtube',NULL,'land',400000,500000,'Outskirts','buy','converted',88,$4,'Converted to client.',$9,NULL)`,
    [elena, marcus, elena, david, P[1], P[2], P[2], P[3], iso(nowMinus(2)), iso(nowPlus(1)), iso(nowPlus(3))]
  );

  // ── Deals (pipeline) ───────────────────────────────────────────────────
  await pool.query(
    `INSERT INTO deals (title,client_id,property_id,agent_id,stage,value,commission,expected_close,payment_status,notes) VALUES
      ('Chen — Birchwood Lane',$1,$7,$4,'viewing',910000,27300,$12,'pending','Client viewing scheduled.'),
      ('Germanrin — Thorian Park',$2,$8,$5,'negotiation',650000,13000,$13,'partial','Agreed in principle.'),
      ('Sharma — Pomeroy Estate',$3,$9,$6,'qualified',3400000,68000,$14,'pending','Investor due diligence.'),
      ('Rivers — Grove Warehouse',$3,$10,$6,'closed_won',880000,26400,$15,'paid','Closed and paid.'),
      ('Fontana — Halbert Loft',$3,$11,$5,'agreement',38400,1920,$13,'pending','Lease agreement drafting.'),
      ('Cold lead — Sunset Land',$3,$16,$6,'closed_lost',480000,0,$15,'pending','Lost to competitor.')`,
    [C[0], C[2], C[3], elena, elena, david, P[1], P[2], P[7], P[11], P[6], iso(nowPlus(20)), iso(nowPlus(10)), iso(nowPlus(40)), iso(nowMinus(15)), P[9]]
  );

  // ── Tasks ────────────────────────────────────────────────────────────────
  await pool.query(
    `INSERT INTO tasks (title,description,type,related_type,related_id,assigned_to,priority,status,due_date) VALUES
      ('Call Amelia Chen','Confirm weekend viewing','call','lead',1,$1,'high','pending',$4),
      ('Send floor plans to David','Email Thorian Park plans','email','lead',2,$2,'medium','pending',$5),
      ('Prepare lease agreement','Halbert Avenue loft','document','deal',5,$1,'high','pending',$4),
      ('Follow up after viewing','Birchwood Lane','follow_up','deal',1,$1,'medium','pending',$6),
      ('Payment reminder — Sharma','Deposit due','follow_up','client',4,$3,'high','pending',$4),
      ('Update listing photos','Villa Mary Avenue','general','property',5,$2,'low','completed',$7)`,
    [elena, marcus, david, iso(new Date(new Date().setHours(17, 0, 0, 0))), iso(nowPlus(1)), iso(nowPlus(2)), iso(nowMinus(3))]
  );

  // ── Appointments ─────────────────────────────────────────────────────────
  await pool.query(
    `INSERT INTO appointments (title,client_id,property_id,agent_id,starts_at,ends_at,location,type,status,notes) VALUES
      ('Viewing — Birchwood Lane',$1,$6,$4,$10,$11,'142 Birchwood Lane','viewing','confirmed','Bring brochure'),
      ('Viewing — Thorian Park',$2,$7,$5,$12,$13,'88 Thorian Park Rd','viewing','scheduled',''),
      ('Investor meeting — Pomeroy',$3,$8,$5,$14,$15,'Head office','meeting','scheduled','Due diligence docs'),
      ('Call — Halbert lease',$3,$9,$4,$16,$17,'Phone','call','completed','Discussed terms')`,
    [
      C[0], C[2], C[3], elena, david,
      P[1], P[2], P[7], P[6],
      at(0, 11), at(0, 12),
      at(1, 14), at(1, 15),
      at(2, 10), at(2, 11),
      at(-1, 16), at(-1, 17),
    ]
  );

  // ── Finance: transactions ────────────────────────────────────────────────
  await pool.query(
    `INSERT INTO transactions (kind,category,amount,date,description,agent_id,created_by) VALUES
      ('income','Commission',45000,CURRENT_DATE - 5,'Grove Warehouse sale commission',$3,$1),
      ('income','Rental income',3200,CURRENT_DATE - 3,'Halbert Avenue loft rent',$2,$1),
      ('income','Service fees',1500,CURRENT_DATE - 2,'Listing service fee',$2,$1),
      ('income','Commission',13000,CURRENT_DATE - 1,'Thorian Park partial commission',$2,$1),
      ('expense','Advertising',4200,CURRENT_DATE - 6,'Facebook & Instagram ads',$1,$1),
      ('expense','Office expenses',2600,CURRENT_DATE - 4,'Rent & utilities',$1,$1),
      ('expense','Transportation',800,CURRENT_DATE - 2,'Agent travel',$3,$1),
      ('expense','Agent commissions',6000,CURRENT_DATE - 1,'Agent payout',$1,$1)`,
    [sarah, marcus, elena]
  );

  // ── Finance: payments ──────────────────────────────────────────────────
  await pool.query(
    `INSERT INTO payments (client_id,property_id,deal_id,amount,method,due_date,paid_at,status,reference) VALUES
      ($1,$5,4,900000,'bank_transfer',CURRENT_DATE - 10,CURRENT_DATE - 8,'paid','TXN-9001'),
      ($2,$6,2,65000,'bank_transfer',CURRENT_DATE + 5,NULL,'partial','TXN-9002'),
      ($3,$7,3,340000,'cheque',CURRENT_DATE - 2,NULL,'overdue','TXN-9003'),
      ($4,$6,5,3840,'card',CURRENT_DATE + 3,NULL,'pending','TXN-9004')`,
    [C[0], C[2], C[3], C[5], P[11], P[2], P[7]]
  );

  // ── Communications ─────────────────────────────────────────────────────
  await pool.query(
    `INSERT INTO communications (client_id,lead_id,type,direction,subject,body,occurred_at,user_id) VALUES
      ($1,1,'call','outbound','Weekend viewing','Called client about the 4-bedroom home. Client requested viewing on Saturday.',$2,$4),
      ($1,1,'note',NULL,'Preferences','Wants parking and a garden. Budget flexible up to 900k.',$3,$4),
      (NULL,2,'email','outbound','Floor plans','Sent Thorian Park floor plans and price list.',$3,$4)`,
    [C[0], iso(nowMinus(1)), iso(nowMinus(2)), elena]
  );

  // ── Notifications ─────────────────────────────────────────────────────
  await pool.query(
    `INSERT INTO notifications (user_id,type,title,body,link) VALUES
      ($1,'lead','New lead assigned','Nathan Heavens (referral) is interested in a villa.','/leads'),
      ($1,'payment','Payment overdue','Sharma — Pomeroy Estate deposit is overdue.','/finance'),
      ($1,'appointment','Viewing today','Birchwood Lane viewing at 11:00 AM.','/calendar')`,
    [sarah]
  );

  // ── Activities ─────────────────────────────────────────────────────────
  await pool.query(
    `INSERT INTO activities (user_id,action,entity_type,entity_id,description,created_at) VALUES
      ($1,'create','property',1,'Sarah Coldwell added The Hawthorne Residence',$4),
      ($2,'update','property',12,'Marcus Vale changed Grove Warehouse status to Sold',$5),
      ($3,'create','lead',1,'Elena Ruiz added lead Amelia Chen',$6),
      ($1,'update','deal',4,'Sarah Coldwell closed deal Rivers — Grove Warehouse',$5)`,
    [sarah, marcus, elena, iso(nowMinus(1)), iso(nowMinus(2)), iso(nowMinus(3))]
  );

  // ── Settings ─────────────────────────────────────────────────────────
  const setting = (k, v) =>
    pool.query(`INSERT INTO settings (key,value) VALUES ($1,$2)`, [k, JSON.stringify(v)]);
  await setting('company', {
    name: 'Harrow & Vale Realty',
    office: 'Downtown Office',
    email: 'hello@harrowvale.test',
    phone: '+1 202 555 0100',
    address: '1 Market Street, Downtown',
  });
  await setting('currency', { code: 'USD', symbol: '$' });
  await setting('property_types', ['house', 'apartment', 'villa', 'land', 'office', 'shop', 'warehouse', 'building']);
  await setting('lead_sources', ['website', 'facebook', 'telegram', 'tiktok', 'instagram', 'youtube', 'referral', 'walk_in', 'phone', 'other']);
  await setting('expense_categories', ['Advertising', 'Transportation', 'Office expenses', 'Agent commissions', 'Maintenance', 'Utilities', 'Taxes/fees', 'Other']);
  await setting('income_categories', ['Property sales', 'Rental income', 'Commission', 'Service fees', 'Other income']);
  await setting('payment_methods', ['cash', 'bank_transfer', 'card', 'cheque', 'other']);

  // ── Provision SaaS Demo Tenant Agencies (Apex, Belvedere, Crestview) ────────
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

  for (const agency of testAgencies) {
    let tenantId;
    const { rows: existing } = await pool.query('SELECT id FROM organizations WHERE slug = $1', [agency.slug]);
    if (existing.length > 0) {
      tenantId = existing[0].id;
    } else {
      const { rows: created } = await pool.query(`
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

    const { rows: plan } = await pool.query('SELECT id FROM plans WHERE code = $1', [agency.plan_code]);
    if (plan.length > 0) {
      await pool.query(`
        INSERT INTO tenant_subscriptions (tenant_id, plan_id, billing_model, custom_price, custom_commission_rate, status, renewal_date, current_period_end)
        VALUES ($1, $2, $3, $4, $5, 'active', CURRENT_DATE + INTERVAL '1 month', CURRENT_DATE + INTERVAL '1 month')
        ON CONFLICT (tenant_id) DO UPDATE SET
          plan_id = EXCLUDED.plan_id,
          billing_model = EXCLUDED.billing_model,
          custom_price = EXCLUDED.custom_price,
          custom_commission_rate = EXCLUDED.custom_commission_rate;
      `, [tenantId, plan[0].id, agency.billing_model, agency.custom_price || null, agency.custom_commission_rate || null]);
    }

    let adminUserId;
    const { rows: adminRows } = await pool.query('SELECT id FROM users WHERE email = $1', [agency.admin.email]);
    if (adminRows.length > 0) {
      adminUserId = adminRows[0].id;
      await pool.query('UPDATE users SET tenant_id = $1, role = $2 WHERE id = $3', [tenantId, 'admin', adminUserId]);
    } else {
      const { rows: newAdmin } = await pool.query(`
        INSERT INTO users (name, email, password_hash, role, title, tenant_id, active)
        VALUES ($1, $2, $3, 'admin', 'Principal Agency Broker', $4, true)
        RETURNING id;
      `, [agency.admin.name, agency.admin.email, pw, tenantId]);
      adminUserId = newAdmin[0].id;
    }

    let agentUserId;
    const { rows: agentRows } = await pool.query('SELECT id FROM users WHERE email = $1', [agency.agent.email]);
    if (agentRows.length > 0) {
      agentUserId = agentRows[0].id;
      await pool.query('UPDATE users SET tenant_id = $1, role = $2 WHERE id = $3', [tenantId, 'agent', agentUserId]);
    } else {
      const { rows: newAgent } = await pool.query(`
        INSERT INTO users (name, email, password_hash, role, title, tenant_id, active)
        VALUES ($1, $2, $3, 'agent', 'Licensed Property Associate', $4, true)
        RETURNING id;
      `, [agency.agent.name, agency.agent.email, pw, tenantId]);
      agentUserId = newAgent[0].id;
    }

    const { rows: propCount } = await pool.query('SELECT COUNT(*)::int AS count FROM properties WHERE tenant_id = $1', [tenantId]);
    if (propCount[0].count === 0) {
      await pool.query(`
        INSERT INTO properties (ref_code, title, type, listing_type, price, location, address, bedrooms, bathrooms, size_sqft, status, published, tenant_id, agent_id)
        VALUES ($1, $2, 'house', 'sale', 1850000, $3, $4, 4, 3, 3400, 'available', true, $5, $6);
      `, [
        `EXCL-${tenantId}-101`,
        `${agency.name} Signature Residence`,
        agency.city,
        agency.address,
        tenantId,
        agentUserId,
      ]);

      await pool.query(`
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

      await pool.query(`
        INSERT INTO deals (title, stage, value, commission, tenant_id, agent_id)
        VALUES ($1, 'qualified', 1850000, 46250, $2, $3);
      `, [
        `${agency.name} Exclusive Deal #1`,
        tenantId,
        agentUserId,
      ]);

      await pool.query(`
        INSERT INTO transactions (kind, category, amount, description, tenant_id, agent_id, created_by)
        VALUES ('income', 'Commission', 46250, 'Escrow Closing Commission Fee', $1, $2, $3);
      `, [tenantId, agentUserId, adminUserId]);
    }
  }

  // ── Development Projects & Off-Plan Inventory ──────────────────────────────
  console.log('Seeding development projects and off-plan inventory...');
  const { rows: projCheck } = await pool.query('SELECT COUNT(*)::int AS count FROM development_projects WHERE tenant_id = 1');
  if (projCheck[0].count === 0) {
    // 1. Project for Natstone Homes (tenant 1)
    const { rows: [pinnacle] } = await pool.query(`
      INSERT INTO development_projects 
        (tenant_id, name, slug, description, project_type, status, developer, location, address, latitude, longitude,
         total_buildings, total_units, construction_progress, start_date, expected_completion_date, starting_price, currency,
         featured, published, lead_agent_id, amenities)
      VALUES 
        (1, 'The Pinnacle Heights', 'the-pinnacle-heights', 
         'An iconic 18-storey luxury residential and lifestyle development overlooking the city skyline.',
         'residential', 'under_development', 'Natstone Urban Developments', 'Bole Airport Road', 'Bole Sub-City, Addis Ababa',
         9.005401, 38.785210, 2, 144, 45, '2025-01-15', '2027-06-30', 250000, 'USD', true, true, $1,
         '{"Infinity Pool", "Fitness & Spa Center", "Underground Parking", "24/7 Concierge", "Rooftop Sky Lounge", "Solar Backup"}')
      RETURNING id;
    `, [sarah]);

    // 2. Phases
    const { rows: [phase1] } = await pool.query(`
      INSERT INTO development_phases (tenant_id, project_id, name, description, status, progress, start_date, expected_completion_date)
      VALUES (1, $1, 'Phase 1 - Substructure & Podium', 'Excavation, foundation piling, and podium retail structure', 'completed', 100, '2025-01-15', '2025-09-30')
      RETURNING id;
    `, [pinnacle.id]);

    const { rows: [phase2] } = await pool.query(`
      INSERT INTO development_phases (tenant_id, project_id, name, description, status, progress, start_date, expected_completion_date)
      VALUES (1, $1, 'Phase 2 - Tower Structural Framing', 'Core reinforced concrete and framing to level 18', 'in_progress', 65, '2025-10-01', '2026-08-30')
      RETURNING id;
    `, [pinnacle.id]);

    // 3. Buildings
    const { rows: [towerA] } = await pool.query(`
      INSERT INTO development_buildings (tenant_id, project_id, phase_id, name, building_code, floors, total_units, status, construction_progress)
      VALUES (1, $1, $2, 'Tower A - North Residences', 'T-A', 18, 72, 'under_development', 55)
      RETURNING id;
    `, [pinnacle.id, phase2.id]);

    const { rows: [towerB] } = await pool.query(`
      INSERT INTO development_buildings (tenant_id, project_id, phase_id, name, building_code, floors, total_units, status, construction_progress)
      VALUES (1, $1, $2, 'Tower B - South Residences', 'T-B', 18, 72, 'under_development', 35)
      RETURNING id;
    `, [pinnacle.id, phase2.id]);

    // 4. Payment Plans
    const { rows: [planMilestone] } = await pool.query(`
      INSERT INTO payment_plans 
        (tenant_id, project_id, name, description, deposit_percentage, construction_percentage, handover_percentage, post_handover_percentage, is_default, milestones)
      VALUES 
        (1, $1, 'Construction Milestone Plan (10/50/40)', 'Standard milestone plan tied to verified engineering milestones', 10.00, 50.00, 40.00, 0.00, true,
         '[{"name": "Booking Deposit", "percentage": 10}, {"name": "Foundation Slab", "percentage": 15}, {"name": "Structure Top-out", "percentage": 20}, {"name": "Facade & Glazing", "percentage": 15}, {"name": "Keys Handover", "percentage": 40}]'::jsonb)
      RETURNING id;
    `, [pinnacle.id]);

    // 5. Units (Properties attached to project)
    const { rows: [unit1] } = await pool.query(`
      INSERT INTO properties 
        (ref_code, title, type, listing_type, price, currency, location, address, bedrooms, bathrooms, floor, size_sqft,
         status, published, tenant_id, agent_id, project_id, building_id, phase_id, unit_number, unit_type, is_project_unit, development_status)
      VALUES 
        ('PNN-A-401', 'Pinnacle Tower A — Unit 401 (2-Bed Executive Suite)', 'apartment', 'sale', 275000, 'USD', 'Bole Airport Road', 'Bole Sub-City', 2, 2, 4, 1450,
         'available', true, 1, $1, $2, $3, $4, '401', '2B-Type', true, 'under_construction')
      RETURNING id;
    `, [elena, pinnacle.id, towerA.id, phase2.id]);

    const { rows: [unit2] } = await pool.query(`
      INSERT INTO properties 
        (ref_code, title, type, listing_type, price, currency, location, address, bedrooms, bathrooms, floor, size_sqft,
         status, published, tenant_id, agent_id, project_id, building_id, phase_id, unit_number, unit_type, is_project_unit, development_status)
      VALUES 
        ('PNN-A-502', 'Pinnacle Tower A — Unit 502 (3-Bed Corner Sky Suite)', 'apartment', 'sale', 380000, 'USD', 'Bole Airport Road', 'Bole Sub-City', 3, 3, 5, 2100,
         'reserved', true, 1, $1, $2, $3, $4, '502', '3B-Corner', true, 'under_construction')
      RETURNING id;
    `, [elena, pinnacle.id, towerA.id, phase2.id]);

    const { rows: [unit3] } = await pool.query(`
      INSERT INTO properties 
        (ref_code, title, type, listing_type, price, currency, location, address, bedrooms, bathrooms, floor, size_sqft,
         status, published, tenant_id, agent_id, project_id, building_id, phase_id, unit_number, unit_type, is_project_unit, development_status)
      VALUES 
        ('PNN-B-1801', 'Pinnacle Tower B — Penthouse 1801 (4-Bed Panoramic)', 'apartment', 'sale', 650000, 'USD', 'Bole Airport Road', 'Bole Sub-City', 4, 4.5, 18, 3400,
         'available', true, 1, $1, $2, $3, $4, '1801', 'Penthouse', true, 'under_construction')
      RETURNING id;
    `, [david, pinnacle.id, towerB.id, phase2.id]);

    // 6. Unit Reservation for unit2 (Unit 502)
    const { rows: clientRows } = await pool.query('SELECT id FROM clients WHERE tenant_id = 1 LIMIT 1');
    const firstClient = clientRows[0]?.id;
    if (firstClient) {
      await pool.query(`
        INSERT INTO unit_reservations 
          (tenant_id, project_id, property_id, client_id, agent_id, payment_plan_id, reservation_fee, agreed_price, status, reservation_date, notes)
        VALUES 
          (1, $1, $2, $3, $4, $5, 15000, 380000, 'reserved', CURRENT_DATE, 'Reserved during executive preview showing. 10% milestone deposit scheduled.')
        ON CONFLICT DO NOTHING;
      `, [pinnacle.id, unit2.id, firstClient, elena, planMilestone.id]);
    }

    // 7. Construction Progress Update
    await pool.query(`
      INSERT INTO construction_updates 
        (tenant_id, project_id, title, description, progress_percentage, previous_percentage, update_date, created_by)
      VALUES 
        (1, $1, 'Tower Core Reaches Level 12 Ahead of Schedule', 'Concrete pouring and post-tensioning for level 12 completed with all structural inspections signed off.', 45, 38, CURRENT_DATE - INTERVAL '12 days', $2)
      ON CONFLICT DO NOTHING;
    `, [pinnacle.id, sarah]);
  }

  console.log('✓ Seed complete.');
  console.log('\nLogin credentials:');
  console.log('  Admin  →  admin@crm.test / admin123');
  console.log('  Others →  marcus@crm.test, elena@crm.test, david@crm.test, priya@crm.test  (password123)');
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('✗ Seed failed:', err);
    process.exit(1);
  });
