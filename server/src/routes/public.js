import { Router } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import config from '../config.js';
import { one, many, query, withTransaction } from '../db.js';
import { asyncHandler, logActivity } from '../util/helpers.js';
import notificationService from '../services/notificationService.js';
import { verifyBotProtection } from '../middleware/botProtection.js';

const router = Router();

// GET /api/public/properties — list published properties with public filters
router.get(
  '/properties',
  asyncHandler(async (req, res) => {
    const {
      q, type, listing_type, min_price, max_price, bedrooms, featured, agency,
      sort = 'created_at', order = 'desc', limit = 50, offset = 0,
    } = req.query;

    const conds = ['p.published = true', "(o.status IS NULL OR o.status NOT IN ('suspended', 'cancelled', 'expired'))"];
    const vals = [];

    const add = (sqlTemplate, ...vs) => {
      let base = vals.length;
      let k = 0;
      conds.push(sqlTemplate.replace(/\?/g, () => `$${base + ++k}`));
      vals.push(...vs);
    };

    if (agency) {
      add("p.tenant_id = (SELECT id FROM organizations WHERE slug = ? AND status = 'active')", agency);
    } else {
      // Main marketplace landing: platform owner properties + approved cross-agency listings
      conds.push("(p.tenant_id = 1 OR p.marketplace_status = 'approved')");
      conds.push("(p.marketplace_section IN ('available', 'featured') OR p.marketplace_section IS NULL)");
    }

    if (q) {
      add(
        `(p.title || ' ' || COALESCE(p.location,'') || ' ' || COALESCE(p.address,'') || ' ' || COALESCE(p.ref_code,'') || ' ' || COALESCE(p.neighborhood,'')) ILIKE ?`,
        `%${q}%`
      );
    }
    if (type) add('p.type = ?', type);
    if (listing_type) add('p.listing_type = ?', listing_type);
    if (min_price) add('p.price >= ?', Number(min_price));
    if (max_price) add('p.price <= ?', Number(max_price));
    if (bedrooms) add('p.bedrooms >= ?', Number(bedrooms));
    if (featured !== undefined) add('p.featured = ?', featured === 'true');

    const where = `WHERE ${conds.join(' AND ')}`;
    const sortCol = ['created_at', 'price', 'views'].includes(sort) ? sort : 'created_at';
    const sortDir = order === 'asc' ? 'ASC' : 'DESC';

    vals.push(Number(limit) || 50); const limIdx = vals.length;
    vals.push(Number(offset) || 0); const offIdx = vals.length;

    const items = await many(
      `SELECT p.id, p.slug, p.ref_code, p.title, p.type, p.listing_type, p.price, p.currency, p.location,
              p.address, p.neighborhood, p.bedrooms, p.bathrooms, p.floor, p.size_sqft,
              p.year_built, p.parking, p.furnished, p.description, p.features, p.status,
              p.featured, p.featured_until, p.marketplace_status, p.marketplace_section, p.marketplace_fee,
              (p.featured_until IS NOT NULL AND p.featured_until > now()) AS has_featured_placement,
              p.views, p.inquiries, p.created_at,
              u.name AS agent_name, u.avatar_url AS agent_avatar, u.phone AS agent_phone, u.email AS agent_email,
              o.id AS agency_id, o.name AS agency_name, o.slug AS agency_slug, o.logo_url AS agency_logo,
              (SELECT url FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo'
               ORDER BY f.sort_order LIMIT 1) AS cover,
              (SELECT COALESCE(thumbnail_url, variants->'thumbnail'->>'url', url) FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo'
               ORDER BY f.sort_order LIMIT 1) AS cover_thumbnail,
              (SELECT variants FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo'
               ORDER BY f.sort_order LIMIT 1) AS cover_variants
       FROM properties p
       LEFT JOIN users u ON u.id = p.agent_id
       LEFT JOIN organizations o ON o.id = p.tenant_id
       ${where}
       ORDER BY (p.featured_until IS NOT NULL AND p.featured_until > now()) DESC, p.featured DESC, p.${sortCol} ${sortDir}
       LIMIT $${limIdx} OFFSET $${offIdx}`,
      vals
    );

    const countVals = vals.slice(0, vals.length - 2);
    const { rows: cr } = await query(`SELECT COUNT(*)::int AS total FROM properties p LEFT JOIN organizations o ON o.id = p.tenant_id ${where}`, countVals);
    res.json({ items, total: cr[0].total });
  })
);

// GET /api/public/locations — real distinct locations across all published properties from all agencies
router.get(
  '/locations',
  asyncHandler(async (req, res) => {
    const rows = await many(`
      SELECT DISTINCT loc
      FROM (
        SELECT TRIM(p.location) AS loc
        FROM properties p
        LEFT JOIN organizations o ON o.id = p.tenant_id
        WHERE p.published = true AND p.location IS NOT NULL AND p.location != ''
          AND (o.status IS NULL OR o.status NOT IN ('suspended', 'cancelled', 'expired'))
        UNION
        SELECT TRIM(p.neighborhood) AS loc
        FROM properties p
        LEFT JOIN organizations o ON o.id = p.tenant_id
        WHERE p.published = true AND p.neighborhood IS NOT NULL AND p.neighborhood != ''
          AND (o.status IS NULL OR o.status NOT IN ('suspended', 'cancelled', 'expired'))
      ) sub
      WHERE loc IS NOT NULL AND loc != ''
      ORDER BY loc ASC
    `);
    const items = rows.map((r) => r.loc);
    res.json({ items });
  })
);

// GET /api/public/featured — top featured listings for marketing
router.get(
  '/featured',
  asyncHandler(async (req, res) => {
    const { agency } = req.query;
    const conds = ['p.published = true', "(o.status IS NULL OR o.status NOT IN ('suspended', 'cancelled', 'expired'))"];
    const vals = [];

    if (agency) {
      conds.push("p.featured = true");
      vals.push(agency);
      conds.push("p.tenant_id = (SELECT id FROM organizations WHERE slug = $1 AND status = 'active')");
    } else {
      conds.push("(p.tenant_id = 1 OR p.marketplace_status = 'approved')");
      conds.push("(p.featured = true OR p.marketplace_section = 'featured')");
    }

    const where = `WHERE ${conds.join(' AND ')}`;
    const items = await many(
      `SELECT p.id, p.slug, p.ref_code, p.title, p.type, p.listing_type, p.price, p.currency, p.location,
              p.bedrooms, p.bathrooms, p.size_sqft, p.status, p.featured, p.featured_until,
              p.marketplace_status, p.marketplace_section,
              (p.featured_until IS NOT NULL AND p.featured_until > now()) AS has_featured_placement,
              u.name AS agent_name, u.avatar_url AS agent_avatar,
              o.id AS agency_id, o.name AS agency_name, o.slug AS agency_slug, o.logo_url AS agency_logo,
              (SELECT url FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo'
               ORDER BY f.sort_order LIMIT 1) AS cover,
              (SELECT COALESCE(thumbnail_url, variants->'thumbnail'->>'url', url) FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo'
               ORDER BY f.sort_order LIMIT 1) AS cover_thumbnail,
              (SELECT variants FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo'
               ORDER BY f.sort_order LIMIT 1) AS cover_variants
       FROM properties p
       LEFT JOIN users u ON u.id = p.agent_id
       LEFT JOIN organizations o ON o.id = p.tenant_id
       ${where}
       ORDER BY (p.featured_until IS NOT NULL AND p.featured_until > now()) DESC, p.created_at DESC
       LIMIT 6`,
      vals
    );
    res.json({ items });
  })
);

// GET /api/public/properties/:id — single property public view
router.get(
  '/properties/:id',
  asyncHandler(async (req, res) => {
    const property = await one(
      `SELECT p.id, p.slug, p.ref_code, p.title, p.type, p.listing_type, p.price, p.currency, p.location,
              p.address, p.neighborhood, p.bedrooms, p.bathrooms, p.floor, p.size_sqft,
              p.year_built, p.parking, p.furnished, p.description, p.features, p.status,
              p.featured, p.featured_until, p.views, p.inquiries, p.latitude, p.longitude, p.created_at,
              u.name AS agent_name, u.avatar_url AS agent_avatar, u.phone AS agent_phone, u.email AS agent_email,
              o.id AS agency_id, o.name AS agency_name, o.slug AS agency_slug, o.logo_url AS agency_logo,
              o.phone AS agency_phone, o.email AS agency_email, o.city AS agency_city, o.address AS agency_address,
              o.website AS agency_website
       FROM properties p
       LEFT JOIN users u ON u.id = p.agent_id
       LEFT JOIN organizations o ON o.id = p.tenant_id
       WHERE (p.id::text = $1 OR p.slug = $1) AND p.published = true
         AND (o.status IS NULL OR o.status NOT IN ('suspended', 'cancelled', 'expired'))`,
      [req.params.id]
    );

    if (!property) {
      return res.status(404).json({ error: 'Property not found or is currently not publicly listed' });
    }

    // Increment public view count silently
    await query('UPDATE properties SET views = views + 1 WHERE id = $1', [property.id]).catch(() => {});

    // Only load public media files (photos, floorplans, videos). Exclude private contracts/documents.
    const files = await many(
      `SELECT id, category, url, original_name, mime_type, size, size AS size_bytes, sort_order
       FROM files
       WHERE entity_type='property' AND entity_id=$1 AND category IN ('photo', 'floorplan', 'video')
       ORDER BY category, sort_order, created_at`,
      [property.id]
    );

    property.photos = files.filter((f) => f.category === 'photo');
    property.videos = files.filter((f) => f.category === 'video');
    property.floorplans = files.filter((f) => f.category === 'floorplan');

    res.json(property);
  })
);

