import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { one, many, query, pool, withTransaction } from '../db.js';
import { authRequired, requireSuperAdmin } from '../middleware/auth.js';
import { asyncHandler, logActivity, buildUpdate } from '../util/helpers.js';
import { parsePagination } from '../util/pagination.js';
import notificationService from '../services/notificationService.js';
import {
  evaluateSubscriptionLifecycle,
  recordPayment,
  extendGracePeriod,
  forceSuspend,
  forceReactivate
} from '../services/subscriptionLifecycleService.js';
import { runLifecycleJobWithLock } from '../services/lifecycleCron.js';
import { checkAndSendSubscriptionReminders } from '../jobs/subscriptionReminders.js';
import { reconcilePendingUpgradeRequests, applyPlanChangeToTenant } from '../services/planUpgradeService.js';

const router = Router();
router.use(authRequired, requireSuperAdmin);

// ── 1. PLATFORM DASHBOARD METRICS ──────────────────────────────────────────
router.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    // Platform-wide counts
    const counts = await one(`
      SELECT 
        (SELECT COUNT(*)::int FROM organizations) AS total_agencies,
        (SELECT COUNT(*)::int FROM organizations WHERE status = 'active') AS active_agencies,
        (SELECT COUNT(*)::int FROM organizations WHERE status = 'trial') AS trial_agencies,
        (SELECT COUNT(*)::int FROM organizations WHERE status = 'suspended') AS suspended_agencies,
        (SELECT COUNT(*)::int FROM users WHERE role != 'super_admin' AND active = true) AS total_users,
        (SELECT COUNT(*)::int FROM properties) AS total_properties,
        (SELECT COUNT(*)::int FROM deals) AS total_deals,
        (SELECT COALESCE(SUM(value), 0)::numeric FROM deals WHERE stage = 'closed_won') AS total_deal_volume,
        (SELECT COALESCE(SUM(commission), 0)::numeric FROM deals WHERE stage = 'closed_won') AS total_agency_commission
    `);

    // MRR & Subscription breakdown
    const subStats = await one(`
      SELECT 
        COALESCE(SUM(
          CASE 
            WHEN ts.custom_price IS NOT NULL THEN ts.custom_price
            WHEN o.custom_price IS NOT NULL THEN o.custom_price
            WHEN ts.billing_cycle = 'annual' THEN (p.price_annual / 12)
            ELSE p.price_monthly
          END
        ), 0)::numeric AS mrr
      FROM tenant_subscriptions ts
      JOIN organizations o ON o.id = ts.tenant_id
      JOIN plans p ON p.id = ts.plan_id
      WHERE ts.status IN ('active', 'trial') AND o.status = 'active'
    `);

    const mrr = Number(subStats?.mrr || 0);
    const arr = mrr * 12;

    // Subscriptions by plan
    const planBreakdown = await many(`
      SELECT p.name AS plan_name, p.code, COUNT(ts.id)::int AS tenant_count,
             COALESCE(SUM(
               CASE 
                 WHEN ts.custom_price IS NOT NULL THEN ts.custom_price
                 ELSE p.price_monthly 
               END
             ), 0)::numeric AS plan_mrr
      FROM plans p
      LEFT JOIN tenant_subscriptions ts ON ts.plan_id = p.id AND ts.status = 'active'
      GROUP BY p.id, p.name, p.code
      ORDER BY p.price_monthly ASC
    `);

    // Billing model breakdown
    const billingBreakdown = await many(`
      SELECT billing_model, COUNT(*)::int AS count
      FROM organizations
      GROUP BY billing_model
    `);

    // Recent agencies
    const recentAgencies = await many(`
      SELECT o.id, o.name, o.slug, o.city, o.status, o.billing_model, o.created_at,
             p.name AS plan_name,
             (SELECT COUNT(*)::int FROM users u WHERE u.tenant_id = o.id) AS user_count,
             (SELECT COUNT(*)::int FROM properties pr WHERE pr.tenant_id = o.id) AS property_count
      FROM organizations o
      LEFT JOIN tenant_subscriptions ts ON ts.tenant_id = o.id AND ts.status IN ('active', 'trial')
      LEFT JOIN plans p ON p.id = ts.plan_id
      ORDER BY o.created_at DESC
      LIMIT 6
    `);

    // Recent platform activities
    const recentActivities = await many(`
      SELECT a.*, u.name AS user_name, u.email AS user_email, o.name AS tenant_name
      FROM activities a
      LEFT JOIN users u ON u.id = a.user_id
      LEFT JOIN organizations o ON o.id = a.tenant_id
      ORDER BY a.created_at DESC
      LIMIT 10
    `);

    // Recent SaaS invoices
    const recentInvoices = await many(`
      SELECT i.*, o.name AS tenant_name
      FROM invoices i
      JOIN organizations o ON o.id = i.tenant_id
      ORDER BY i.created_at DESC
      LIMIT 6
    `);

    // Per-actor-type breakdowns (roles, active vs dormant)
    const actorRoles = await many(`
      SELECT 
        role,
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE active = true)::int AS active,
        COUNT(*) FILTER (WHERE active = false)::int AS inactive,
        COUNT(*) FILTER (WHERE last_login_at IS NULL OR last_login_at < NOW() - INTERVAL '30 days')::int AS dormant
      FROM users
      WHERE role != 'super_admin'
      GROUP BY role
      ORDER BY total DESC
    `);

    const dormantUsers = await one(`
      SELECT COUNT(*)::int AS total_dormant
      FROM users
      WHERE role != 'super_admin'
        AND (last_login_at IS NULL OR last_login_at < NOW() - INTERVAL '30 days')
    `);

    // Lifecycle breakdown of tenant organizations
    const lifecycleBreakdown = await many(`
      SELECT 
        status,
        COUNT(*)::int AS count
      FROM organizations
      GROUP BY status
      ORDER BY count DESC
    `);

    // Organization account type breakdown (solo agent vs agency)
    const accountTypeBreakdown = await many(`
      SELECT 
        COALESCE(account_type, 'agency') AS account_type,
        COUNT(*)::int AS count
      FROM organizations
      GROUP BY account_type
    `);

    // Aggregate seat capacity vs active seats used
    const seatUtilization = await one(`
      SELECT 
        COALESCE(SUM(o.max_users), 0)::int AS total_seat_capacity,
        (SELECT COUNT(*)::int FROM users WHERE role != 'super_admin' AND active = true) AS active_seats_used
      FROM organizations o
    `);

    res.json({
      counts: {
        ...counts,
        mrr,
        arr,
        dormant_users: dormantUsers?.total_dormant || 0,
        total_seat_capacity: seatUtilization?.total_seat_capacity || 0,
        active_seats_used: seatUtilization?.active_seats_used || 0
      },
      actorBreakdown: {
        roles: actorRoles,
        totalDormant: dormantUsers?.total_dormant || 0,
        seatUtilization
      },
      lifecycleBreakdown,
      accountTypeBreakdown,
      planBreakdown,
      billingBreakdown,
      recentAgencies,
      recentActivities,
      recentInvoices
    });
  })
);

