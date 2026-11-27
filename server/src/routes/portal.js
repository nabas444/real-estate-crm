import { Router } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import config from '../config.js';
import { query, one, many } from '../db.js';
import { asyncHandler, logActivity } from '../util/helpers.js';
import notificationService from '../services/notificationService.js';
import { sendToUser } from '../services/sseService.js';
import { verifyBotProtection } from '../middleware/botProtection.js';

const router = Router();

/**
 * Middleware: Verify Client Portal JWT token
 */
export async function portalAuthRequired(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : (req.cookies?.portal_token || null);

    if (!token) {
      return res.status(401).json({ error: 'Client portal authentication required' });
    }

    const payload = jwt.verify(token, config.jwtSecret);
    if (payload.typ !== 'client' || payload.role !== 'client' || !payload.sub) {
      return res.status(403).json({ error: 'Invalid client portal credentials' });
    }

    const client = await one(`
      SELECT c.*,
             o.name AS organization_name, o.logo_url AS organization_logo, o.slug AS organization_slug, o.status AS organization_status,
             u.id AS agent_id, u.name AS agent_name, u.email AS agent_email, u.phone AS agent_phone,
             u.avatar_url AS agent_avatar, u.title AS agent_title
      FROM clients c
      LEFT JOIN organizations o ON o.id = c.tenant_id
      LEFT JOIN users u ON u.id = c.assigned_agent_id
      WHERE c.id = $1
    `, [payload.sub]);

    if (!client) {
      return res.status(401).json({ error: 'Client account not found' });
    }

    if (['suspended', 'cancelled', 'expired'].includes(client.organization_status)) {
      return res.status(403).json({
        error: `Portal access is unavailable because the agency is ${client.organization_status}.`,
        code: client.organization_status === 'expired' ? 'SUBSCRIPTION_EXPIRED' : (client.organization_status === 'cancelled' ? 'SUBSCRIPTION_CANCELLED' : 'SUBSCRIPTION_SUSPENDED')
      });
    }

    req.client = client;
    req.tenantId = client.tenant_id;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Session expired or invalid token. Please request a new magic link.' });
  }
}

// ── 1. MAGIC LINK AUTHENTICATION ───────────────────────────────────────────

/**
 * POST /api/portal/auth/magic-link
 * Request a passwordless magic link to access the client portal.
 */