// GET /api/public/agents — public agent directory
router.get(
  '/agents',
  asyncHandler(async (req, res) => {
    const { agency } = req.query;
    const conds = ["u.active = true", "(o.status IS NULL OR o.status NOT IN ('suspended', 'cancelled', 'expired'))"];
    const vals = [];

    if (agency) {
      vals.push(agency);
      conds.push("u.role IN ('agent', 'manager')");
      conds.push("u.tenant_id = (SELECT id FROM organizations WHERE slug = $1 AND status = 'active')");
    } else {
      // Marketplace landing page: "Meet Our Platform Team" -> platform owner agency (tenant_id = 1)
      conds.push("u.tenant_id = 1");
      conds.push("u.role IN ('admin', 'manager', 'agent')");
    }

    const where = `WHERE ${conds.join(' AND ')}`;
    const agents = await many(
      `SELECT u.id, u.name, u.title, u.avatar_url, u.phone, u.email, u.role,
              o.name AS agency_name, o.slug AS agency_slug, o.logo_url AS agency_logo,
              (SELECT COUNT(*)::int FROM properties p WHERE p.agent_id = u.id AND p.published = true) AS active_listings
       FROM users u
       LEFT JOIN organizations o ON o.id = u.tenant_id
       ${where}
       ORDER BY (u.role = 'admin') DESC, (u.role = 'manager') DESC, u.name ASC`,
      vals
    );
    res.json({ items: agents });
  })
);

// POST /api/public/inquiries — public inquiry creates lead in CRM
router.post(
  '/inquiries',
  verifyBotProtection,
  asyncHandler(async (req, res) => {
    const { name, phone, email, message, property_id, agent_id, agentId, intent = 'buy' } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }
    if (name.trim().length > 150) {
      return res.status(400).json({ error: 'Name must not exceed 150 characters' });
    }
    if (email && email.trim().length > 254) {
      return res.status(400).json({ error: 'Email must not exceed 254 characters' });
    }
    if (phone && phone.trim().length > 50) {
      return res.status(400).json({ error: 'Phone number must not exceed 50 characters' });
    }
    if (message && message.trim().length > 3000) {
      return res.status(400).json({ error: 'Message must not exceed 3,000 characters' });
    }
    if ((!phone || !phone.trim()) && (!email || !email.trim())) {
      return res.status(400).json({ error: 'Please provide either a phone number or an email address' });
    }

    const { lead, property, agentId: resolvedAgentId, tenantId, orgName, recipientUserIds, leadIntent, isPlatformInquiry } = await withTransaction(async (dbClient) => {
      let prop = null;
      let targetAgentId = null;
      let targetTenantId = null;
      let targetOrgName = null;

      if (property_id) {
        const propRes = await dbClient.query(
          `SELECT p.id, p.title, p.ref_code, p.type, p.listing_type, p.location, p.price, p.agent_id, p.tenant_id,
                  o.name AS agency_name, o.status AS agency_status
           FROM properties p
           LEFT JOIN organizations o ON o.id = p.tenant_id
           WHERE p.id = $1 FOR UPDATE OF p`,
          [property_id]
        );
        prop = propRes.rows[0] || null;
        if (prop) {
          if (['suspended', 'cancelled', 'expired'].includes(prop.agency_status)) {
            const err = new Error('This listing belongs to an agency that is currently not accepting inquiries');
            err.statusCode = 403;
            throw err;
          }
          targetAgentId = prop.agent_id;
          targetTenantId = prop.tenant_id;
          targetOrgName = prop.agency_name;
          // Increment inquiry counter on property
          await dbClient.query('UPDATE properties SET inquiries = inquiries + 1 WHERE id = $1', [prop.id]);
        }
      }

      // Detect if this inquiry is submitted to the platform owner / general marketplace
      const agencyRef = req.body.tenant_id || req.body.agency || req.body.agency_slug || req.query.agency;
      const isPlatformInquiry = !property_id && !agencyRef;

      // If no property or property unassigned to tenant, resolve from agency/tenant_id
      if (!targetTenantId) {
        if (agencyRef) {
          const orgRes = await dbClient.query(
            `SELECT id, name, status FROM organizations WHERE (slug = $1 OR id::text = $1) LIMIT 1`,
            [String(agencyRef).trim()]
          );
          const org = orgRes.rows[0];
          if (!org) {
            const err = new Error('Agency not found');
            err.statusCode = 404;
            throw err;
          }
          if (['suspended', 'cancelled', 'expired'].includes(org.status)) {
            const err = new Error('This agency is currently not accepting inquiries');
            err.statusCode = 403;
            throw err;
          }
          targetTenantId = org.id;
          targetOrgName = org.name;
        }
      }

      // If still unassigned (general platform marketplace inquiry), default to platform primary agency
      if (!targetTenantId) {
        const defaultOrgRes = await dbClient.query("SELECT id, name FROM organizations ORDER BY id ASC LIMIT 1");
        targetTenantId = defaultOrgRes.rows[0]?.id || 1;
        targetOrgName = defaultOrgRes.rows[0]?.name || 'Platform Marketplace';
      }

      if (!targetOrgName) {
        const orgRes = await dbClient.query('SELECT name FROM organizations WHERE id = $1', [targetTenantId]);
        targetOrgName = orgRes.rows[0]?.name || 'Real Estate CRM';
      }

      // Allow specifying a specific agent in request body if not determined by property
      if (!targetAgentId && (agent_id || agentId)) {
        targetAgentId = parseInt(agent_id || agentId, 10) || null;
      }

      // Route to an active agent in this specific tenant
      if (targetAgentId) {
        // Verify targetAgentId belongs to targetTenantId and is active
        const agentCheck = await dbClient.query(
          "SELECT id FROM users WHERE id = $1 AND tenant_id = $2 AND active = true",
          [targetAgentId, targetTenantId]
        );
        if (!agentCheck.rows[0]) {
          targetAgentId = null;
        }
      }

      if (!targetAgentId && targetTenantId) {
        // Prefer an active agent or manager within this tenant
        const defaultAgentRes = await dbClient.query(
          "SELECT id FROM users WHERE tenant_id = $1 AND role IN ('agent', 'manager') AND active = true ORDER BY id ASC LIMIT 1",
          [targetTenantId]
        );
        targetAgentId = defaultAgentRes.rows[0]?.id || null;

        // Fallback to any active user (such as admin) in this tenant
        if (!targetAgentId) {
          const fallbackUser = await dbClient.query(
            "SELECT id FROM users WHERE tenant_id = $1 AND active = true ORDER BY id ASC LIMIT 1",
            [targetTenantId]
          );
          targetAgentId = fallbackUser.rows[0]?.id || null;
        }
      }

      const leadNotes = prop
        ? `Public Portal Inquiry for "${prop.title}" (${prop.ref_code}):\n${message || 'Interested in scheduling a viewing.'}`
        : isPlatformInquiry
          ? `Main Marketplace Inquiry to Platform Owner:\n${message || 'Requesting platform information.'}`
          : `General Website Inquiry for ${targetOrgName}:\n${message || 'Requesting more information.'}`;

      // Normalize intent to either 'buy' or 'rent' to satisfy leads_intent_check constraint
      const rawIntent = String(intent || prop?.listing_type || '').trim().toLowerCase();
      const resolvedIntent = rawIntent === 'rent' ? 'rent' : 'buy';

      // Create lead in CRM with tenant_id attached
      const leadRes = await dbClient.query(
        `INSERT INTO leads
          (name, phone, email, source, intent, property_type, preferred_location, budget_max, status, score, assigned_agent_id, notes, tenant_id, interested_property_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         RETURNING *`,
        [
          name.trim(),
          phone ? phone.trim() : null,
          email ? email.trim() : null,
          isPlatformInquiry ? 'marketplace_portal' : 'portal',
          resolvedIntent,
          prop?.type || null,
          prop?.location || null,
          prop?.price || null,
          'new',
          70, // Higher score for property-specific website leads
          targetAgentId,
          leadNotes,
          targetTenantId,
          prop?.id || null,
        ]
      );
      const newLead = leadRes.rows[0];

      // Collect recipient user IDs
      const recipientIds = new Set();

      // 1. If this is a platform marketplace inquiry, always notify all active superadmins (platform owner)
      if (isPlatformInquiry) {
        const superadminsRes = await dbClient.query(
          "SELECT id FROM users WHERE role = 'super_admin' AND active = true"
        );
        for (const row of superadminsRes.rows) {
          recipientIds.add(Number(row.id));
        }
      }

      // 2. Also notify assigned agent AND all active agency admins for target tenant
      if (targetAgentId) {
        recipientIds.add(Number(targetAgentId));
      }
      const adminUsersRes = await dbClient.query(
        "SELECT id FROM users WHERE tenant_id = $1 AND role = 'admin' AND active = true",
        [targetTenantId]
      );
      for (const row of adminUsersRes.rows) {
        recipientIds.add(Number(row.id));
      }

      // Fallback if no admin or assigned agent found
      if (recipientIds.size === 0) {
        const fallbackRes = await dbClient.query(
          "SELECT id FROM users WHERE active = true ORDER BY id ASC LIMIT 1"
        );
        if (fallbackRes.rows[0]) {
          recipientIds.add(Number(fallbackRes.rows[0].id));
        }
      }

      return {
        lead: newLead,
        property: prop,
        agentId: targetAgentId,
        tenantId: targetTenantId,
        orgName: targetOrgName,
        recipientUserIds: Array.from(recipientIds),
        leadIntent: resolvedIntent,
        isPlatformInquiry
      };
    });

    // Send confirmation email to prospective client if email was provided
    if (email && email.trim()) {
      notificationService.sendClientInquiryConfirmation({
        to: email.trim(),
        name: name.trim(),
        propertyTitle: property?.title,
        refCode: property?.ref_code
      }).catch((err) => console.error('Client confirmation email failed:', err.message));
    }

    // Format rich notification title & body with all contact information
    const cleanPhone = phone ? phone.trim() : '';
    const cleanEmail = email ? email.trim() : '';
    const cleanMsg = message ? message.trim() : '';
    const propInfo = property ? `${property.title} (${property.ref_code})` : null;

    const notifTitle = property
      ? `New Property Inquiry: ${name.trim()} — ${property.title}`
      : isPlatformInquiry
        ? `New Platform Marketplace Inquiry: ${name.trim()}`
        : `New Contact Inquiry: ${name.trim()}`;

    const contactDetails = [
      cleanPhone ? `📞 ${cleanPhone}` : null,
      cleanEmail ? `✉️ ${cleanEmail}` : null,
      propInfo ? `🏢 ${propInfo}` : null,
    ].filter(Boolean).join('  |  ');

    const notifBody = contactDetails
      ? `${contactDetails}\n${cleanMsg ? `💬 "${cleanMsg.length > 140 ? cleanMsg.slice(0, 137) + '...' : cleanMsg}"` : 'Interested in consultation / property details'}`
      : (cleanMsg ? `💬 "${cleanMsg}"` : `Inquiry received via ${orgName} portal`);

    const notifMetadata = {
      type: 'contact_inquiry',
      lead_id: lead.id,
      contact_name: name.trim(),
      contact_phone: cleanPhone || null,
      contact_email: cleanEmail || null,
      message: cleanMsg || null,
      property_id: property?.id || null,
      property_title: property?.title || null,
      property_ref: property?.ref_code || null,
      agency_name: isPlatformInquiry ? 'Platform Marketplace' : orgName,
      source: isPlatformInquiry ? 'marketplace_portal' : 'portal',
      intent: leadIntent,
      is_platform_inquiry: isPlatformInquiry
    };

    // Fan-out notifications to assigned agent and all agency admins (in-app, SSE, email, SMS)
    await Promise.all(
      recipientUserIds.map((uid) =>
        notificationService.dispatchNotification({
          userId: uid,
          type: 'lead',
          title: notifTitle,
          body: notifBody,
          link: `/leads?id=${lead.id}`,
          tenantId,
          metadata: notifMetadata
        }).catch((err) => console.error(`Failed to dispatch inquiry notification to user ${uid}:`, err.message))
      )
    );

    // Log in CRM activity history
    await logActivity({
      userId: agentId || 1,
      action: 'create',
      entityType: 'lead',
      entityId: lead.id,
      description: `New public website inquiry from ${name}${property ? ` regarding ${property.title}` : ''}`,
      tenantId
    });

    res.status(201).json({
      ok: true,
      message: `Thank you! Your inquiry has been received. Our ${orgName} agent will contact you shortly.`,
      lead_id: lead.id,
    });
  })
);

