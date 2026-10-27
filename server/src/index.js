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
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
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
import { runAllMigrations } from './scripts/migrate.js';
import { runIsolationTests } from './scripts/test-multi-tenant-isolation.js';
import { exchangeRateService } from './services/exchangeRateService.js';
import { initSubscriptionLifecycleCron } from './services/lifecycleCron.js';
import { initSubscriptionRemindersCron } from './jobs/subscriptionReminders.js';
import { initAppointmentRemindersCron } from './jobs/appointmentReminders.js';
import { initTelebirrReconciliationCron } from './jobs/telebirrReconciliation.js';
import { initSubscriptionRenewalRemindersCron } from './jobs/subscriptionRenewalReminders.js';
import { initDataRetentionCron } from './jobs/dataRetentionJob.js';
import { verifyProductionCredentials } from './util/credentialGuard.js';
import { verifyTelebirrProductionConfig } from './services/telebirrService.js';
import { migratePaymentsHardening } from './scripts/migrate-payments-hardening.js';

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

// Global Rate Limiting: 1000 requests per 15 minutes. Keyed by authenticated user ID (or IP for guests) to avoid NAT IP collisions (P1-01)
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const authHeader = req.headers?.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded = jwt.decode(authHeader.slice(7));
        if (decoded?.sub) {
          return `user_${decoded.sub}`;
        }
      } catch (_) {}
    }
    return req.ip;
  },
  validate: { keyGeneratorIpFallback: false },
  message: { error: 'Too many requests, please try again after 15 minutes.' },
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
        const corsErr = new Error('Not allowed by CORS');
        corsErr.status = 403;
        callback(corsErr);
      }
    },
    credentials: true,
  })
);
app.use(cookieParser());
app.use(express.json({ limit: '5mb' }));
app.use(httpLoggerMiddleware);

// Fast in-memory cache for private file lookup avoiding DB hit on every static asset request (P1-11)
const filePrivacyCache = new Map();
const FILE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes TTL
const FILE_CACHE_MAX_SIZE = 5000;

// Defense-in-depth: Deny direct unauthenticated access to private documents via /uploads
app.use('/uploads', async (req, res, next) => {
  const filename = path.basename(req.path);
  if (filename) {
    const cached = filePrivacyCache.get(filename);
    const now = Date.now();
    if (cached && now - cached.timestamp < FILE_CACHE_TTL_MS) {
      if (cached.isPrivate) {
        return res.status(403).json({ error: 'Direct access to private files is forbidden. Please access via authenticated routes.' });
      }
      return next();
    }

    try {
      const fileRecord = await one('SELECT id, is_private FROM files WHERE stored_name = $1 LIMIT 1', [filename]);
      const isPrivate = Boolean(fileRecord && fileRecord.is_private);
      if (filePrivacyCache.size >= FILE_CACHE_MAX_SIZE) {
        const keysToDelete = Array.from(filePrivacyCache.keys()).slice(0, 1000);
        for (const k of keysToDelete) filePrivacyCache.delete(k);
      }
      filePrivacyCache.set(filename, { isPrivate, timestamp: now });

      if (isPrivate) {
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
  '/api/activities'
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

  if (err.message === 'Not allowed by CORS' || (err.status === 403 && String(err.message).includes('CORS'))) {
    logger.warn('Blocked by CORS policy', {
      reqId,
      method: req.method,
      url: req.originalUrl || req.url,
      origin: req.headers.origin || null,
      ip: req.ip || null
    });
    return res.status(403).json({ error: 'Not allowed by CORS', requestId: reqId });
  }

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

  const status = err.status || err.statusCode || (err.message && (err.message.includes('Security validation failed') || err.message.includes('SVG') || err.message.includes('unpermitted')) ? 400 : 500);

  const errorResponse = {
    error: err.message || 'Server error',
    code: err.code || (status === 400 ? 'BAD_REQUEST' : (status === 401 ? 'UNAUTHORIZED' : (status === 403 ? 'FORBIDDEN' : (status === 404 ? 'NOT_FOUND' : 'INTERNAL_ERROR')))),
    requestId: reqId
  };

  if (err.details) {
    errorResponse.details = err.details;
  }

  res.status(status).json(errorResponse);
});

app.listen(config.port, async () => {
  console.log(`\n🏠 Real Estate CRM API running on http://localhost:${config.port}`);
  console.log(`   CORS origin: ${config.clientUrl}`);
  try {
    await verifyProductionCredentials();
    verifyTelebirrProductionConfig();

    if (process.env.RUN_MIGRATIONS_ON_BOOT !== 'false') {
      await runAllMigrations();
      await exchangeRateService.getRates();
    } else {
      logger.info('[Startup] Skipping boot migrations (RUN_MIGRATIONS_ON_BOOT=false)');
    }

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

    // Automated daily data lifecycle retention cleanup (runs at 03:00 AM off-peak - OPS-08)
    initDataRetentionCron();
  } catch (err) {
    logger.error('Startup initialization / migration error on startup:', { error: err.message, stack: err.stack });
    if (process.env.NODE_ENV === 'production') {
      logger.error('Fatal: Server stopping due to startup failure in production');
      process.exit(1);
    }
  }
});