// GET /api/platform/actor-metrics — Dedicated actor telemetry and lifecycle breakdown
router.get(
  '/actor-metrics',
  asyncHandler(async (req, res) => {
    const roles = await many(`
      SELECT 
        role,
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE active = true)::int AS active,
        COUNT(*) FILTER (WHERE active = false)::int AS inactive,
        COUNT(*) FILTER (WHERE last_login_at IS NULL OR last_login_at < NOW() - INTERVAL '30 days')::int AS dormant
      FROM users
      WHERE role != 'super_admin'
      GROUP BY role
      ORDER BY total DESC
    `);

    const dormantUsers = await many(`
      SELECT u.id, u.name, u.email, u.role, u.active, u.last_login_at, u.created_at,
             o.name AS organization_name, o.id AS tenant_id
      FROM users u
      LEFT JOIN organizations o ON o.id = u.tenant_id
      WHERE u.role != 'super_admin'
        AND (u.last_login_at IS NULL OR u.last_login_at < NOW() - INTERVAL '30 days')
      ORDER BY u.last_login_at ASC NULLS FIRST
      LIMIT 20
    `);

    const seatUtilization = await many(`
      SELECT o.id, o.name, o.slug, o.account_type, o.status,
             COALESCE(o.max_users, 5) AS max_seats,
             (SELECT COUNT(*)::int FROM users u WHERE u.tenant_id = o.id AND u.active = true) AS active_users,
             (SELECT COUNT(*)::int FROM properties p WHERE p.tenant_id = o.id) AS active_properties
      FROM organizations o
      ORDER BY active_users DESC
      LIMIT 15
    `);

    const lifecycleBreakdown = await many(`
      SELECT status, COUNT(*)::int AS count
      FROM organizations
      GROUP BY status
    `);

    const recentSubscriptionEvents = await many(`
      SELECT se.*, o.name AS tenant_name
      FROM subscription_events se
      LEFT JOIN organizations o ON o.id = se.tenant_id
      ORDER BY se.created_at DESC
      LIMIT 15
    `);

    res.json({
      roles,
      dormantUsers,
      seatUtilization,
      lifecycleBreakdown,
      recentSubscriptionEvents
    });
  })
);

// ── 2. ORGANIZATIONS MANAGEMENT ───────────────────────────────────────────
// GET /api/platform/organizations
router.get(
  '/organizations',
  asyncHandler(async (req, res) => {
    const { q, status, billing_model, plan_id, account_type } = req.query;
    const conds = [];
    const vals = [];

    if (q) {
      vals.push(`%${q}%`);
      conds.push(`(o.name ILIKE $${vals.length} OR o.slug ILIKE $${vals.length} OR o.email ILIKE $${vals.length} OR o.city ILIKE $${vals.length})`);
    }
    if (status) {
      vals.push(status);
      conds.push(`o.status = $${vals.length}`);
    }
    if (billing_model) {
      vals.push(billing_model);
      conds.push(`o.billing_model = $${vals.length}`);
    }
    if (plan_id) {
      vals.push(plan_id);
      conds.push(`ts.plan_id = $${vals.length}`);
    }
    if (account_type && account_type !== 'all') {
      vals.push(account_type);
      conds.push(`o.account_type = $${vals.length}`);
    }

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

    const rows = await many(`
      SELECT o.*,
             ts.id AS subscription_id, ts.status AS subscription_status, ts.billing_cycle,
             ts.current_period_end, ts.custom_price AS sub_custom_price,
             p.id AS plan_id, p.name AS plan_name, p.code AS plan_code, p.price_monthly AS plan_price,
             (SELECT COUNT(*)::int FROM users u WHERE u.tenant_id = o.id) AS users_count,
             (SELECT COUNT(*)::int FROM properties pr WHERE pr.tenant_id = o.id) AS properties_count,
             (SELECT COUNT(*)::int FROM deals d WHERE d.tenant_id = o.id) AS deals_count,
             (SELECT COALESCE(SUM(value), 0)::numeric FROM deals d WHERE d.tenant_id = o.id AND d.stage = 'closed_won') AS deals_volume
      FROM organizations o
      LEFT JOIN tenant_subscriptions ts ON ts.tenant_id = o.id AND ts.status IN ('active', 'trial', 'past_due')
      LEFT JOIN plans p ON p.id = ts.plan_id
      ${where}
      ORDER BY o.created_at DESC
    `, vals);

    res.json(rows);
  })
);