const DEFAULT_LANDING_CONFIG = {
  hero: {
    badge: '★ Verified Residential & Commercial Properties',
    heading: "Find a Place You'll Love with NATSTONE HOMES",
    description:
      'Browse vetted homes, luxury apartments, commercial developments, and investment properties with full transparency and expert advisor guidance.',
    cta_text: 'Explore Properties',
    cta_link: '#properties',
    show_analytics: true,
  },
  stats: [
    { id: 'curated_listings', title: 'Curated Listings', source: 'active_listings', prefix: '', suffix: '+', custom_val: null, visible: true, animate: true },
    { id: 'client_satisfaction', title: 'Client Satisfaction', source: 'client_satisfaction', prefix: '', suffix: '%', custom_val: 98, visible: true, animate: true },
    { id: 'specialist_agents', title: 'Specialist Agents', source: 'active_agents', prefix: '', suffix: '', custom_val: null, visible: true, animate: true },
    { id: 'transactions_closed', title: 'Transactions Closed', source: 'transacted_value', prefix: '$', suffix: '+', custom_val: null, visible: true, animate: true },
  ],
  analytics: {
    enabled: true,
    show_map: true,
    show_chart: true,
    default_range: '30d',
    default_metric: 'inquiries',
    show_density: true,
  },
  social: [
    { platform: 'facebook', name: 'Facebook', url: 'https://facebook.com/natstonehomes', visible: true, order: 1 },
    { platform: 'linkedin', name: 'LinkedIn', url: 'https://linkedin.com/company/natstonehomes', visible: true, order: 2 },
    { platform: 'tiktok', name: 'TikTok', url: 'https://tiktok.com/@natstonehomes', visible: true, order: 3 },
    { platform: 'instagram', name: 'Instagram', url: 'https://instagram.com/natstonehomes', visible: true, order: 4 },
    { platform: 'telegram', name: 'Telegram', url: 'https://t.me/natstonehomes', visible: true, order: 5 },
    { platform: 'youtube', name: 'YouTube', url: 'https://youtube.com/@natstonehomes', visible: true, order: 6 },
  ],
  agency_location: {
    name: 'NATSTONE HOMES Agency Location',
    address: '100 Downtown Plaza, Suite 400',
    latitude: 38.9072,
    longitude: -77.0369,
    show_map: true,
  },
  multi_tenant: {
    enabled: true,
    label: 'MULTI-TENANT SOLUTION',
    heading: 'Manage Your Own Real Estate Agency',
    description:
      'Run your properties, manage your agents and staff, track your clients, and control your entire real-estate operation from one powerful platform. NATSTONE HOMES provides a dedicated multi-tenant environment designed around your agency.',
    cta_text: 'Contact Us for Agency Setup',
    cta_link: '#contact',
    show_illustration: true,
  },
  partners_section: {
    enabled: true,
    label: 'OUR PARTNERS',
    heading: 'Trusted Partners & Agencies',
    auto_scroll: true,
    speed_seconds: 35,
  },
  testimonials_section: {
    enabled: true,
    label: 'TESTIMONIALS',
    heading: 'What Our Clients Say',
    auto_rotate: true,
    rotation_interval_ms: 6000,
    allow_public_submission: true,
  },
  services: {
    enabled: true,
    heading: 'Comprehensive Real Estate Services',
    subheading: 'Our Capabilities',
    description:
      'NATSTONE HOMES delivers high-touch representation across residential sales, commercial leasing, off-plan developments, and asset management.',
    items: [
      {
        icon: 'home',
        title: 'Property Sales & Acquisitions',
        description:
          'Strategic marketing, certified valuation, and expert negotiation to secure maximum value for buyers and sellers of prime properties.',
      },
      {
        icon: 'key',
        title: 'Residential Rentals & Leasing',
        description:
          'Connecting vetted tenants with quality homes, backed by digital lease agreements, tenant screening, and deposit management.',
      },
      {
        icon: 'building',
        title: 'Commercial & Corporate Leasing',
        description:
          'Prime corporate offices, retail spaces, and logistics warehouses tailored for expanding enterprises, businesses, and investors.',
      },
      {
        icon: 'layers',
        title: 'Developments & Off-Plan Advisory',
        description:
          'Direct master-developer access with unit allocations, architectural plans, construction milestone tracking, and phased payment plans.',
      },
      {
        icon: 'briefcase',
        title: 'Property & Asset Management',
        description:
          'End-to-end landlord representation: automated rent collection, preventive maintenance dispatch, routine inspections, and owner reports.',
      },
      {
        icon: 'globe',
        title: 'Diaspora & Cross-Border Advisory',
        description:
          'Specialized concierge for diaspora and international buyers, offering transparent multi-currency transactions, legal escrow, and site tours.',
      },
    ],
  },
};

function normalizeSocialLinks(val) {
  if (!val) return DEFAULT_LANDING_CONFIG.social;
  if (Array.isArray(val)) {
    return val.map((s, idx) => ({
      platform: s.platform || 'facebook',
      name: s.name || (s.platform ? s.platform.charAt(0).toUpperCase() + s.platform.slice(1) : 'Link'),
      url: typeof s.url === 'string' ? s.url : '',
      visible: s.visible !== false,
      order: s.order || idx + 1,
    }));
  }
  if (typeof val === 'object') {
    const vals = Object.values(val);
    if (vals.length > 0 && typeof vals[0] === 'object' && vals[0] !== null) {
      return vals.map((s, idx) => ({
        platform: s.platform || 'facebook',
        name: s.name || (s.platform ? s.platform.charAt(0).toUpperCase() + s.platform.slice(1) : 'Link'),
        url: typeof s.url === 'string' ? s.url : '',
        visible: s.visible !== false,
        order: s.order || idx + 1,
      }));
    }
    return Object.entries(val).map(([platform, item], idx) => {
      if (typeof item === 'string') {
        return {
          platform,
          name: platform.charAt(0).toUpperCase() + platform.slice(1),
          url: item,
          visible: true,
          order: idx + 1,
        };
      }
      return {
        platform: item?.platform || platform,
        name: item?.name || platform.charAt(0).toUpperCase() + platform.slice(1),
        url: typeof item?.url === 'string' ? item.url : '',
        visible: item?.visible !== false,
        order: item?.order || idx + 1,
      };
    });
  }
  return DEFAULT_LANDING_CONFIG.social;
}

