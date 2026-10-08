import * as Sentry from '@sentry/node';

if (process.env.SENTRY_DSN_SERVER) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN_SERVER,
    environment: process.env.NODE_ENV,
  });
}

import express from 'express';
import fs from 'fs';
import path from 'path';
import cors from 'cors';
import morgan from 'morgan';
import multer from 'multer';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import config from './config.js';
import { pool, one, many, withAdvisoryLock } from './db.js';
import { UPLOAD_DIR, PRIVATE_UPLOAD_DIR } from './middleware/upload.js';
import { requireActiveSubscription } from './middleware/subscription.js';
import { authRequired, requireSuperAdmin } from './middleware/auth.js';

import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import propertyRoutes from './routes/properties.js';
import leadRoutes from './routes/leads.js';
import clientRoutes from './routes/clients.js';
import dealRoutes from './routes/deals.js';
import taskRoutes from './routes/tasks.js';
import appointmentRoutes from './routes/appointments.js';
import financeRoutes from './routes/finance.js';
import fileRoutes from './routes/files.js';
import dashboardRoutes from './routes/dashboard.js';
import reportRoutes from './routes/reports.js';
import activityRoutes from './routes/activities.js';
import notificationRoutes from './routes/notifications.js';
import settingsRoutes from './routes/settings.js';
import maintenanceRoutes from './routes/maintenance.js';
import ownerRoutes from './routes/owners.js';
import publicRoutes from './routes/public.js';
import reviewRoutes from './routes/reviews.js';
import partnerRoutes from './routes/partners.js';
import platformRoutes from './routes/platform.js';
import tenantRoutes from './routes/tenants.js';
import projectRoutes from './routes/projects.js';
import currencyRoutes from './routes/currency.js';
import translationRoutes from './routes/translations.js';
import healthRoutes from './routes/health.js';
import portalRoutes from './routes/portal.js';
import paymentRoutes from './routes/payments.js';
import { requestIdMiddleware, httpLoggerMiddleware, logger } from './util/logger.js';
import { runDataIntegrityMigration } from './scripts/migrate-data-integrity.js';
import { runNotificationPreferencesMigration } from './scripts/migrate-notification-preferences.js';
import { runStorageMigration } from './scripts/migrate-storage-provider.js';
import { runAuthAndLifecycleMigration } from './scripts/migrate-auth-and-lifecycle.js';
import { runObservabilityAndActorsMigration } from './scripts/migrate-observability-and-actors.js';
import { runClientEngagementMigration } from './scripts/migrate-client-engagement.js';
import { migrateTenantBranding } from './scripts/migrate-tenant-branding.js';
import { runFileVariantsMigration } from './scripts/migrate-file-variants.js';
import { runSubscriptionRemindersMigration } from './scripts/migrate-subscription-reminders.js';
import { runRefCodeMigration } from './scripts/migrate-ref-code.js';
import { runAppointmentRemindersMigration } from './scripts/migrate-appointment-reminders.js';
import { runInvoicesSchemaMigration } from './scripts/migrate-invoices-schema.js';


import { runAccountTypesMigration } from './scripts/migrate-account-types.js';
import { runI18nCurrencyMigration } from './scripts/migrate-i18n-currency.js';
import { runReviewsPartnersMigration } from './scripts/migrate-reviews-partners.js';
import { runIsolationTests } from './scripts/test-multi-tenant-isolation.js';
import { exchangeRateService } from './services/exchangeRateService.js';
import { initSubscriptionLifecycleCron } from './services/lifecycleCron.js';
import { initSubscriptionRemindersCron } from './jobs/subscriptionReminders.js';
import { initAppointmentRemindersCron } from './jobs/appointmentReminders.js';
import { migrateTelebirrAndLifecycle } from './scripts/migrate-telebirr-and-lifecycle.js';
import { runPlanUpgradeRequestsMigration } from './scripts/migrate-plan-upgrade-requests.js';
import { initTelebirrReconciliationCron } from './jobs/telebirrReconciliation.js';
import { initSubscriptionRenewalRemindersCron } from './jobs/subscriptionRenewalReminders.js';

const app = express();

// Trust proxy configuration for accurate client IP resolution behind load balancers/reverse proxies (H6, SEC-15)
if (config.trustProxy !== false) {
  app.set('trust proxy', config.trustProxy);
}

// Request ID tracking for end-to-end observability
app.use(requestIdMiddleware);