// POST /api/platform/organizations — Create new tenant agency & initial admin
router.post(
  '/organizations',
  asyncHandler(async (req, res) => {
    const {
      name, slug, email, phone, city, address, website,
      billing_model = 'subscription', plan_id,
      custom_price = null, custom_commission_rate = null,
      max_users = null, max_properties = null,
      admin_name, admin_email, admin_password,
      account_type = 'agency',
    } = req.body;

    const validAccountType = (account_type || 'agency').trim().toLowerCase();
    if (!['individual', 'agency'].includes(validAccountType)) {
      return res.status(400).json({ error: "account_type must be either 'individual' or 'agency'" });
    }

    if (!name || !email) {
      return res.status(400).json({ error: 'Agency name and contact email are required' });
    }

    const cleanSlug = slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

    const existingSlug = await one('SELECT id FROM organizations WHERE lower(slug) = lower($1)', [cleanSlug]);
    if (existingSlug) {
      return res.status(409).json({ error: 'An organization with this slug already exists' });
    }

    if (admin_email) {
      const existingEmail = await one('SELECT id FROM users WHERE lower(email) = lower($1)', [admin_email]);
      if (existingEmail) {
        return res.status(409).json({ error: 'Admin email is already registered' });
      }
    }

    if (admin_password && admin_password.length < 10) {
      return res.status(400).json({ error: 'Password must be at least 10 characters' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 1. Insert organization
      const orgRes = await client.query(`
        INSERT INTO organizations (
          name, slug, email, phone, city, address, website,
          billing_model, status, custom_price, custom_commission_rate,
          max_users, max_properties, account_type
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', $9, $10, $11, $12, $13)
        RETURNING *
      `, [
        name, cleanSlug, email, phone || null, city || null, address || null, website || null,
        billing_model, custom_price, custom_commission_rate, max_users, max_properties, validAccountType
      ]);
      const org = orgRes.rows[0];

      // 2. Insert subscription
      let chosenPlanId = plan_id;
      if (!chosenPlanId) {
        const defaultPlan = validAccountType === 'individual'
          ? await one("SELECT id FROM plans WHERE code = 'solo'")
          : await one("SELECT id FROM plans WHERE code = 'starter' OR code = 'professional'");
        chosenPlanId = defaultPlan?.id || 2;
      }
      const subRes = await client.query(`
        INSERT INTO tenant_subscriptions (
          tenant_id, plan_id, status, billing_cycle,
          current_period_start, current_period_end, custom_price
        )
        VALUES ($1, $2, 'active', 'monthly', now(), now() + INTERVAL '30 days', $3)
        RETURNING *
      `, [org.id, chosenPlanId, custom_price]);

      // 3. Create initial Agency Admin user if provided
      let adminUser = null;
      if (admin_email && admin_password) {
        const hash = await bcrypt.hash(admin_password, 10);
        const userRes = await client.query(`
          INSERT INTO users (
            name, email, password_hash, role, title, tenant_id, active, permissions
          )
          VALUES ($1, $2, $3, 'admin', 'Agency Principal / Admin', $4, true, $5)
          RETURNING id, name, email, role, title, tenant_id
        `, [
          admin_name || `${name} Admin`,
          admin_email,
          hash,
          org.id,
          ['*']
        ]);
        adminUser = userRes.rows[0];
      }

      await client.query('COMMIT');

      await logActivity(
        req.user.id,
        'create',
        'organization',
        org.id,
        `Created new tenant agency "${org.name}" (Plan ID: ${chosenPlanId})`,
        null,
        org.id
      );

      res.status(201).json({
        organization: org,
        subscription: subRes.rows[0],
        adminUser
      });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  })
);

// GET /api/platform/organizations/:id — full details
router.get(
  '/organizations/:id',
  asyncHandler(async (req, res) => {
    const org = await one(`
      SELECT o.*,
             ts.id AS subscription_id, ts.status AS subscription_status, ts.billing_cycle,
             ts.current_period_start, ts.current_period_end, ts.custom_price AS sub_custom_price,
             p.id AS plan_id, p.name AS plan_name, p.code AS plan_code, p.price_monthly AS plan_price,
             p.max_users AS plan_max_users, p.max_properties AS plan_max_properties
      FROM organizations o
      LEFT JOIN tenant_subscriptions ts ON ts.tenant_id = o.id AND ts.status IN ('active', 'trial', 'past_due')
      LEFT JOIN plans p ON p.id = ts.plan_id
      WHERE o.id = $1
    `, [req.params.id]);

    if (!org) return res.status(404).json({ error: 'Organization not found' });

    const users = await many(`
      SELECT id, name, email, phone, role, title, avatar_url, active, created_at
      FROM users WHERE tenant_id = $1 ORDER BY role, name
    `, [req.params.id]);

    const properties = await many(`
      SELECT id, title, ref_code, type, listing_type, price, status, views, inquiries, created_at
      FROM properties WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 10
    `, [req.params.id]);

    const invoices = await many(`
      SELECT * FROM invoices WHERE tenant_id = $1 ORDER BY created_at DESC
    `, [req.params.id]);

    const stats = await one(`
      SELECT 
        (SELECT COUNT(*)::int FROM properties WHERE tenant_id = $1) AS properties_count,
        (SELECT COUNT(*)::int FROM leads WHERE tenant_id = $1) AS leads_count,
        (SELECT COUNT(*)::int FROM deals WHERE tenant_id = $1) AS deals_count,
        (SELECT COUNT(*)::int FROM clients WHERE tenant_id = $1) AS clients_count,
        (SELECT COALESCE(SUM(value), 0)::numeric FROM deals WHERE tenant_id = $1 AND stage = 'closed_won') AS closed_volume,
        (SELECT COALESCE(SUM(commission), 0)::numeric FROM deals WHERE tenant_id = $1 AND stage = 'closed_won') AS closed_commission
    `, [req.params.id]);

    res.json({
      organization: org,
      users,
      properties,
      invoices,
      stats
    });
  })
);

// PUT /api/platform/organizations/:id — update agency config & status
router.put(
  '/organizations/:id',
  asyncHandler(async (req, res) => {
    const allowed = [
      'name', 'slug', 'domain', 'logo_url', 'email', 'phone', 'city', 'address', 'website',
      'billing_model', 'status', 'custom_price', 'custom_commission_rate',
      'max_users', 'max_properties', 'notes', 'account_type'
    ];
    const { clause, values, nextIndex } = buildUpdate(req.body, allowed);
    if (!clause && !req.body.plan_id) return res.status(400).json({ error: 'No update fields provided' });

    let updated = null;
    if (clause) {
      values.push(req.params.id);
      updated = await one(`
        UPDATE organizations SET ${clause}, updated_at = now()
        WHERE id = $${nextIndex}
        RETURNING *
      `, values);
    } else {
      updated = await one('SELECT * FROM organizations WHERE id = $1', [req.params.id]);
    }

    if (!updated) return res.status(404).json({ error: 'Organization not found' });

    // If plan_id was sent, update subscription, sync plan limits and reconcile upgrade requests
    if (req.body.plan_id) {
      await applyPlanChangeToTenant({
        tenantId: req.params.id,
        planId: req.body.plan_id,
        reviewerId: req.user.id,
        customPrice: req.body.custom_price,
        maxUsers: req.body.max_users,
        maxProperties: req.body.max_properties,
        reason: 'Plan updated via platform organization editor'
      });
    }

    await logActivity(
      req.user.id,
      'update',
      'organization',
      updated.id,
      `Super Admin updated organization "${updated.name}"`,
      null,
      updated.id
    );

    res.json(updated);
  })
);

// ── 3. PLANS MANAGEMENT ───────────────────────────────────────────────────
// GET /api/platform/plans
router.get(
  '/plans',
  asyncHandler(async (req, res) => {
    const { audience } = req.query;
    let cond = '';
    const vals = [];
    if (audience === 'individual') {
      vals.push('individual', 'both');
      cond = 'WHERE p.audience = $1 OR p.audience = $2';
    } else if (audience === 'agency') {
      vals.push('agency', 'both');
      cond = 'WHERE p.audience = $1 OR p.audience = $2';
    }

    const rows = await many(`
      SELECT p.*,
             (SELECT COUNT(*)::int FROM tenant_subscriptions ts WHERE ts.plan_id = p.id AND ts.status = 'active') AS active_subscriptions
      FROM plans p
      ${cond}
      ORDER BY COALESCE(p.display_order, 99) ASC, (CASE WHEN p.code = 'custom' THEN 999999 ELSE p.price_monthly END) ASC
    `, vals);
    res.json(rows);
  })
);

// POST /api/platform/plans
router.post(
  '/plans',
  asyncHandler(async (req, res) => {
    const { name, code, description, price_monthly, price_annual, max_users, max_properties, features, is_active, audience = 'agency' } = req.body;
    if (!name || !code) return res.status(400).json({ error: 'Plan name and code are required' });

    const created = await one(`
      INSERT INTO plans (name, code, description, price_monthly, price_annual, max_users, max_properties, features, is_active, audience)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9, true), $10)
      RETURNING *
    `, [
      name, code.toLowerCase(), description || null,
      price_monthly || 0, price_annual || 0,
      max_users || 5, max_properties || 50,
      JSON.stringify(features || []),
      is_active,
      audience
    ]);

    await logActivity(req.user.id, 'create', 'plan', created.id, `Created plan tier: ${created.name}`);
    res.status(201).json(created);
  })
);

// PUT /api/platform/plans/:id
router.put(
  '/plans/:id',
  asyncHandler(async (req, res) => {
    const allowed = ['name', 'description', 'price_monthly', 'price_annual', 'max_users', 'max_properties', 'features', 'is_active', 'audience', 'display_order', 'billing_cycle'];
    const body = { ...req.body };
    if (body.features && typeof body.features !== 'string') {
      body.features = JSON.stringify(body.features);
    }
    const { clause, values, nextIndex } = buildUpdate(body, allowed);
    if (!clause) return res.status(400).json({ error: 'No fields to update' });

    values.push(req.params.id);
    const updated = await one(`
      UPDATE plans SET ${clause}, updated_at = now()
      WHERE id = $${nextIndex}
      RETURNING *
    `, values);

    if (!updated) return res.status(404).json({ error: 'Plan not found' });
    await logActivity(req.user.id, 'update', 'plan', updated.id, `Updated plan tier: ${updated.name}`);
    res.json(updated);
  })
);

// ── 4. SUBSCRIPTIONS MANAGEMENT ───────────────────────────────────────────
// GET /api/platform/subscriptions
router.get(
  '/subscriptions',
  asyncHandler(async (req, res) => {
    const rows = await many(`
      SELECT ts.*,
             o.name AS organization_name, o.slug AS organization_slug, o.status AS organization_status,
             p.name AS plan_name, p.code AS plan_code, p.price_monthly, p.price_annual
      FROM tenant_subscriptions ts
      JOIN organizations o ON o.id = ts.tenant_id
      JOIN plans p ON p.id = ts.plan_id
      ORDER BY ts.created_at DESC
    `);
    res.json(rows);
  })
);

// PUT /api/platform/subscriptions/:id
router.put(
  '/subscriptions/:id',
  asyncHandler(async (req, res) => {
    const { status, plan_id, billing_cycle, custom_price, current_period_end } = req.body;
    const updated = await one(`
      UPDATE tenant_subscriptions
      SET 
        status = COALESCE($1, status),
        plan_id = COALESCE($2, plan_id),
        billing_cycle = COALESCE($3, billing_cycle),
        custom_price = $4,
        current_period_end = COALESCE($5, current_period_end),
        updated_at = now()
      WHERE id = $6
      RETURNING *
    `, [status, plan_id, billing_cycle, custom_price, current_period_end, req.params.id]);

    if (!updated) return res.status(404).json({ error: 'Subscription not found' });

    // If plan_id was updated, sync organization limits and reconcile upgrade requests
    if (plan_id) {
      const plan = await one('SELECT * FROM plans WHERE id = $1', [plan_id]);
      if (plan) {
        await query(
          `UPDATE organizations
           SET max_users = $1, max_properties = $2, updated_at = now()
           WHERE id = $3`,
          [plan.max_users, plan.max_properties, updated.tenant_id]
        );

        await reconcilePendingUpgradeRequests({
          tenantId: updated.tenant_id,
          newPlanId: plan.id,
          reviewerId: req.user.id,
          reason: 'Plan updated via platform subscription editor'
        });
      }
    }

    await logActivity(req.user.id, 'update', 'subscription', updated.id, `Updated subscription #${updated.id}`);
    res.json(updated);
  })
);

// ── 4b. UPGRADE REQUESTS MANAGEMENT ───────────────────────────────────────
// GET /api/platform/upgrade-requests
router.get(
  '/upgrade-requests',
  asyncHandler(async (req, res) => {
    const { status } = req.query;
    const conds = [];
    const vals = [];

    if (status) {
      vals.push(status);
      conds.push(`ur.status = $${vals.length}`);
    }

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

    const requests = await many(
      `SELECT ur.*,
              o.name AS agency_name,
              o.slug AS agency_slug,
              o.account_type AS agency_account_type,
              cp.name AS current_plan_name,
              cp.code AS current_plan_code,
              rp.name AS requested_plan_name,
              rp.code AS requested_plan_code,
              rp.price_monthly AS requested_plan_price,
              rp.max_users AS requested_plan_max_users,
              rp.max_properties AS requested_plan_max_properties,
              u.name AS requested_by_name,
              u.email AS requested_by_email,
              reviewer.name AS reviewed_by_name
       FROM plan_upgrade_requests ur
       JOIN organizations o ON o.id = ur.tenant_id
       LEFT JOIN plans cp ON cp.id = ur.current_plan_id
       JOIN plans rp ON rp.id = ur.requested_plan_id
       LEFT JOIN users u ON u.id = ur.requested_by
       LEFT JOIN users reviewer ON reviewer.id = ur.reviewed_by
       ${where}
       ORDER BY ur.created_at DESC`,
      vals
    );

    res.json({ requests });
  })
);

// POST /api/platform/upgrade-requests/:id/review
router.post(
  '/upgrade-requests/:id/review',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { action, admin_notes } = req.body;

    if (!['approved', 'rejected'].includes(action)) {
      return res.status(400).json({ error: 'Action must be either "approved" or "rejected"' });
    }

    const upgradeReq = await one(
      `SELECT ur.*,
              o.name AS agency_name,
              rp.name AS requested_plan_name,
              rp.max_users AS requested_plan_max_users,
              rp.max_properties AS requested_plan_max_properties,
              u.id AS user_id,
              u.name AS user_name,
              u.email AS user_email
       FROM plan_upgrade_requests ur
       JOIN organizations o ON o.id = ur.tenant_id
       JOIN plans rp ON rp.id = ur.requested_plan_id
       JOIN users u ON u.id = ur.requested_by
       WHERE ur.id = $1`,
      [id]
    );

    if (!upgradeReq) {
      return res.status(404).json({ error: 'Upgrade request not found' });
    }

    if (upgradeReq.status !== 'pending') {
      return res.status(400).json({
        error: `This upgrade request has already been ${upgradeReq.status}.`
      });
    }

    if (action === 'approved') {
      // 1. Upgrade subscription and sync organization limits
      await query(`
        UPDATE tenant_subscriptions
        SET plan_id = $1, status = 'active', updated_at = now()
        WHERE tenant_id = $2
      `, [upgradeReq.requested_plan_id, upgradeReq.tenant_id]);

      await query(`
        UPDATE organizations
        SET max_users = $1, max_properties = $2, account_type = 'agency', updated_at = now()
        WHERE id = $3
      `, [upgradeReq.requested_plan_max_users, upgradeReq.requested_plan_max_properties, upgradeReq.tenant_id]);
    }

    // 2. Update request record
    const updated = await one(
      `UPDATE plan_upgrade_requests
       SET status = $1,
           admin_notes = $2,
           reviewed_by = $3,
           reviewed_at = now(),
           updated_at = now()
       WHERE id = $4
       RETURNING *`,
      [action, admin_notes || null, req.user.id, id]
    );

    await logActivity(
      req.user.id,
      action,
      'plan_upgrade_request',
      upgradeReq.id,
      `Superadmin ${action} plan upgrade request for "${upgradeReq.agency_name}" to ${upgradeReq.requested_plan_name}`,
      null,
      upgradeReq.tenant_id
    );

    // 3. Notify agency admin in-app and by email
    let notifyResult = null;
    try {
      notifyResult = await notificationService.notifyAgencyAdminUpgradeDecision({
        request: updated,
        agency: { id: upgradeReq.tenant_id, name: upgradeReq.agency_name },
        user: { id: upgradeReq.user_id, name: upgradeReq.user_name, email: upgradeReq.user_email },
        requestedPlan: { name: upgradeReq.requested_plan_name },
        decision: action,
        adminNotes: admin_notes
      });
    } catch (err) {
      console.error('[UpgradeReview] Failed to dispatch decision notification to agency admin:', err.message);
    }

    res.json({
      ok: true,
      message: `Upgrade request has been ${action}.`,
      request: updated,
      notificationSent: Boolean(notifyResult)
    });
  })
);

// ── 5. SAAS INVOICES MANAGEMENT ───────────────────────────────────────────
// GET /api/platform/invoices
router.get(
  '/invoices',
  asyncHandler(async (req, res) => {
    const rows = await many(`
      SELECT i.*, o.name AS agency_name, o.name AS organization_name, o.slug AS agency_slug, o.slug AS organization_slug, o.billing_model
      FROM invoices i
      JOIN organizations o ON o.id = i.tenant_id
      ORDER BY i.created_at DESC
    `);
    res.json(rows);
  })
);

// POST /api/platform/invoices — create new invoice for an agency
router.post(
  '/invoices',
  asyncHandler(async (req, res) => {
    const { tenant_id, amount, currency = 'USD', period_start, period_end, due_date, line_items, status = 'unpaid', notes } = req.body;
    if (!tenant_id || !amount) {
      return res.status(400).json({ error: 'Tenant ID and amount are required' });
    }

    // Sequential gap-free atomic invoice numbering (LEGAL-04)
    const seqRes = await one("SELECT nextval('invoice_number_seq') AS num");
    const invoiceNumber = `INV-${new Date().getFullYear()}-${String(seqRes.num).padStart(5, '0')}`;

    const invoice = await one(`
      INSERT INTO invoices (
        tenant_id, invoice_number, amount, currency, status,
        period_start, period_end, due_date, line_items, notes
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, CURRENT_DATE + INTERVAL '14 days'), $9, $10)
      RETURNING *
    `, [
      tenant_id, invoiceNumber, amount, currency, status,
      period_start || new Date(), period_end || new Date(), due_date || null,
      JSON.stringify(line_items || [{ description: 'SaaS Platform Service Fee', amount }]),
      notes || null
    ]);

    await logActivity(req.user.id, 'create', 'invoice', invoice.id, `Created invoice ${invoice.invoice_number} for tenant #${tenant_id}`, null, tenant_id);
    res.status(201).json(invoice);
  })
);

// PUT /api/platform/invoices/:id/status
router.put(
  '/invoices/:id/status',
  asyncHandler(async (req, res) => {
    const { status, payment_method, notes } = req.body;
    const paidAt = status === 'paid' ? 'now()' : 'paid_at';

    const invoice = await one(`
      UPDATE invoices
      SET status = $1, payment_method = COALESCE($2, payment_method), notes = COALESCE($3, notes),
          paid_at = ${status === 'paid' ? 'now()' : 'paid_at'}, updated_at = now()
      WHERE id = $4
      RETURNING *
    `, [status, payment_method, notes, req.params.id]);

    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
    await logActivity(req.user.id, 'update', 'invoice', invoice.id, `Invoice ${invoice.invoice_number} marked as ${status}`, null, invoice.tenant_id);
    res.json(invoice);
  })
);

// ── 6. GLOBAL AUDIT LOGS ──────────────────────────────────────────────────
// GET /api/platform/audit-logs
router.get(
  '/audit-logs',
  asyncHandler(async (req, res) => {
    const { tenant_id, action } = req.query;
    const { limit, offset } = parsePagination(req.query, { defaultLimit: 100, maxLimit: 200 });
    const conds = [];
    const vals = [];

    if (tenant_id) {
      vals.push(tenant_id);
      conds.push(`a.tenant_id = $${vals.length}`);
    }
    if (action) {
      vals.push(action);
      conds.push(`a.action = $${vals.length}`);
    }

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const countRow = await one(`SELECT COUNT(*)::int AS count FROM activities a ${where}`, vals);
    const total = countRow ? countRow.count : 0;

    const pageVals = [...vals, limit, offset];
    const logs = await many(`
      SELECT a.*, u.name AS user_name, u.email AS user_email, u.role AS user_role,
             o.name AS tenant_name, o.slug AS tenant_slug
      FROM activities a
      LEFT JOIN users u ON u.id = a.user_id
      LEFT JOIN organizations o ON o.id = a.tenant_id
      ${where}
      ORDER BY a.created_at DESC
      LIMIT $${pageVals.length - 1} OFFSET $${pageVals.length}
    `, pageVals);

    res.set('X-Total-Count', String(total));
    if (req.query.envelope === 'true') {
      res.json({ items: logs, total, limit, offset });
    } else {
      res.json(logs);
    }
  })
);

// ── 7. AGENCY APPLICATION APPROVAL (Phase 3) ───────────────────────────────
// POST /api/platform/organizations/:id/approve
router.post(
  '/organizations/:id/approve',
  asyncHandler(async (req, res) => {
    const updated = await withTransaction(async (client) => {
      // Row lock to prevent concurrent approval calls
      const orgRes = await client.query('SELECT * FROM organizations WHERE id = $1 FOR UPDATE', [req.params.id]);
      const org = orgRes.rows[0];
      if (!org) return null;

      // Update status to active
      const updateRes = await client.query(
        `UPDATE organizations
         SET status = 'active', updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [req.params.id]
      );
      const activeOrg = updateRes.rows[0];

      // Ensure subscription exists
      const subRes = await client.query('SELECT id FROM tenant_subscriptions WHERE tenant_id = $1', [org.id]);
      if (subRes.rows.length === 0) {
        await client.query(
          `INSERT INTO tenant_subscriptions (tenant_id, plan_id, status, billing_cycle, current_period_start, current_period_end)
           VALUES ($1, 2, 'trial', 'monthly', now(), now() + INTERVAL '30 days')`,
          [org.id]
        );
      }

      // Activate admin user if any
      await client.query('UPDATE users SET active = true WHERE tenant_id = $1', [org.id]);

      return activeOrg;
    });

    if (!updated) return res.status(404).json({ error: 'Organization not found' });

    // Send approval email & notification to the agency admin
    const adminUser = await one("SELECT id, name, email FROM users WHERE tenant_id = $1 AND role = 'admin' LIMIT 1", [updated.id]);
    if (adminUser?.email) {
      notificationService.sendAgencyApprovedEmail({
        to: adminUser.email,
        agencyName: updated.name
      }).catch((err) => console.error('Agency approval email failed:', err.message));

      notificationService.dispatchNotification({
        userId: adminUser.id,
        type: 'agency.approved',
        title: '🎉 Workspace Approved & Activated!',
        body: `Your agency workspace "${updated.name}" has been approved! All features are now unlocked.`,
        link: '/dashboard',
        tenantId: updated.id,
        metadata: {
          agency_id: updated.id,
          agency_name: updated.name,
          status: 'active'
        }
      }).catch((err) => console.error('Agency approval in-app dispatch failed:', err.message));
    }

    await logActivity({
      userId: req.user.id,
      action: 'update',
      entityType: 'organization',
      entityId: updated.id,
      description: `Super Admin approved agency application for "${updated.name}"`,
      tenantId: updated.id
    });

    res.json({ ok: true, message: `Agency "${updated.name}" has been approved and activated!`, organization: updated });
  })
);

// ── 8. FEATURED PLACEMENTS & MONETIZATION (Phase 5) ────────────────────────
// GET /api/platform/featured
router.get(
  '/featured',
  asyncHandler(async (req, res) => {
    const placements = await many(`
      SELECT fp.*,
             o.name AS tenant_name, o.slug AS tenant_slug,
             u.name AS created_by_name,
             CASE
               WHEN fp.target_type = 'property' THEN (SELECT title FROM properties WHERE id = fp.target_id)
               WHEN fp.target_type = 'organization' THEN (SELECT name FROM organizations WHERE id = fp.target_id)
               ELSE NULL
             END AS target_title
      FROM featured_placements fp
      LEFT JOIN organizations o ON o.id = fp.tenant_id
      LEFT JOIN users u ON u.id = fp.created_by
      ORDER BY fp.created_at DESC
    `);
    res.json({ items: placements });
  })
);

// POST /api/platform/featured — grant featured placement
router.post(
  '/featured',
  asyncHandler(async (req, res) => {
    const { target_type, target_id, tenant_id, duration_days = 30, amount = 0 } = req.body;
    if (!target_type || !target_id) {
      return res.status(400).json({ error: 'target_type and target_id are required' });
    }

    const days = Math.max(1, parseInt(duration_days, 10) || 30);
    const endsAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

    let resolvedTenantId = tenant_id;

    if (target_type === 'property') {
      const prop = await one('SELECT id, tenant_id, title FROM properties WHERE id = $1', [target_id]);
      if (!prop) return res.status(404).json({ error: 'Property not found' });
      resolvedTenantId = resolvedTenantId || prop.tenant_id;
      await query(
        'UPDATE properties SET featured_until = $1, featured = true WHERE id = $2',
        [endsAt, target_id]
      );
    } else if (target_type === 'organization') {
      const org = await one('SELECT id, name FROM organizations WHERE id = $1', [target_id]);
      if (!org) return res.status(404).json({ error: 'Organization not found' });
      resolvedTenantId = resolvedTenantId || org.id;
      await query(
        'UPDATE organizations SET featured_until = $1 WHERE id = $2',
        [endsAt, target_id]
      );
    } else {
      return res.status(400).json({ error: 'Invalid target_type. Use "property" or "organization".' });
    }

    const placement = await one(
      `INSERT INTO featured_placements (tenant_id, target_type, target_id, ends_at, amount, status, created_by)
       VALUES ($1, $2, $3, $4, $5, 'active', $6)
       RETURNING *`,
      [resolvedTenantId, target_type, target_id, endsAt, amount || 0, req.user.id]
    );

    await logActivity(
      req.user.id,
      'create',
      'featured_placement',
      placement.id,
      `Super Admin granted ${days}-day featured placement for ${target_type} #${target_id}`,
      null,
      resolvedTenantId
    );

    res.status(201).json(placement);
  })
);

// DELETE /api/platform/featured/:id — cancel featured placement
router.delete(
  '/featured/:id',
  asyncHandler(async (req, res) => {
    const placement = await one('SELECT * FROM featured_placements WHERE id = $1', [req.params.id]);
    if (!placement) return res.status(404).json({ error: 'Featured placement not found' });

    if (placement.target_type === 'property') {
      await query('UPDATE properties SET featured_until = NULL WHERE id = $1', [placement.target_id]);
    } else if (placement.target_type === 'organization') {
      await query('UPDATE organizations SET featured_until = NULL WHERE id = $1', [placement.target_id]);
    }

    await query("UPDATE featured_placements SET status = 'cancelled' WHERE id = $1", [placement.id]);

    await logActivity(
      req.user.id,
      'delete',
      'featured_placement',
      placement.id,
      `Super Admin cancelled featured placement #${placement.id}`,
      null,
      placement.tenant_id
    );

    res.json({ ok: true, message: 'Featured placement cancelled' });
  })
);

// ── 9. SUBSCRIPTION LIFECYCLE AUTOMATION & OVERRIDES (Phase 5) ─────────────

// POST /api/platform/subscriptions/run-lifecycle-job — evaluate all subscriptions
router.post(
  '/subscriptions/run-lifecycle-job',
  asyncHandler(async (req, res) => {
    const summary = await runLifecycleJobWithLock('manual_api');
    res.json({ ok: true, summary });
  })
);

// POST /api/platform/subscriptions/run-reminders-job — trigger subscription renewal & due-date reminder checks
router.post(
  '/subscriptions/run-reminders-job',
  asyncHandler(async (req, res) => {
    const { force = false } = req.body || {};
    const summary = await checkAndSendSubscriptionReminders({ force: Boolean(force) });
    res.json({ ok: true, summary });
  })
);

// POST /api/platform/organizations/:id/subscription/override — manual override
router.post(
  '/organizations/:id/subscription/override',
  asyncHandler(async (req, res) => {
    const tenantId = parseInt(req.params.id, 10);
    const { action, amount, months, payment_method, days, reason, notes } = req.body;

    const org = await one('SELECT * FROM organizations WHERE id = $1', [tenantId]);
    if (!org) return res.status(404).json({ error: 'Organization not found' });

    let result;
    if (action === 'record_payment') {
      result = await recordPayment({
        tenantId,
        amount,
        months: parseInt(months || '1', 10),
        paymentMethod: payment_method || 'admin_manual',
        notes
      });
    } else if (action === 'extend_grace') {
      result = await extendGracePeriod({
        tenantId,
        days: parseInt(days || '7', 10),
        reason
      });
    } else if (action === 'suspend') {
      result = await forceSuspend({ tenantId, reason });
    } else if (action === 'reactivate') {
      result = await forceReactivate({ tenantId, reason });
    } else {
      return res.status(400).json({ error: 'Invalid action. Supported: record_payment, extend_grace, suspend, reactivate' });
    }

    res.json({ ok: true, action, result });
  })
);

// GET /api/platform/organizations/:id/subscription/events — audit log
router.get(
  '/organizations/:id/subscription/events',
  asyncHandler(async (req, res) => {
    const tenantId = parseInt(req.params.id, 10);
    const events = await many(
      `SELECT * FROM subscription_events WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [tenantId]
    );
    res.json({ events });
  })
);

// GET /api/platform/marketplace-requests — list cross-agency properties requested for marketplace placement
router.get(
  '/marketplace-requests',
  asyncHandler(async (req, res) => {
    const { status = 'all' } = req.query;
    const conds = [];
    const vals = [];

    if (status !== 'all') {
      vals.push(status);
      conds.push(`p.marketplace_status = $${vals.length}`);
    } else {
      conds.push(`p.marketplace_status IN ('pending', 'approved', 'rejected')`);
    }

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const items = await many(
      `SELECT p.id, p.title, p.price, p.currency, p.location, p.type, p.listing_type, p.status,
              p.marketplace_status, p.marketplace_section, p.marketplace_fee, p.marketplace_fee_type,
              p.marketplace_notes, p.marketplace_requested_at, p.marketplace_reviewed_at,
              p.featured, p.published, p.created_at,
              o.id AS agency_id, o.name AS agency_name, o.slug AS agency_slug, o.logo_url AS agency_logo,
              u.name AS agent_name, u.email AS agent_email
       FROM properties p
       JOIN organizations o ON o.id = p.tenant_id
       LEFT JOIN users u ON u.id = p.agent_id
       ${where}
       ORDER BY (p.marketplace_status = 'pending') DESC, p.marketplace_requested_at DESC NULLS LAST, p.created_at DESC`,
      vals
    );
    res.json({ items });
  })
);

// POST /api/platform/marketplace-requests/:id/review — superadmin approves/rejects/updates placement section & fee
router.post(
  '/marketplace-requests/:id/review',
  asyncHandler(async (req, res) => {
    const { status, section, fee = 0, fee_type = 'fixed', notes = '' } = req.body;
    const propId = Number(req.params.id);

    const validStatuses = ['approved', 'rejected', 'pending'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status. Must be approved, rejected, or pending.' });
    }

    const validSections = ['available', 'featured', 'projects'];
    const safeSection = validSections.includes(section) ? section : 'available';

    const updated = await one(
      `UPDATE properties
       SET marketplace_status = $1,
           marketplace_section = $2,
           marketplace_fee = $3,
           marketplace_fee_type = $4,
           marketplace_reviewed_at = NOW(),
           marketplace_reviewed_by = $5,
           marketplace_notes = COALESCE($6, marketplace_notes),
           featured = CASE WHEN $1 = 'approved' AND $2 = 'featured' THEN true ELSE featured END
       WHERE id = $7
       RETURNING id, title, tenant_id, marketplace_status, marketplace_section, marketplace_fee, marketplace_fee_type, featured`,
      [status, safeSection, Number(fee) || 0, fee_type, req.user.id, notes, propId]
    );

    if (!updated) {
      return res.status(404).json({ error: 'Property not found' });
    }

    await logActivity({
      userId: req.user.id,
      action: 'marketplace.reviewed',
      entityType: 'property',
      entityId: propId,
      description: `Platform owner set marketplace placement to "${status}" (Section: ${safeSection}, Fee: ${fee}) for "${updated.title}"`,
      tenantId: updated.tenant_id,
    });

    res.json({ ok: true, property: updated, message: `Marketplace request ${status} successfully` });
  })
);

export default router;