// GET /api/public/config — landing page configuration (tenant scoped or global default)
router.get(
  '/config',
  asyncHandler(async (req, res) => {
    const { agency } = req.query;
    let org = null;
    if (agency) {
      org = await one("SELECT * FROM organizations WHERE slug = $1 AND status = 'active'", [agency]);
    }

    // 1. Fetch all global settings
    const globalSettingsRows = await many('SELECT key, value FROM settings WHERE tenant_id IS NULL');
    const settingsMap = {};
    for (const r of globalSettingsRows) {
      settingsMap[r.key] = r.value;
    }

    // 2. Fetch all tenant settings and overlay
    if (org) {
      const tenantSettingsRows = await many('SELECT key, value FROM settings WHERE tenant_id = $1', [org.id]);
      for (const r of tenantSettingsRows) {
        settingsMap[r.key] = r.value;
      }
    }

    let config = { ...DEFAULT_LANDING_CONFIG };

    // Backward compatibility with monolithic 'landing_page' setting
    const landingVal = settingsMap['landing_page'];
    if (landingVal && typeof landingVal === 'object') {
      config = {
        ...config,
        ...landingVal,
        hero: { ...config.hero, ...(landingVal.hero || {}) },
        analytics: { ...config.analytics, ...(landingVal.analytics || {}) },
        agency_location: { ...config.agency_location, ...(landingVal.agency_location || {}) },
        multi_tenant: { ...config.multi_tenant, ...(landingVal.multi_tenant || {}) },
        partners_section: { ...config.partners_section, ...(landingVal.partners_section || {}) },
        testimonials_section: { ...config.testimonials_section, ...(landingVal.testimonials_section || {}) },
        stats: landingVal.stats || config.stats,
        social: landingVal.social || config.social,
      };
    }

    // Company info fallback
    const compVal = settingsMap['company'];
    if (compVal && typeof compVal === 'object') {
      if (compVal.address && !config.agency_location?.address) {
        config.agency_location.address = compVal.address;
      }
    }

    // Granular section keys (Step 1 Schema)
    if (settingsMap['nav']) config.nav = settingsMap['nav'];
    if (settingsMap['hero']) config.hero = { ...config.hero, ...settingsMap['hero'] };
    if (settingsMap['stats']) config.stats = settingsMap['stats'];
    if (settingsMap['analytics']) config.analytics = { ...config.analytics, ...settingsMap['analytics'] };
    if (settingsMap['featured_listings']) config.featured_listings = settingsMap['featured_listings'];
    if (settingsMap['properties_directory']) config.properties_directory = settingsMap['properties_directory'];
    if (settingsMap['developments']) config.developments = settingsMap['developments'];
    if (settingsMap['services']) config.services = settingsMap['services'];
    if (settingsMap['agents_section']) config.agents_section = settingsMap['agents_section'];
    if (settingsMap['about']) config.about = settingsMap['about'];
    if (settingsMap['multi_tenant_pitch']) {
      config.multi_tenant = settingsMap['multi_tenant_pitch'];
    } else if (org) {
      config.multi_tenant = { enabled: false };
    }
    if (settingsMap['testimonials_section']) config.testimonials_section = { ...config.testimonials_section, ...settingsMap['testimonials_section'] };
    if (settingsMap['partners_section']) config.partners_section = { ...config.partners_section, ...settingsMap['partners_section'] };
    if (settingsMap['contact_section']) config.contact_section = settingsMap['contact_section'];
    if (settingsMap['social']) config.social = normalizeSocialLinks(settingsMap['social']);
    else config.social = normalizeSocialLinks(config.social);
    if (settingsMap['footer']) config.footer = settingsMap['footer'];
    if (settingsMap['theme']) config.theme = settingsMap['theme'];
    if (settingsMap['branding']) config.branding = settingsMap['branding'];

    if (org) {
      config.agency = {
        id: org.id,
        name: org.name,
        slug: org.slug,
        logo_url: org.logo_url,
        phone: org.phone,
        email: org.email,
        address: org.address,
        city: org.city,
        website: org.website,
        featured_until: org.featured_until,
        is_featured: Boolean(org.featured_until && new Date(org.featured_until) > new Date()),
      };
      config.company_name = org.name;
      if (org.name && !settingsMap['hero']?.headline && !settingsMap['hero']?.heading) {
        config.hero.heading = `Find Your Next Home with ${org.name}`;
      }
      if (org.address && !config.agency_location?.address) config.agency_location.address = org.address;
      if (org.phone && !config.agency_location?.phone) config.agency_location.phone = org.phone;
      if (org.email && !config.agency_location?.email) config.agency_location.email = org.email;
      if (org.name && !config.agency_location?.name) config.agency_location.name = `${org.name} Headquarters`;
    }

    res.json(config);
  })
);

// GET /api/public/stats — public company marketing statistics (real database counts)
router.get(
  '/stats',
  asyncHandler(async (req, res) => {
    const raw = await one(`
      SELECT
        (SELECT COUNT(*)::int FROM properties WHERE published = true AND status = 'available') AS active_listings,
        (SELECT COUNT(*)::int FROM properties WHERE published = true) AS total_listings,
        (SELECT COUNT(*)::int FROM development_projects) AS total_dev_projects,
        (SELECT COUNT(*)::int FROM users WHERE role IN ('agent', 'manager', 'admin') AND active = true) AS active_agents,
        (SELECT COUNT(*)::int FROM organizations WHERE status = 'active') AS total_agencies,
        (SELECT COUNT(*)::int FROM properties WHERE status IN ('sold', 'rented')) AS properties_transacted,
        (SELECT COUNT(*)::int FROM deals WHERE stage = 'closed_won') AS deals_closed,
        (SELECT COALESCE(SUM(value), 0)::numeric FROM deals WHERE stage = 'closed_won') AS closed_deals_value,
        (SELECT COALESCE(SUM(price), 0)::numeric FROM properties WHERE status IN ('sold', 'rented')) AS sold_properties_value,
        (SELECT COALESCE(SUM(amount), 0)::numeric FROM transactions WHERE kind = 'income') AS total_income,
        (SELECT COUNT(*)::int FROM clients) AS happy_clients,
        (SELECT COUNT(*)::int FROM leads) AS total_leads,
        (SELECT COUNT(*)::int FROM leads WHERE status = 'converted') AS converted_leads,
        (SELECT COUNT(*)::int FROM reviews WHERE status = 'approved') AS total_reviews,
        (SELECT COALESCE(ROUND(AVG(rating)::numeric * 20), 98)::int FROM reviews WHERE status = 'approved') AS positive_rating_pct
    `);

    const transactedValue =
      Number(raw.closed_deals_value || 0) + Number(raw.sold_properties_value || 0) || Number(raw.total_income || 0);

    const landingRow = await one("SELECT value FROM settings WHERE key = 'landing_page'");
    const configuredStats = landingRow?.value?.stats || DEFAULT_LANDING_CONFIG.stats;

    const resolvedStats = configuredStats.map((item) => {
      let val = 0;
      switch (item.source) {
        case 'active_listings':
          val = raw.active_listings ?? 0;
          break;
        case 'total_listings':
          val = raw.total_listings ?? 0;
          break;
        case 'active_agents':
          val = raw.active_agents ?? 0;
          break;
        case 'properties_transacted':
          val = raw.properties_transacted ?? 0;
          break;
        case 'deals_closed':
          val = raw.deals_closed ?? 0;
          break;
        case 'transacted_value':
          val = transactedValue > 0 ? transactedValue : (Number(item.custom_val) || 84000000);
          break;
        case 'happy_clients':
          val = raw.happy_clients ?? 0;
          break;
        case 'client_satisfaction':
          val = item.custom_val != null ? Number(item.custom_val) : (raw.total_leads > 0 ? Math.round((raw.converted_leads / raw.total_leads) * 100) : 98);
          break;
        case 'custom':
          val = Number(item.custom_val) || 0;
          break;
        default:
          val = raw[item.source] != null ? Number(raw[item.source]) : (Number(item.custom_val) || 0);
      }
      return {
        ...item,
        value: val,
      };
    });

    // Real aggregated data from ALL agencies on the platform
    const heroReviews = Number(raw.total_reviews || 9);
    const heroProjects = Number(raw.total_listings || 0) + Number(raw.total_dev_projects || 0);
    const heroRating = Number(raw.positive_rating_pct || 98);
    const heroBrands = Number(raw.total_agencies || 0) + Number(raw.happy_clients || 0);

    res.json({
      raw: {
        total_listings: raw.total_listings ?? 0,
        active_listings: raw.active_listings ?? 0,
        active_agents: raw.active_agents ?? 0,
        total_agencies: raw.total_agencies ?? 0,
        properties_transacted: raw.properties_transacted ?? 0,
        deals_closed: raw.deals_closed ?? 0,
        transacted_value: transactedValue,
        happy_clients: raw.happy_clients ?? 0,
        total_reviews: raw.total_reviews ?? 0,
        positive_rating_pct: heroRating,
      },
      hero_stats: {
        reviews: heroReviews,
        projects: heroProjects,
        positive_rating: heroRating,
        brands: heroBrands,
        total_agencies: raw.total_agencies ?? 16,
        total_listings: raw.total_listings ?? 126,
      },
      stats: resolvedStats,
    });
  })
);