router.post(
  '/auth/magic-link',
  verifyBotProtection,
  asyncHandler(async (req, res) => {
    const { email, tenant_id } = req.body;
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Valid email address is required' });
    }

    const normalizedEmail = email.toLowerCase().trim();

    let resolvedTenantId = null;
    if (tenant_id !== undefined && tenant_id !== null && tenant_id !== '') {
      resolvedTenantId = parseInt(tenant_id, 10);
      if (isNaN(resolvedTenantId)) {
        return res.status(400).json({ error: 'Invalid tenant_id' });
      }
      const org = await one('SELECT id, name, status FROM organizations WHERE id = $1', [resolvedTenantId]);
      if (!org) {
        return res.status(404).json({ error: 'Organization not found' });
      }
      if (['suspended', 'cancelled', 'expired'].includes(org.status)) {
        return res.status(403).json({
          error: `Portal access is unavailable because the agency is ${org.status}.`,
          code: org.status === 'expired' ? 'SUBSCRIPTION_EXPIRED' : (org.status === 'cancelled' ? 'SUBSCRIPTION_CANCELLED' : 'SUBSCRIPTION_SUSPENDED')
        });
      }
    }

    // 1. Find existing client or create a new prospect client record
    let client = await one(
      `SELECT * FROM clients WHERE lower(email) = $1 ${resolvedTenantId ? 'AND tenant_id = $2' : ''} LIMIT 1`,
      resolvedTenantId ? [normalizedEmail, resolvedTenantId] : [normalizedEmail]
    );

    if (client) {
      const org = await one('SELECT id, name, status FROM organizations WHERE id = $1', [client.tenant_id]);
      if (org && ['suspended', 'cancelled', 'expired'].includes(org.status)) {
        return res.status(403).json({
          error: `Portal access is unavailable because the agency is ${org.status}.`,
          code: org.status === 'expired' ? 'SUBSCRIPTION_EXPIRED' : (org.status === 'cancelled' ? 'SUBSCRIPTION_CANCELLED' : 'SUBSCRIPTION_SUSPENDED')
        });
      }
    }

    if (!client) {
      if (!resolvedTenantId) {
        return res.status(400).json({ error: 'Organization (tenant_id) is required for new portal registration' });
      }
      const defaultName = normalizedEmail.split('@')[0].replace(/[._-]/g, ' ');
      const clientName = defaultName.charAt(0).toUpperCase() + defaultName.slice(1);
      client = await one(
        `INSERT INTO clients (name, email, type, tenant_id)
         VALUES ($1, $2, 'buyer', $3)
         RETURNING *`,
        [clientName, normalizedEmail, resolvedTenantId]
      );
    }

    // 2. Generate secure token
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24-hour expiration

    await query(
      `INSERT INTO client_portal_tokens (client_id, email, token_hash, tenant_id, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [client.id, normalizedEmail, tokenHash, client.tenant_id, expiresAt]
    );

    const verifyUrl = `${config.clientUrl}/portal/verify?token=${rawToken}`;

    // 3. Send magic link email
    const org = client.tenant_id
      ? await one('SELECT name FROM organizations WHERE id = $1', [client.tenant_id])
      : null;

    notificationService.sendMagicLinkEmail({
      to: normalizedEmail,
      clientName: client.name,
      verifyUrl,
      orgName: org?.name || 'NATSTONE HOMES'
    }).catch((err) => console.error('Magic link email delivery failed:', err.message));

    res.json({
      ok: true,
      message: 'Magic link dispatched! Please check your inbox to sign in.'
    });
  })
);

/**
 * POST /api/portal/auth/verify
 * Exchange magic link token for a signed client session JWT.
 */
router.post(
  '/auth/verify',
  asyncHandler(async (req, res) => {
    const { token } = req.body;
    if (!token) {
      return res.status(400).json({ error: 'Token is required' });
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    const record = await one(
      `SELECT * FROM client_portal_tokens
       WHERE token_hash = $1 AND expires_at > NOW() AND used_at IS NULL`,
      [tokenHash]
    );

    if (!record) {
      return res.status(401).json({ error: 'Invalid or expired magic link. Please request a new one.' });
    }

    // Invalidate token so it cannot be reused
    await query('UPDATE client_portal_tokens SET used_at = NOW() WHERE id = $1', [record.id]);

    const client = await one(`
      SELECT c.*,
             o.name AS organization_name, o.logo_url AS organization_logo, o.slug AS organization_slug, o.status AS organization_status,
             u.id AS agent_id, u.name AS agent_name, u.email AS agent_email, u.phone AS agent_phone,
             u.avatar_url AS agent_avatar, u.title AS agent_title
      FROM clients c
      LEFT JOIN organizations o ON o.id = c.tenant_id
      LEFT JOIN users u ON u.id = c.assigned_agent_id
      WHERE c.id = $1
    `, [record.client_id]);

    if (!client) {
      return res.status(401).json({ error: 'Client account not found' });
    }

    if (['suspended', 'cancelled', 'expired'].includes(client.organization_status)) {
      return res.status(403).json({
        error: `Portal access is unavailable because the agency is ${client.organization_status}.`,
        code: client.organization_status === 'expired' ? 'SUBSCRIPTION_EXPIRED' : (client.organization_status === 'cancelled' ? 'SUBSCRIPTION_CANCELLED' : 'SUBSCRIPTION_SUSPENDED')
      });
    }

    const sessionToken = jwt.sign(
      {
        sub: client.id,
        email: client.email,
        tenantId: client.tenant_id,
        role: 'client',
        typ: 'client'
      },
      config.jwtSecret,
      { expiresIn: '30d' }
    );

    const isProduction = process.env.NODE_ENV === 'production';
    const sameSiteMode = process.env.COOKIE_SAME_SITE || (isProduction && !process.env.COOKIE_DOMAIN ? 'none' : 'lax');

    res.cookie('portal_token', sessionToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite: sameSiteMode,
      maxAge: 30 * 24 * 60 * 60 * 1000,
      path: '/',
      domain: process.env.COOKIE_DOMAIN || undefined
    });

    const csrfToken = crypto.randomBytes(24).toString('hex');
    res.cookie('csrf_token', csrfToken, {
      httpOnly: false,
      secure: isProduction,
      sameSite: sameSiteMode,
      maxAge: 30 * 24 * 60 * 60 * 1000,
      path: '/',
      domain: process.env.COOKIE_DOMAIN || undefined
    });

    res.json({
      ok: true,
      csrfToken,
      client
    });
  })
);

// POST /api/portal/auth/logout — clear client portal session cookie
router.post(
  '/auth/logout',
  asyncHandler(async (req, res) => {
    const isProduction = process.env.NODE_ENV === 'production';
    const sameSiteMode = process.env.COOKIE_SAME_SITE || (isProduction && !process.env.COOKIE_DOMAIN ? 'none' : 'lax');
    const clearOpts = { path: '/', domain: process.env.COOKIE_DOMAIN || undefined, secure: isProduction, sameSite: sameSiteMode };
    res.clearCookie('portal_token', clearOpts);
    res.clearCookie('csrf_token', clearOpts);
    res.json({ ok: true, message: 'Logged out from client portal' });
  })
);

// ── 2. PROTECTED CLIENT PORTAL ENDPOINTS ───────────────────────────────────

/**
 * GET /api/portal/me
 * Client profile, agency information, and assigned real estate agent.
 */
router.get(
  '/me',
  portalAuthRequired,
  asyncHandler(async (req, res) => {
    res.json(req.client);
  })
);

/**
 * GET /api/portal/pipeline
 * Live tracker: inquiries, appointments, and deal stages linked to this client.
 */
router.get(
  '/pipeline',
  portalAuthRequired,
  asyncHandler(async (req, res) => {
    const clientId = req.client.id;
    const email = req.client.email;

    // 1. Inquiries / Leads
    const inquiries = await many(`
      SELECT l.id, l.status, l.source, l.notes, l.created_at, l.updated_at, l.interest_type,
             p.id AS property_id, p.title AS property_title, p.price AS property_price, p.currency AS property_currency,
             v.id AS vehicle_id, v.title AS vehicle_title, v.price AS vehicle_price, v.year AS vehicle_year, v.slug AS vehicle_slug
      FROM leads l
      LEFT JOIN properties p ON p.id = l.interested_property_id
      LEFT JOIN vehicles v ON v.id = l.interested_vehicle_id
      WHERE lower(l.email) = lower($1) AND (l.tenant_id = $2 OR $2 IS NULL)
      ORDER BY l.created_at DESC
    `, [email, req.tenantId]);

    // 2. Scheduled appointments / viewings
    const appointments = await many(`
      SELECT a.id, a.title, a.type, a.status, a.starts_at AS date, a.starts_at, a.ends_at, a.location, a.notes,
             u.name AS agent_name, u.phone AS agent_phone,
             p.title AS property_title,
             v.id AS vehicle_id, TRIM(CONCAT_WS(' ', v.year, vm.name, vmd.name, v.trim)) AS vehicle_title, v.stock_no AS vehicle_stock_no, v.year AS vehicle_year, v.slug AS vehicle_slug
      FROM appointments a
      LEFT JOIN users u ON u.id = a.agent_id
      LEFT JOIN properties p ON p.id = a.property_id
      LEFT JOIN vehicles v ON v.id = a.vehicle_id
      WHERE (a.client_id = $1) AND (a.tenant_id = $2 OR $2 IS NULL)
      ORDER BY a.starts_at ASC
    `, [clientId, req.tenantId]);

    // 3. Deals / Offers in progress
    const deals = await many(`
      SELECT d.id, d.title, d.stage, d.value, d.currency, d.deal_type, d.expected_close, d.created_at, d.updated_at,
             u.name AS agent_name,
             p.id AS property_id, p.title AS property_title,
             v.id AS vehicle_id, TRIM(CONCAT_WS(' ', v.year, vm.name, vmd.name, v.trim)) AS vehicle_title, v.stock_no AS vehicle_stock_no, v.year AS vehicle_year, v.slug AS vehicle_slug
      FROM deals d
      LEFT JOIN users u ON u.id = d.agent_id
      LEFT JOIN properties p ON p.id = d.property_id
      LEFT JOIN vehicles v ON v.id = d.vehicle_id
      WHERE (d.client_id = $1) AND (d.tenant_id = $2 OR $2 IS NULL)
      ORDER BY d.created_at DESC
    `, [clientId, req.tenantId]);

    res.json({
      inquiries,
      appointments,
      deals
    });
  })
);

/**
 * GET /api/portal/favorites
 * Shortlisted / Saved properties and vehicles.
 */
router.get(
  '/favorites',
  portalAuthRequired,
  asyncHandler(async (req, res) => {
    const favorites = await many(`
      SELECT cf.id, cf.client_id, cf.created_at AS favorited_at,
             cf.property_id, cf.vehicle_id,
             CASE WHEN cf.vehicle_id IS NOT NULL THEN 'vehicle' ELSE 'property' END AS module,
             p.title AS property_title, p.price AS property_price, p.type AS property_type, p.location AS property_location, p.currency AS property_currency,
             (SELECT url FROM files f WHERE f.entity_type='property' AND f.entity_id=p.id AND f.category='photo'
              ORDER BY f.sort_order LIMIT 1) AS property_cover,
             TRIM(CONCAT_WS(' ', v.year, vm.name, vmd.name, v.trim)) AS vehicle_title, v.price AS vehicle_price, v.year AS vehicle_year, v.slug AS vehicle_slug,
             v.mileage_km AS vehicle_mileage, v.fuel_type AS vehicle_fuel, v.transmission AS vehicle_transmission,
             (SELECT url FROM vehicle_media vm2 WHERE vm2.vehicle_id = v.id AND vm2.type = 'photo'
              ORDER BY vm2.is_cover DESC, vm2.sort_order ASC LIMIT 1) AS vehicle_cover
      FROM client_favorites cf
      LEFT JOIN properties p ON p.id = cf.property_id
      LEFT JOIN vehicles v ON v.id = cf.vehicle_id
      LEFT JOIN vehicle_makes vm ON vm.id = v.make_id
      LEFT JOIN vehicle_models vmd ON vmd.id = v.model_id
      WHERE cf.client_id = $1
      ORDER BY cf.created_at DESC
    `, [req.client.id]);

    res.json(favorites);
  })
);

/**
 * POST /api/portal/favorites/:propertyId
 * Save / Shortlist a property.
 */
router.post(
  '/favorites/:propertyId',
  portalAuthRequired,
  asyncHandler(async (req, res) => {
    const propertyId = Number(req.params.propertyId);
    const property = await one('SELECT id, tenant_id FROM properties WHERE id = $1', [propertyId]);
    if (!property) return res.status(404).json({ error: 'Property not found' });

    await query(`
      INSERT INTO client_favorites (client_id, property_id, tenant_id)
      VALUES ($1, $2, $3)
      ON CONFLICT (client_id, property_id) DO NOTHING
    `, [req.client.id, propertyId, property.tenant_id || req.tenantId]);

    res.json({ ok: true, message: 'Property saved to favorites' });
  })
);

/**
 * POST /api/portal/favorites/vehicle/:vehicleId
 * Save / Shortlist a vehicle.
 */
router.post(
  '/favorites/vehicle/:vehicleId',
  portalAuthRequired,
  asyncHandler(async (req, res) => {
    const vehicleId = Number(req.params.vehicleId);
    const vehicle = await one('SELECT id, tenant_id FROM vehicles WHERE id = $1', [vehicleId]);
    if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });

    await query(`
      INSERT INTO client_favorites (client_id, vehicle_id, tenant_id)
      VALUES ($1, $2, $3)
      ON CONFLICT (client_id, vehicle_id) WHERE vehicle_id IS NOT NULL DO NOTHING
    `, [req.client.id, vehicleId, vehicle.tenant_id || req.tenantId]);

    res.json({ ok: true, message: 'Vehicle saved to favorites' });
  })
);

/**
 * DELETE /api/portal/favorites/:propertyId
 * Remove property from saved favorites.
 */
router.delete(
  '/favorites/:propertyId',
  portalAuthRequired,
  asyncHandler(async (req, res) => {
    const propertyId = Number(req.params.propertyId);
    await query(
      'DELETE FROM client_favorites WHERE client_id = $1 AND property_id = $2',
      [req.client.id, propertyId]
    );
    res.json({ ok: true, message: 'Property removed from favorites' });
  })
);

/**
 * DELETE /api/portal/favorites/vehicle/:vehicleId
 * Remove vehicle from saved favorites.
 */
router.delete(
  '/favorites/vehicle/:vehicleId',
  portalAuthRequired,
  asyncHandler(async (req, res) => {
    const vehicleId = Number(req.params.vehicleId);
    await query(
      'DELETE FROM client_favorites WHERE client_id = $1 AND vehicle_id = $2',
      [req.client.id, vehicleId]
    );
    res.json({ ok: true, message: 'Vehicle removed from favorites' });
  })
);

/**
 * GET /api/portal/alerts
 * Saved search subscriptions and notification criteria.
 */
router.get(
  '/alerts',
  portalAuthRequired,
  asyncHandler(async (req, res) => {
    const alerts = await many(`
      SELECT * FROM saved_searches
      WHERE client_id = $1 OR lower(email) = lower($2)
      ORDER BY created_at DESC
    `, [req.client.id, req.client.email]);
    res.json(alerts);
  })
);

/**
 * POST /api/portal/alerts
 * Create a new saved search alert subscription.
 */
router.post(
  '/alerts',
  portalAuthRequired,
  asyncHandler(async (req, res) => {
    const { name, criteria, notify_frequency = 'instant' } = req.body;
    const unsubToken = crypto.randomBytes(20).toString('hex');
    const alert = await one(`
      INSERT INTO saved_searches (client_id, tenant_id, email, name, criteria, notify_frequency, active, unsubscribe_token)
      VALUES ($1, $2, $3, COALESCE($4, 'Property Alert'), $5, $6, true, $7)
      RETURNING *
    `, [
      req.client.id,
      req.tenantId,
      req.client.email,
      name,
      JSON.stringify(criteria || {}),
      notify_frequency,
      unsubToken
    ]);

    res.status(201).json(alert);
  })
);

/**
 * DELETE /api/portal/alerts/:id
 * Remove a saved search alert.
 */
router.delete(
  '/alerts/:id',
  portalAuthRequired,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await query(
      'DELETE FROM saved_searches WHERE id = $1 AND (client_id = $2 OR lower(email) = lower($3))',
      [id, req.client.id, req.client.email]
    );
    res.json({ ok: true, message: 'Alert unsubscribed successfully' });
  })
);

/**
 * GET /api/portal/messages
 * Conversation stream between client and their assigned agent.
 */
router.get(
  '/messages',
  portalAuthRequired,
  asyncHandler(async (req, res) => {
    const messages = await many(`
      SELECT cm.*, u.name AS agent_name, u.avatar_url AS agent_avatar
      FROM client_messages cm
      LEFT JOIN users u ON u.id = cm.agent_id
      WHERE cm.client_id = $1
      ORDER BY cm.created_at ASC
    `, [req.client.id]);

    // Mark unread messages from agent as read
    await query(`
      UPDATE client_messages
      SET read_at = NOW()
      WHERE client_id = $1 AND sender_type = 'agent' AND read_at IS NULL
    `, [req.client.id]);

    res.json(messages);
  })
);

/**
 * POST /api/portal/messages
 * Send message from client to assigned agent.
 */
router.post(
  '/messages',
  portalAuthRequired,
  asyncHandler(async (req, res) => {
    const { message } = req.body;
    if (!message || message.trim().length === 0) {
      return res.status(400).json({ error: 'Message content is required' });
    }

    const agentId = req.client.assigned_agent_id;

    const created = await one(`
      INSERT INTO client_messages (client_id, agent_id, tenant_id, sender_type, sender_name, message)
      VALUES ($1, $2, $3, 'client', $4, $5)
      RETURNING *
    `, [
      req.client.id,
      agentId || null,
      req.tenantId,
      req.client.name,
      message.trim()
    ]);

    // If client has an assigned agent, push real-time notification via SSE & create notification record
    if (agentId) {
      await query(`
        INSERT INTO notifications (user_id, tenant_id, title, body, type, link)
        VALUES ($1, $2, $3, $4, 'client_message', $5)
      `, [
        agentId,
        req.tenantId,
        `New Message from ${req.client.name}`,
        message.trim().slice(0, 120),
        `/clients/${req.client.id}`
      ]);

      sendToUser(agentId, 'client_message', {
        id: created.id,
        clientId: req.client.id,
        clientName: req.client.name,
        message: created.message,
        createdAt: created.created_at
      });
    }

    res.status(201).json(created);
  })
);

/**
 * POST /api/portal/reviews
 * Submit a verified review tied to a deal or visited property.
 */
router.post(
  '/reviews',
  portalAuthRequired,
  asyncHandler(async (req, res) => {
    const { rating, comment, property_id, deal_id } = req.body;

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Rating must be an integer between 1 and 5' });
    }
    if (!comment || comment.trim().length < 10) {
      return res.status(400).json({ error: 'Comment must be at least 10 characters long' });
    }

    let targetType = 'agency';
    let targetId = null;
    let targetTitle = req.client.organization_name || 'Agency Service';

    if (property_id) {
      const prop = await one('SELECT id, title FROM properties WHERE id = $1', [property_id]);
      if (prop) {
        targetType = 'property';
        targetId = prop.id;
        targetTitle = prop.title;
      }
    } else if (deal_id) {
      const deal = await one('SELECT id, title FROM deals WHERE id = $1 AND client_id = $2', [deal_id, req.client.id]);
      if (deal) {
        targetType = 'service';
        targetId = deal.id;
        targetTitle = `Closed Transaction: ${deal.title}`;
      }
    }

    const review = await one(`
      INSERT INTO reviews (
        reviewer_name, reviewer_email, reviewer_type, rating, comment,
        target_type, target_id, target_title,
        status, verified, is_verified, verified_at,
        client_id, deal_id, tenant_id
      )
      VALUES ($1, $2, 'client', $3, $4, $5, $6, $7, 'approved', true, true, NOW(), $8, $9, $10)
      RETURNING *
    `, [
      req.client.name,
      req.client.email,
      rating,
      comment.trim(),
      targetType,
      targetId,
      targetTitle,
      req.client.id,
      deal_id || null,
      req.tenantId
    ]);

    await logActivity({
      userId: req.client.assigned_agent_id || null,
      action: 'create',
      entityType: 'review',
      entityId: review.id,
      description: `Verified client review submitted by ${req.client.name} (${rating} stars)`,
      tenantId: req.tenantId
    });

    res.status(201).json({
      ok: true,
      message: 'Verified review submitted successfully!',
      review
    });
  })
);

export default router;