// Tag Sentry with requestId if Sentry is configured
app.use((req, res, next) => {
  if (process.env.SENTRY_DSN_SERVER && req.id) {
    Sentry.setTag('requestId', req.id);
  }
  next();
});

// Security headers
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

// Global Rate Limiting: 1000 requests per 15 minutes per IP
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests from this IP, please try again after 15 minutes.' },
});
app.use(globalLimiter);

// Auth login brute-force protection: 15 attempts per 15 minutes per IP (1000 in dev)
const isProd = process.env.NODE_ENV === 'production';
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 15 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts from this IP, please try again after 15 minutes.' },
});
app.use('/api/auth/login', loginLimiter);

// Password recovery abuse limiter: 5 attempts per 15 minutes per IP (100 in dev)
const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 5 : 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many password reset requests from this IP, please try again after 15 minutes.' },
});
app.use('/api/auth/forgot-password', passwordResetLimiter);
app.use('/api/auth/reset-password', passwordResetLimiter);

// Public form abuse protection (inquiries, reviews, agency applications): 30 submissions per 15 min per IP (1000 in dev)
const publicPostLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 30 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many submissions from this IP, please try again after 15 minutes.' },
});

// Client portal magic-link request limiters: per IP and per email
const magicLinkIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAGIC_LINK_IP || process.env.RATE_LIMIT_MAGIC_LINK || '15', 10),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests from this IP, please try again after 15 minutes.' },
});

const magicLinkEmailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAGIC_LINK_EMAIL || '10', 10),
  keyGenerator: (req) => {
    const email = req.body?.email?.toLowerCase()?.trim() || '';
    return `magic_email_${email || req.ip}`;
  },
  validate: { keyGeneratorIpFallback: false },
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many magic link requests for this email address. Please try again after 15 minutes.' }
});

app.use('/api/portal/auth/magic-link', (req, res, next) => {
  if (req.method === 'POST') {
    return magicLinkIpLimiter(req, res, (err) => {
      if (err) return next(err);
      return magicLinkEmailLimiter(req, res, next);
    });
  }
  next();
});

// HTTP response compression (gzip / deflate / brotli) for all API and static responses
app.use(
  compression({
    threshold: 1024,
    level: 6,
    filter: (req, res) => {
      if (req.headers['x-no-compression']) return false;
      return compression.filter(req, res);
    },
  })
);