// GET /api/public/market-analytics — geolocated points, areas, density and activity timeline
router.get(
  '/market-analytics',
  asyncHandler(async (req, res) => {
    const { range = '30d', area = '', metric = 'inquiries' } = req.query;

    // Filter by area if selected
    const areaWhere = area ? 'AND (COALESCE(p.neighborhood, p.location) ILIKE $1)' : '';
    const areaVals = area ? [`%${area}%`] : [];

    // Geolocated listings
    const locations = await many(
      `SELECT p.id, p.ref_code, p.title, p.type, p.listing_type, p.price, p.location,
              p.neighborhood, p.address, p.latitude, p.longitude, p.status, p.featured,
              p.views, p.inquiries, p.size_sqft, p.bedrooms, p.bathrooms,
              (SELECT url FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo'
               ORDER BY f.sort_order LIMIT 1) AS cover
       FROM properties p
       LEFT JOIN organizations o ON o.id = p.tenant_id
       WHERE p.published = true AND p.latitude IS NOT NULL AND p.longitude IS NOT NULL
         AND (o.status IS NULL OR o.status NOT IN ('suspended', 'cancelled', 'expired'))
       ${areaWhere}
       ORDER BY p.featured DESC, p.created_at DESC`,
      areaVals
    );

    // Available areas with counts
    const areas = await many(
      `SELECT COALESCE(p.neighborhood, p.location) AS name,
              COUNT(*)::int AS count,
              AVG(p.price)::numeric(12,0) AS avg_price,
              MIN(p.latitude) AS sample_lat,
              MIN(p.longitude) AS sample_lng
       FROM properties p
       LEFT JOIN organizations o ON o.id = p.tenant_id
       WHERE p.published = true AND COALESCE(p.neighborhood, p.location) IS NOT NULL
         AND (o.status IS NULL OR o.status NOT IN ('suspended', 'cancelled', 'expired'))
       GROUP BY 1
       ORDER BY count DESC`
    );

    // Property type distribution
    const typeDistribution = await many(
      `SELECT p.type, COUNT(*)::int AS count, AVG(p.price)::numeric(12,0) AS avg_price
       FROM properties p
       LEFT JOIN organizations o ON o.id = p.tenant_id
       WHERE p.published = true
         AND (o.status IS NULL OR o.status NOT IN ('suspended', 'cancelled', 'expired'))
       GROUP BY p.type
       ORDER BY count DESC`
    );

    // Dynamic timeline chart generation based on range
    let daysInterval = "29 days";
    let groupStep = "1 day";
    let dateFormat = "Mon DD";

    if (range === '7d') {
      daysInterval = "6 days";
      groupStep = "1 day";
      dateFormat = "Dy";
    } else if (range === '90d') {
      daysInterval = "89 days";
      groupStep = "3 days";
      dateFormat = "Mon DD";
    } else if (range === '1y' || range === 'all') {
      daysInterval = "364 days";
      groupStep = "1 month";
      dateFormat = "Mon YY";
    }

    const timeline = await many(
      `SELECT to_char(d.step, '${dateFormat}') AS label,
              d.step::date AS date,
              (SELECT COUNT(*)::int FROM leads l
               WHERE l.created_at::date >= d.step::date AND l.created_at::date < (d.step + INTERVAL '${groupStep}')::date) AS inquiries,
              (SELECT COUNT(*)::int FROM properties p
               WHERE p.created_at::date >= d.step::date AND p.created_at::date < (d.step + INTERVAL '${groupStep}')::date) AS new_listings,
              (SELECT COUNT(*)::int FROM deals dl
               WHERE dl.created_at::date >= d.step::date AND dl.created_at::date < (d.step + INTERVAL '${groupStep}')::date) AS transactions
       FROM generate_series(CURRENT_DATE - INTERVAL '${daysInterval}', CURRENT_DATE, INTERVAL '${groupStep}') AS d(step)
       ORDER BY d.step ASC`
    );

    // Market density level based on listing volume & inquiries
    const totalCount = locations.length;
    let densityLevel = 'Medium';
    if (totalCount >= 10) densityLevel = 'High';
    else if (totalCount <= 3) densityLevel = 'Emerging';

    res.json({
      locations,
      areas,
      type_distribution: typeDistribution,
      timeline,
      summary: {
        total_geolocated: locations.length,
        density_level: densityLevel,
        selected_area: area || 'All Areas',
        selected_range: range,
        selected_metric: metric,
      },
    });
  })
);

// GET /api/public/partners — list visible partners for carousel (supports ?agency=<slug>)
router.get(
  '/partners',
  asyncHandler(async (req, res) => {
    const { agency } = req.query;
    let items = [];

    if (agency) {
      const org = await one("SELECT id FROM organizations WHERE slug = $1 AND status = 'active'", [agency]);
      if (org) {
        items = await many(
          `SELECT id, name, logo_url, website_url, category, display_order
           FROM partners
           WHERE tenant_id = $1 AND visible = true
           ORDER BY display_order ASC, id ASC`,
          [org.id]
        );
      }
    }

    // Fallback to global partners if none defined for agency or if no agency specified
    if (items.length === 0) {
      items = await many(
        `SELECT id, name, logo_url, website_url, category, display_order
         FROM partners
         WHERE tenant_id IS NULL AND visible = true
         ORDER BY display_order ASC, id ASC`
      );
    }
    res.json({ items });
  })
);

// GET /api/public/reviews — approved reviews with summary statistics
router.get(
  '/reviews',
  asyncHandler(async (req, res) => {
    const { featured, target_type, limit = 20, offset = 0 } = req.query;
    const conds = ["status = 'approved'"];
    const vals = [];

    if (featured === 'true') {
      conds.push('featured = true');
    }
    if (target_type) {
      vals.push(target_type);
      conds.push(`target_type = $${vals.length}`);
    }

    const where = `WHERE ${conds.join(' AND ')}`;
    vals.push(Number(limit) || 20);
    const limIdx = vals.length;
    vals.push(Number(offset) || 0);
    const offIdx = vals.length;

    const items = await many(
      `SELECT id, reviewer_name, reviewer_type, rating, comment,
              target_type, target_id, target_title, featured, avatar_url,
              verified, created_at
       FROM reviews
       ${where}
       ORDER BY featured DESC, created_at DESC
       LIMIT $${limIdx} OFFSET $${offIdx}`,
      vals
    );

    // Calculate rating statistics from approved reviews
    const statsRow = await one(
      `SELECT COUNT(*)::int AS total,
              COALESCE(ROUND(AVG(rating)::numeric, 1), 5.0)::float AS average_rating
       FROM reviews
       WHERE status = 'approved'`
    );

    const breakdownRows = await many(
      `SELECT rating, COUNT(*)::int AS count
       FROM reviews
       WHERE status = 'approved'
       GROUP BY rating
       ORDER BY rating DESC`
    );

    const breakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    breakdownRows.forEach((r) => {
      breakdown[r.rating] = r.count;
    });

    res.json({
      items,
      summary: {
        total_reviews: statsRow?.total || 0,
        average_rating: statsRow?.average_rating || 5.0,
        breakdown,
      },
    });
  })
);

// POST /api/public/reviews — submit public customer/client review for moderation
router.post(
  '/reviews',
  verifyBotProtection,
  asyncHandler(async (req, res) => {
    const {
      reviewer_name,
      reviewer_email,
      reviewer_phone,
      reviewer_type = 'buyer',
      rating,
      comment,
      target_type = 'agency',
      target_id = null,
      target_title = 'NATSTONE HOMES Agency',
      tenant_id = null,
      agency_id = null,
    } = req.body;

    if (!reviewer_name || !reviewer_name.trim()) {
      return res.status(400).json({ error: 'Please enter your name.' });
    }
    const numRating = Number(rating);
    if (!numRating || numRating < 1 || numRating > 5) {
      return res.status(400).json({ error: 'Please provide a star rating between 1 and 5.' });
    }
    if (!comment || comment.trim().length < 8) {
      return res.status(400).json({ error: 'Please provide a review comment (minimum 8 characters).' });
    }

    const validTypes = ['buyer', 'seller', 'tenant', 'landlord', 'owner', 'investor', 'agent', 'partner', 'client', 'other'];
    const safeReviewerType = validTypes.includes(reviewer_type) ? reviewer_type : 'buyer';
    const validTargets = ['property', 'agent', 'service', 'agency', 'project', 'unit'];
    const safeTargetType = validTargets.includes(target_type) ? target_type : 'agency';

    const resolvedTenantId = (target_type === 'agency' && (target_id || agency_id || tenant_id))
      ? Number(target_id || agency_id || tenant_id)
      : (tenant_id ? Number(tenant_id) : 1);

    const row = await one(
      `INSERT INTO reviews (
        tenant_id, reviewer_name, reviewer_email, reviewer_phone, reviewer_type,
        rating, comment, target_type, target_id, target_title,
        status, featured, verified
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending', false, false)
      RETURNING id, tenant_id, reviewer_name, rating, status, created_at`,
      [
        resolvedTenantId,
        reviewer_name.trim(),
        reviewer_email ? reviewer_email.trim() : null,
        reviewer_phone ? reviewer_phone.trim() : null,
        safeReviewerType,
        numRating,
        comment.trim(),
        safeTargetType,
        target_id ? Number(target_id) : null,
        target_title ? target_title.trim() : 'NATSTONE HOMES Agency',
      ]
    );

    await logActivity({
      userId: null,
      action: 'review.submitted',
      entityType: 'review',
      entityId: row.id,
      description: `New review submitted by ${reviewer_name} (${numRating}★, pending approval)`,
      tenantId: null,
    });

    res.json({
      ok: true,
      message: 'Thank you! Your review has been submitted and is pending verification by our moderation team.',
      review: row,
    });
  })
);

// ----------------------------------------------------------------------------
// GET /api/public/projects — list published development projects
// ----------------------------------------------------------------------------
router.get(
  '/projects',
  asyncHandler(async (req, res) => {
    const {
      q, location, project_type, status, min_price, max_price, agency, sort = 'featured', limit = 20, offset = 0
    } = req.query;

    const conds = ['p.published = true', "(o.status IS NULL OR o.status NOT IN ('suspended', 'cancelled', 'expired'))"];
    const vals = [];

    const add = (sqlTemplate, ...vs) => {
      let base = vals.length;
      let k = 0;
      conds.push(sqlTemplate.replace(/\?/g, () => `$${base + ++k}`));
      vals.push(...vs);
    };

    if (q) {
      add(
        `(p.name || ' ' || COALESCE(p.location,'') || ' ' || COALESCE(p.developer,'') || ' ' || COALESCE(p.description,'')) ILIKE ?`,
        `%${q}%`
      );
    }
    if (location) add(`(p.location ILIKE ? OR p.address ILIKE ?)`, `%${location}%`, `%${location}%`);
    if (project_type && project_type !== 'all') add('p.project_type = ?', project_type);
    if (status && status !== 'all') add('p.status = ?', status);
    if (min_price) add('p.starting_price >= ?', Number(min_price));
    if (max_price) add('p.starting_price <= ?', Number(max_price));
    if (agency) {
      add("p.tenant_id = (SELECT id FROM organizations WHERE slug = ? AND status = 'active')", agency);
    }

    const where = `WHERE ${conds.join(' AND ')}`;
    const sortClause = sort === 'price_asc' ? 'p.starting_price ASC'
      : sort === 'price_desc' ? 'p.starting_price DESC'
      : sort === 'progress' ? 'p.construction_progress DESC'
      : 'p.featured DESC, p.created_at DESC';

    vals.push(Number(limit) || 20); const limIdx = vals.length;
    vals.push(Number(offset) || 0); const offIdx = vals.length;

    const items = await many(
      `SELECT 
        p.id, p.name, p.slug, p.description, p.project_type, p.status, p.developer,
        p.location, p.address, p.latitude, p.longitude, p.total_units, p.construction_progress,
        p.start_date, p.expected_completion_date, p.starting_price, p.currency, p.featured,
        p.amenities, p.cover_image, p.created_at,
        u.name AS lead_agent_name, u.avatar_url AS lead_agent_avatar, u.phone AS lead_agent_phone,
        o.name AS agency_name, o.slug AS agency_slug, o.logo_url AS agency_logo,
        COUNT(u_prop.id) FILTER (WHERE u_prop.status = 'available')::int AS available_units_count,
        COUNT(u_prop.id)::int AS total_units_recorded,
        (SELECT COUNT(*)::int FROM development_buildings b WHERE b.project_id = p.id) AS buildings_count
       FROM development_projects p
       LEFT JOIN users u ON u.id = p.lead_agent_id
       LEFT JOIN organizations o ON o.id = p.tenant_id
       LEFT JOIN properties u_prop ON u_prop.project_id = p.id
       ${where}
       GROUP BY p.id, u.name, u.avatar_url, u.phone, o.name, o.slug, o.logo_url
       ORDER BY ${sortClause}
       LIMIT $${limIdx} OFFSET $${offIdx}`,
      vals
    );

    const countVals = vals.slice(0, vals.length - 2);
    const { rows: cr } = await query(`SELECT COUNT(*)::int AS total FROM development_projects p LEFT JOIN organizations o ON o.id = p.tenant_id ${where}`, countVals);

    res.json({ items, total: cr[0]?.total || 0 });
  })
);

// ----------------------------------------------------------------------------
// GET /api/public/projects/:slug — public project details
// ----------------------------------------------------------------------------
router.get(
  '/projects/:slug',
  asyncHandler(async (req, res) => {
    const { slug } = req.params;

    const project = await one(
      `SELECT 
        p.*,
        u.name AS lead_agent_name, u.avatar_url AS lead_agent_avatar,
        u.phone AS lead_agent_phone, u.email AS lead_agent_email, u.title AS lead_agent_title,
        o.name AS organization_name, o.logo_url AS organization_logo,
        COUNT(u_prop.id) FILTER (WHERE u_prop.status = 'available')::int AS available_units_count,
        COUNT(u_prop.id)::int AS total_units_recorded
       FROM development_projects p
       LEFT JOIN organizations o ON o.id = p.tenant_id
       LEFT JOIN users u ON u.id = p.lead_agent_id
       LEFT JOIN properties u_prop ON u_prop.project_id = p.id
       WHERE (p.slug = $1 OR p.id::text = $1) AND p.published = true
         AND (o.status IS NULL OR o.status NOT IN ('suspended', 'cancelled', 'expired'))
       GROUP BY p.id, u.name, u.avatar_url, u.phone, u.email, u.title, o.name, o.logo_url`,
      [slug]
    );

    if (!project) {
      return res.status(404).json({ error: 'Development project not found' });
    }

    const [buildings, units, updates, paymentPlans, reviews, assignedAgents] = await Promise.all([
      many(
        `SELECT b.*, COUNT(p.id) FILTER (WHERE p.status = 'available')::int AS available_units
         FROM development_buildings b
         LEFT JOIN properties p ON p.building_id = b.id
         WHERE b.project_id = $1
         GROUP BY b.id
         ORDER BY b.id ASC`,
        [project.id]
      ),
      many(
        `SELECT p.id, p.ref_code, p.title, p.price, p.status, p.unit_number, p.unit_type,
                p.floor, p.bedrooms, p.bathrooms, p.size_sqft, p.description, p.features,
                b.name AS building_name, b.building_code
         FROM properties p
         LEFT JOIN development_buildings b ON b.id = p.building_id
         WHERE p.project_id = $1 AND p.published = true
         ORDER BY p.floor ASC, p.unit_number ASC`,
        [project.id]
      ),
      many(
        `SELECT id, title, description, progress_percentage, update_date, images
         FROM construction_updates
         WHERE project_id = $1
         ORDER BY update_date DESC LIMIT 10`,
        [project.id]
      ),
      many(
        `SELECT id, name, description, deposit_percentage, construction_percentage, handover_percentage, milestones
         FROM payment_plans
         WHERE project_id = $1
         ORDER BY is_default DESC, id ASC`,
        [project.id]
      ),
      many(
        `SELECT id, reviewer_name, reviewer_type, rating, comment, created_at, verified
         FROM reviews
         WHERE target_type = 'project' AND target_id = $1 AND status = 'approved'
         ORDER BY created_at DESC LIMIT 10`,
        [project.id]
      ),
      many(
        `SELECT u.id, u.name, u.title, u.avatar_url, u.phone, u.email, pa.role AS assignment_role
         FROM project_agents pa
         JOIN users u ON u.id = pa.user_id
         WHERE pa.project_id = $1`,
        [project.id]
      )
    ]);

    res.json({
      project,
      buildings,
      units,
      updates,
      paymentPlans,
      reviews,
      assignedAgents
    });
  })
);

// ----------------------------------------------------------------------------
// POST /api/public/projects/:id/inquire — visitor project inquiry -> CRM Lead
// ----------------------------------------------------------------------------
router.post(
  '/projects/:id/inquire',
  verifyBotProtection,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { name, email, phone, message, interested_unit_id, budget } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Please provide your full name.' });
    }
    if (name.trim().length > 150) {
      return res.status(400).json({ error: 'Name must not exceed 150 characters' });
    }
    if (email && email.trim().length > 254) {
      return res.status(400).json({ error: 'Email must not exceed 254 characters' });
    }
    if (phone && phone.trim().length > 50) {
      return res.status(400).json({ error: 'Phone number must not exceed 50 characters' });
    }
    if (message && message.trim().length > 3000) {
      return res.status(400).json({ error: 'Message must not exceed 3,000 characters' });
    }
    if (!phone && !email) {
      return res.status(400).json({ error: 'Please provide either a phone number or email address.' });
    }

    const project = await one('SELECT * FROM development_projects WHERE id = $1', [id]);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    // Create lead in CRM
    const lead = await one(
      `INSERT INTO leads (
        tenant_id, name, email, phone, source, intent, status, score,
        interested_project_id, interested_property_id, preferred_location,
        budget_max, assigned_agent_id, notes
      ) VALUES ($1, $2, $3, $4, 'project_portal', 'buy', 'new', 40, $5, $6, $7, $8, $9, $10)
      RETURNING id`,
      [
        project.tenant_id,
        name.trim(),
        email ? email.trim() : null,
        phone ? phone.trim() : null,
        project.id,
        interested_unit_id ? parseInt(interested_unit_id, 10) : null,
        project.location,
        budget ? parseFloat(budget) : project.starting_price,
        project.lead_agent_id,
        message ? `Project Inquiry for "${project.name}": ${message}` : `Inquired about ${project.name}`
      ]
    );

    // Collect recipient user IDs: assigned lead agent AND all active agency admins
    const projRecipientIds = new Set();
    if (project.lead_agent_id) {
      projRecipientIds.add(Number(project.lead_agent_id));
    }
    const projectAdminRes = await many(
      "SELECT id FROM users WHERE tenant_id = $1 AND role = 'admin' AND active = true",
      [project.tenant_id]
    );
    for (const r of projectAdminRes) {
      projRecipientIds.add(Number(r.id));
    }
    if (projRecipientIds.size === 0) {
      const fb = await one("SELECT id FROM users WHERE tenant_id = $1 AND active = true ORDER BY id ASC LIMIT 1", [project.tenant_id]);
      if (fb) projRecipientIds.add(Number(fb.id));
    }

    const projPhone = phone ? phone.trim() : '';
    const projEmail = email ? email.trim() : '';
    const projMsg = message ? message.trim() : '';
    const projContactInfo = [
      projPhone ? `📞 ${projPhone}` : null,
      projEmail ? `✉️ ${projEmail}` : null,
      `🏗️ ${project.name}`
    ].filter(Boolean).join('  |  ');

    const projNotifBody = projContactInfo
      ? `${projContactInfo}\n${projMsg ? `💬 "${projMsg.length > 140 ? projMsg.slice(0, 137) + '...' : projMsg}"` : 'Inquired about project opportunities'}`
      : `${name} inquired about ${project.name}`;

    const projMetadata = {
      type: 'project_inquiry',
      lead_id: lead.id,
      contact_name: name.trim(),
      contact_phone: projPhone || null,
      contact_email: projEmail || null,
      message: projMsg || null,
      project_id: project.id,
      project_name: project.name,
      source: 'project_portal'
    };

    await Promise.all(
      Array.from(projRecipientIds).map((uid) =>
        notificationService.dispatchNotification({
          userId: uid,
          type: 'lead',
          title: `New Project Lead: ${name.trim()} — ${project.name}`,
          body: projNotifBody,
          link: `/leads?id=${lead.id}`,
          tenantId: project.tenant_id,
          metadata: projMetadata
        }).catch((err) => console.error('Project inquiry dispatch failed:', err.message))
      )
    );

    res.status(201).json({
      ok: true,
      message: 'Thank you! Your project inquiry has been received. Our sales advisory team will contact you shortly.'
    });
  })
);