app.use(
  cors({
    origin: (origin, callback) => {
      const allowedOrigins = (config.clientUrl || '').split(',').map((u) => u.trim());
      const isAllowedByConfig = config.clientUrl === '*' || allowedOrigins.includes(origin);
      const isLocalhostDev = process.env.NODE_ENV !== 'production' && /^http:\/\/localhost(:\d+)?$/.test(origin);

      if (!origin || isAllowedByConfig || isLocalhostDev) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(httpLoggerMiddleware);

// Defense-in-depth: Deny direct unauthenticated access to private documents via /uploads
app.use('/uploads', async (req, res, next) => {
  const filename = path.basename(req.path);
  if (filename) {
    try {
      const fileRecord = await one('SELECT id, is_private FROM files WHERE stored_name = $1 LIMIT 1', [filename]);
      if (fileRecord && fileRecord.is_private) {
        return res.status(403).json({ error: 'Direct access to private files is forbidden. Please access via authenticated routes.' });
      }
    } catch (_) {}
  }
  next();
});

// Serve uploaded public files with optimal caching and immutable headers for hashed/versioned files
app.use(
  '/uploads',
  express.static(UPLOAD_DIR, {
    maxAge: '7d',
    etag: true,
    lastModified: true,
    setHeaders: (res, filePath) => {
      const filename = path.basename(filePath);
      // Hashed/timestamped filenames are immutable
      if (/-\d{10,}/.test(filename)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
      }
    },
  })
);

// Public unauthenticated routes for marketing portal (with rate limiting on POST submissions)
app.use('/api/public', (req, res, next) => {
  if (req.method === 'POST') {
    return publicPostLimiter(req, res, next);
  }
  next();
});
app.use('/api/public', publicRoutes);

// Health check: public uptime probe & Super Admin diagnostics
app.use('/api/health', healthRoutes);

// Automated Multi-Tenant SaaS Test Suite Endpoint (Super Admin only, dev/test only - M7)
app.get('/api/test-saas', authRequired, requireSuperAdmin, async (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(404).json({ error: 'Endpoint disabled in production' });
  }
  try {
    const result = await runIsolationTests();
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Enforce subscription lifecycle access controls (active & past_due allow access, expired/suspended block)
app.use([
  '/api/properties',
  '/api/projects',
  '/api/leads',
  '/api/clients',
  '/api/deals',
  '/api/tasks',
  '/api/appointments',
  '/api/finance',
  '/api/files',
  '/api/maintenance',
  '/api/owners',
  '/api/users',
  '/api/tenant',
  '/api/settings',
  '/api/reports',
  '/api/reviews',
  '/api/partners',
  '/api/dashboard',
  '/api/activities',
  '/api/notifications'
], authRequired, requireActiveSubscription);

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/properties', propertyRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/leads', leadRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/deals', dealRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/files', fileRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/activities', activityRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/maintenance', maintenanceRoutes);
app.use('/api/owners', ownerRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/partners', partnerRoutes);
app.use('/api/platform', platformRoutes);
app.use('/api/tenant', tenantRoutes);
app.use('/api/currency', currencyRoutes);
app.use('/api/translations', translationRoutes);
app.use('/api/portal', portalRoutes);
app.use('/api/payments', paymentRoutes);

// 404 for unknown API routes
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Sentry error handler captures unhandled errors and passes them down
if (process.env.SENTRY_DSN_SERVER) {
  Sentry.setupExpressErrorHandler(app);
}

// Central error handler with structured trace logging
app.use((err, req, res, next) => {
  const reqId = req.id || 'unknown';
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE'
      ? `File too large (max ${config.maxUploadMb} MB)`
      : err.message;
    return res.status(400).json({ error: msg, requestId: reqId });
  }

  logger.error(err.message || 'Server error', {
    reqId,
    method: req.method,
    url: req.originalUrl || req.url,
    tenantId: req.tenantId || req.user?.tenant_id || null,
    userId: req.user?.id || null,
    stack: err.stack
  });

  const status = err.status || err.statusCode || (err.message && (err.message.includes('Security validation failed') || err.message.includes('SVG')) ? 400 : 500);

  res.status(status).json({
    error: err.message || 'Server error',
    requestId: reqId
  });
});

async function runPrivateFilesSegregation() {
  try {
    const rows = await many('SELECT stored_name FROM files WHERE is_private = true');
    for (const r of rows) {
      if (!r.stored_name) continue;
      const oldPath = path.join(UPLOAD_DIR, r.stored_name);
      const newPath = path.join(PRIVATE_UPLOAD_DIR, r.stored_name);
      if (fs.existsSync(oldPath) && !fs.existsSync(newPath)) {
        await fs.promises.rename(oldPath, newPath).catch(() => {});
      }
    }
  } catch (_) {}
}

app.listen(config.port, async () => {
  console.log(`\n🏠 Real Estate CRM API running on http://localhost:${config.port}`);
  console.log(`   CORS origin: ${config.clientUrl}`);
  try {
    // 849201948 is a fixed 64-bit advisory lock key for startup schema migrations
    await withAdvisoryLock(849201948, async () => {
      await runDataIntegrityMigration();
      await runNotificationPreferencesMigration();
      await runStorageMigration();
      await runPrivateFilesSegregation();
      await runAuthAndLifecycleMigration();
      await runObservabilityAndActorsMigration();
      await runClientEngagementMigration();
      await migrateTenantBranding();
      await runAccountTypesMigration();
      await runI18nCurrencyMigration();
      await runReviewsPartnersMigration();
      await runFileVariantsMigration();
      await runSubscriptionRemindersMigration();
      await runAppointmentRemindersMigration();
      await migrateTelebirrAndLifecycle();
      await runPlanUpgradeRequestsMigration();
      await runRefCodeMigration();
      await runInvoicesSchemaMigration();
      await exchangeRateService.getRates();
    });

    // Automated daily subscription lifecycle cron (runs at 02:00 AM off-peak)
    initSubscriptionLifecycleCron();

    // Automated daily subscription renewal & due-date reminders cron (runs at 06:00 AM)
    initSubscriptionRemindersCron();

    // Automated appointment reminders cron (runs every 15 min - NTF-07 / M6)
    initAppointmentRemindersCron();

    // Automated Telebirr payment reconciliation cron (runs every 10 min)
    initTelebirrReconciliationCron();

    // Automated daily renewal notifications with idempotency log (runs at 07:00 AM)
    initSubscriptionRenewalRemindersCron();
  } catch (err) {
    console.error('Migration execution error on startup:', err);
  }
});