// ----------------------------------------------------------------------------
// GET /api/public/agencies — public agency directory / marketplace (Phase 2 & 5)
// ----------------------------------------------------------------------------
router.get(
  '/agencies',
  asyncHandler(async (req, res) => {
    const { q, city } = req.query;
    const conds = ["o.status = 'active'"];
    const vals = [];

    if (q) {
      vals.push(`%${q}%`);
      conds.push(`(o.name ILIKE $${vals.length} OR o.address ILIKE $${vals.length} OR o.city ILIKE $${vals.length})`);
    }
    if (city) {
      vals.push(city);
      conds.push(`o.city = $${vals.length}`);
    }

    const where = `WHERE ${conds.join(' AND ')}`;
    const items = await many(
      `SELECT o.id, o.name, o.slug, o.logo_url, o.city, o.address, o.phone, o.email, o.website,
              o.featured_until,
              (o.featured_until IS NOT NULL AND o.featured_until > now()) AS is_featured,
              (SELECT COUNT(*)::int FROM properties p WHERE p.tenant_id = o.id AND p.published = true) AS active_listings,
              (SELECT COUNT(*)::int FROM development_projects dp WHERE dp.tenant_id = o.id AND dp.published = true) AS active_projects,
              (SELECT COUNT(*)::int FROM users u WHERE u.tenant_id = o.id AND u.active = true AND u.role IN ('agent', 'manager')) AS agents_count
       FROM organizations o
       ${where}
       ORDER BY (o.featured_until IS NOT NULL AND o.featured_until > now()) DESC, active_listings DESC, o.name ASC`,
      vals
    );

    res.json({ items });
  })
);

// ----------------------------------------------------------------------------
// GET /api/public/agencies/:slug — single agency details & branding for public page
// ----------------------------------------------------------------------------
router.get(
  '/agencies/:slug',
  asyncHandler(async (req, res) => {
    const org = await one(
      `SELECT o.id, o.name, o.slug, o.logo_url, o.city, o.address, o.phone, o.email, o.website,
              o.created_at, o.featured_until,
              (o.featured_until IS NOT NULL AND o.featured_until > now()) AS is_featured,
              (SELECT COUNT(*)::int FROM properties p WHERE p.tenant_id = o.id AND p.published = true) AS total_properties,
              (SELECT COUNT(*)::int FROM development_projects dp WHERE dp.tenant_id = o.id AND dp.published = true) AS total_projects,
              (SELECT COUNT(*)::int FROM users u WHERE u.tenant_id = o.id AND u.active = true AND u.role IN ('agent', 'manager')) AS total_agents
       FROM organizations o
       WHERE o.slug = $1 AND o.status = 'active'`,
      [req.params.slug]
    );

    if (!org) {
      return res.status(404).json({ error: 'Agency not found or is currently inactive' });
    }

    // Load agency custom branding settings (with fallback to global defaults)
    const [landingRow, brandingRow, statsRow] = await Promise.all([
      one("SELECT value FROM settings WHERE tenant_id = $1 AND key = 'landing_page'", [org.id]),
      one("SELECT value FROM settings WHERE tenant_id = $1 AND key = 'branding'", [org.id]),
      one(`
        SELECT
          (SELECT COUNT(*)::int FROM properties WHERE tenant_id = $1 AND published = true AND status = 'available') AS active_listings,
          (SELECT COUNT(*)::int FROM properties WHERE tenant_id = $1 AND status IN ('sold', 'rented')) AS properties_transacted,
          (SELECT COUNT(*)::int FROM users WHERE tenant_id = $1 AND role IN ('agent', 'manager') AND active = true) AS active_agents,
          (SELECT COUNT(*)::int FROM reviews WHERE tenant_id = $1 AND status = 'approved') AS total_reviews,
          (SELECT COALESCE(ROUND(AVG(rating)::numeric, 1), 5.0)::float FROM reviews WHERE tenant_id = $1 AND status = 'approved') AS average_rating
      `, [org.id])
    ]);

    const defaultBranding = {
      primaryColor: '#0066ff',
      secondaryColor: '#5c6b8c',
      tagline: 'Premier Real Estate Brokerage',
      aboutText: `${org.name} is a leading real estate advisory and brokerage firm specializing in residential and commercial properties.`,
    };

    res.json({
      agency: org,
      branding: brandingRow?.value || defaultBranding,
      landing_page: landingRow?.value || DEFAULT_LANDING_CONFIG,
      stats: statsRow || { active_listings: 0, properties_transacted: 0, active_agents: 0, total_reviews: 0, average_rating: 5.0 }
    });
  })
);

// ----------------------------------------------------------------------------
// GET /api/public/plans — public plan listing filtered by audience (Step 2)
// ----------------------------------------------------------------------------
router.get(
  '/plans',
  asyncHandler(async (req, res) => {
    const { audience } = req.query;
    const conds = ['is_active = true'];
    const vals = [];

    if (audience === 'individual') {
      vals.push('individual', 'both');
      conds.push('(audience = $1 OR audience = $2)');
    } else if (audience === 'agency') {
      vals.push('agency', 'both');
      conds.push('(audience = $1 OR audience = $2)');
    }

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const plans = await many(`
      SELECT id, name, code, description, price_monthly, price_annual,
             billing_cycle, commission_rate, max_users, max_properties,
             lead_limit, storage_gb, features, audience, display_order
      FROM plans
      ${where}
      ORDER BY COALESCE(display_order, 99) ASC, (CASE WHEN code = 'custom' THEN 999999 ELSE price_monthly END) ASC
    `, vals);
    res.json(plans);
  })
);

// ----------------------------------------------------------------------------
// POST /api/public/agencies/apply — self-service onboarding application
// ----------------------------------------------------------------------------
router.post(
  '/agencies/apply',
  verifyBotProtection,
  asyncHandler(async (req, res) => {
    const {
      agency_name, name, email, phone, city, address, website, notes,
      admin_name, admin_email, admin_password,
      account_type = 'agency', plan_id, plan_code,
    } = req.body;

    const validAccountType = (account_type || 'agency').trim().toLowerCase();
    if (!['individual', 'agency'].includes(validAccountType)) {
      return res.status(400).json({ error: "account_type must be either 'individual' or 'agency'" });
    }

    const orgName = (agency_name || name || '').trim();
    const contactEmail = (admin_email || email || '').trim();

    if (!orgName || !contactEmail) {
      return res.status(400).json({ error: 'Name and primary email are required' });
    }

    if (admin_password && admin_password.length < 10) {
      return res.status(400).json({ error: 'Password must be at least 10 characters' });
    }

    const applyResult = await withTransaction(async (dbClient) => {
      // Plan validation & selection
      let targetPlan = null;
      if (plan_id) {
        const planRes = await dbClient.query('SELECT * FROM plans WHERE id = $1 AND is_active = true', [plan_id]);
        targetPlan = planRes.rows[0];
      } else if (plan_code) {
        const planRes = await dbClient.query('SELECT * FROM plans WHERE code = $1 AND is_active = true', [plan_code]);
        targetPlan = planRes.rows[0];
      }

      if (targetPlan) {
        if (validAccountType === 'individual' && targetPlan.audience === 'agency') {
          return { error: 'Individual accounts cannot select an agency-tier plan.', status: 400 };
        }
        if (validAccountType === 'agency' && targetPlan.audience === 'individual') {
          return { error: 'Agency accounts cannot select a solo agent plan.', status: 400 };
        }
      } else {
        if (validAccountType === 'individual') {
          const defaultPlan = await dbClient.query("SELECT * FROM plans WHERE code = 'solo' AND is_active = true");
          targetPlan = defaultPlan.rows[0];
        } else {
          const starterPlan = await dbClient.query("SELECT * FROM plans WHERE code = 'starter' AND is_active = true");
          const profPlan = await dbClient.query("SELECT * FROM plans WHERE code = 'professional' AND is_active = true");
          targetPlan = starterPlan.rows[0] || profPlan.rows[0];
        }
      }

      const baseSlug = orgName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      const countExisting = await dbClient.query('SELECT COUNT(*)::int AS count FROM organizations WHERE slug LIKE $1', [`${baseSlug}%`]);
      const existingCount = countExisting.rows[0]?.count || 0;
      const slug = existingCount > 0 ? `${baseSlug}-${existingCount + 1}` : baseSlug;

      const existingEmail = await dbClient.query('SELECT id FROM users WHERE lower(email) = lower($1)', [contactEmail]);
      if (existingEmail.rows.length > 0) {
        return { error: 'A user account with this email address is already registered.', status: 409 };
      }

      // Insert organization with status 'prospect' and specified account_type
      const maxUsers = targetPlan?.max_users || (validAccountType === 'individual' ? 1 : 5);
      const maxProps = targetPlan?.max_properties || 50;

      const orgRes = await dbClient.query(
        `INSERT INTO organizations (
          name, slug, email, phone, city, address, website, notes, status, billing_model,
          account_type, max_users, max_properties
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'prospect', 'subscription', $9, $10, $11)
        RETURNING *`,
        [
          orgName, slug, contactEmail, phone?.trim() || null, city?.trim() || null,
          address?.trim() || null, website?.trim() || null,
          notes ? `Application notes: ${notes}` : `Self-service ${validAccountType} registration application`,
          validAccountType, maxUsers, maxProps
        ]
      );
      const org = orgRes.rows[0];

      // If initial admin password provided, create initial user account (inactive until approval)
      if (admin_password) {
        const hash = await bcrypt.hash(admin_password, 10);
        await dbClient.query(
          `INSERT INTO users (
            name, email, password_hash, role, title, tenant_id, active, permissions
          ) VALUES ($1, $2, $3, 'admin', $4, $5, false, $6)`,
          [
            admin_name || `${orgName} Admin`,
            contactEmail,
            hash,
            validAccountType === 'individual' ? 'Solo Real Estate Agent' : 'Agency Principal / Applicant',
            org.id,
            ['*']
          ]
        );
      }

      // Attach initial subscription
      if (targetPlan) {
        await dbClient.query(
          `INSERT INTO tenant_subscriptions (
            tenant_id, plan_id, status, billing_cycle, current_period_start, current_period_end
          ) VALUES ($1, $2, 'trial', 'monthly', now(), now() + interval '14 days')`,
          [org.id, targetPlan.id]
        );
      }

      return { org, targetPlan };
    });

    if (applyResult.error) {
      return res.status(applyResult.status).json({ error: applyResult.error });
    }

    const { org, targetPlan } = applyResult;

    // Send instant branded confirmation email to the applicant
    notificationService.sendAgencyApplicationReceivedEmail({
      to: contactEmail,
      agencyName: org.name,
      applicantName: admin_name || org.name
    }).catch((err) => console.error('Applicant confirmation email failed:', err.message));

    // Notify all active platform Super Admins (in-app + email)
    const superAdmins = await many("SELECT id, email, name FROM users WHERE role = 'super_admin' AND active = true");
    await Promise.all(
      superAdmins.map((sa) =>
        notificationService.dispatchNotification({
          userId: sa.id,
          type: 'agency.applied',
          title: `New ${validAccountType === 'individual' ? 'Solo Agent' : 'Agency'} Application: ${org.name}`,
          body: `Application received from ${contactEmail}. Click to review and approve workspace.`,
          link: '/admin/organizations',
          metadata: {
            agency_id: org.id,
            agency_name: org.name,
            contact_email: contactEmail,
            account_type: validAccountType
          }
        }).catch((err) => console.error('Super Admin application alert failed:', err.message))
      )
    );

    await logActivity({
      userId: null,
      action: 'agency.applied',
      entityType: 'organization',
      entityId: org.id,
      description: `New ${validAccountType} application received from "${org.name}" (${contactEmail})`,
      tenantId: org.id
    });

    res.status(201).json({
      ok: true,
      message: `Application submitted successfully! Your ${validAccountType === 'individual' ? 'solo agent' : 'agency'} account is pending platform approval.`,
      agency: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        status: org.status,
        account_type: org.account_type,
        plan_name: targetPlan?.name || null,
      }
    });
  })
);

// ----------------------------------------------------------------------------
// GET /api/public/sitemap.xml — dynamic XML sitemap for SEO (Phase 7)
// ----------------------------------------------------------------------------
router.get(
  '/sitemap.xml',
  asyncHandler(async (req, res) => {
    const baseUrl = config.clientUrl || 'http://localhost:5174';

    const [props, projects, agencies] = await Promise.all([
      many('SELECT id, slug, updated_at FROM properties WHERE published = true ORDER BY updated_at DESC LIMIT 1000'),
      many('SELECT id, slug, updated_at FROM development_projects WHERE published = true ORDER BY updated_at DESC LIMIT 500'),
      many("SELECT id, slug, updated_at FROM organizations WHERE status = 'active' ORDER BY updated_at DESC LIMIT 200"),
    ]);

    const urls = [
      { loc: `${baseUrl}/`, priority: '1.0', changefreq: 'daily' },
      { loc: `${baseUrl}/agencies`, priority: '0.9', changefreq: 'daily' },
      ...agencies.map((a) => ({ loc: `${baseUrl}/agency/${a.slug}`, priority: '0.8', changefreq: 'weekly', lastmod: a.updated_at })),
      ...props.map((p) => ({ loc: `${baseUrl}/properties/${p.slug || p.id}`, priority: '0.8', changefreq: 'daily', lastmod: p.updated_at })),
      ...projects.map((pr) => ({ loc: `${baseUrl}/projects/${pr.slug || pr.id}`, priority: '0.8', changefreq: 'weekly', lastmod: pr.updated_at })),
    ];

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>
    <loc>${u.loc}</loc>
    ${u.lastmod ? `<lastmod>${new Date(u.lastmod).toISOString().split('T')[0]}</lastmod>` : ''}
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`).join('\n')}
</urlset>`;

    res.set('Content-Type', 'application/xml');
    res.send(xml);
  })
);

// ----------------------------------------------------------------------------
// POST /api/public/alerts/subscribe — Public alert subscription
// ----------------------------------------------------------------------------
router.post(
  ['/alerts', '/alerts/subscribe'],
  asyncHandler(async (req, res) => {
    const { email, name, tenant_id, criteria = {}, notify_frequency = 'instant', _hp } = req.body;

    // Honeypot bot protection
    if (_hp) {
      return res.json({ ok: true, message: 'Subscribed to property alerts successfully!' });
    }

    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Valid email address is required' });
    }

    const normalizedEmail = email.toLowerCase().trim();

    let resolvedTenantId = null;
    if (tenant_id) {
      const org = await one('SELECT id FROM organizations WHERE id = $1', [tenant_id]);
      if (org) resolvedTenantId = org.id;
    } else if (req.query.agency || req.body.agency) {
      const slug = req.query.agency || req.body.agency;
      const org = await one('SELECT id FROM organizations WHERE slug = $1', [slug]);
      if (org) resolvedTenantId = org.id;
    }
    // Default to tenant 1 if unspecified to guarantee isolation
    if (!resolvedTenantId) {
      resolvedTenantId = 1;
    }

    let client = await one('SELECT id FROM clients WHERE lower(email) = $1 AND tenant_id = $2 LIMIT 1', [normalizedEmail, resolvedTenantId]);
    if (!client) {
      const defaultName = normalizedEmail.split('@')[0].replace(/[._-]/g, ' ');
      client = await one(
        'INSERT INTO clients (name, email, type, tenant_id) VALUES ($1, $2, $3, $4) RETURNING id',
        [defaultName, normalizedEmail, criteria?.listing_type === 'rent' ? 'tenant' : 'buyer', resolvedTenantId]
      );
    }

    const unsubToken = crypto.randomBytes(20).toString('hex');
    const alert = await one(`
      INSERT INTO saved_searches (client_id, tenant_id, email, name, criteria, notify_frequency, active, unsubscribe_token)
      VALUES ($1, $2, $3, COALESCE($4, 'Property Alert'), $5, $6, true, $7)
      RETURNING *
    `, [
      client?.id || null,
      resolvedTenantId,
      normalizedEmail,
      name,
      JSON.stringify(criteria || {}),
      notify_frequency || 'instant',
      unsubToken
    ]);

    res.status(201).json({
      ok: true,
      message: 'Subscribed to property alerts successfully!',
      alert
    });
  })
);

// GET /api/public/alerts/unsubscribe — public one-click unsubscribe
router.get(
  '/alerts/unsubscribe',
  asyncHandler(async (req, res) => {
    const { token } = req.query;
    if (!token) {
      return res.status(400).json({ error: 'Unsubscribe token is required' });
    }

    const alert = await one(
      'UPDATE saved_searches SET active = false WHERE unsubscribe_token = $1 RETURNING id, email, name',
      [token]
    );

    if (!alert) {
      return res.status(404).json({ error: 'Alert subscription not found or link has expired' });
    }

    if (req.accepts('html')) {
      return res.send(`
        <!doctype html>
        <html>
          <head><title>Unsubscribed</title><meta name="viewport" content="width=device-width, initial-scale=1.0"/></head>
          <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 80vh; margin: 0; padding: 16px;">
            <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 32px; max-width: 480px; text-align: center; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
              <h2 style="color: #0f172a; margin-top: 0;">Unsubscribed Successfully</h2>
              <p style="color: #64748b;">You will no longer receive property alert emails for <strong>${alert.name}</strong>.</p>
              <a href="${config.clientUrl}" style="display: inline-block; margin-top: 16px; background: #0284c7; color: white; padding: 10px 20px; border-radius: 6px; text-decoration: none; font-weight: 600;">Return to Homepage</a>
            </div>
          </body>
        </html>
      `);
    }

    res.json({ ok: true, message: 'Unsubscribed from property alerts successfully' });
  })
);

// POST /api/public/alerts/unsubscribe — programmatic unsubscribe
router.post(
  '/alerts/unsubscribe',
  asyncHandler(async (req, res) => {
    const token = req.body?.token || req.query?.token;
    if (!token) {
      return res.status(400).json({ error: 'Unsubscribe token is required' });
    }

    const alert = await one(
      'UPDATE saved_searches SET active = false WHERE unsubscribe_token = $1 RETURNING id, email, name',
      [token]
    );

    if (!alert) {
      return res.status(404).json({ error: 'Alert subscription not found or link has expired' });
    }

    res.json({ ok: true, message: 'Unsubscribed from property alerts successfully' });
  })
);

export default router;



