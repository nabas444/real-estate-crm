import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import multer from 'multer';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import config from './config.js';
import { pool, withAdvisoryLock } from './db.js';
import { UPLOAD_DIR } from './middleware/upload.js';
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
import { requestIdMiddleware, httpLoggerMiddleware, logger } from './util/logger.js';
import { runDataIntegrityMigration } from './scripts/migrate-data-integrity.js';
import { runNotificationPreferencesMigration } from './scripts/migrate-notification-preferences.js';
import { runStorageMigration } from './scripts/migrate-storage-provider.js';
import { runAuthAndLifecycleMigration } from './scripts/migrate-auth-and-lifecycle.js';
import { runObservabilityAndActorsMigration } from './scripts/migrate-observability-and-actors.js';
import { runClientEngagementMigration } from './scripts/migrate-client-engagement.js';
import { migrateTenantBranding } from './scripts/migrate-tenant-branding.js';


import { runAccountTypesMigration } from './scripts/migrate-account-types.js';
import { runI18nCurrencyMigration } from './scripts/migrate-i18n-currency.js';
import { runIsolationTests } from './scripts/test-multi-tenant-isolation.js';
import { exchangeRateService } from './services/exchangeRateService.js';
import { initSubscriptionLifecycleCron } from './services/lifecycleCron.js';

const app = express();

// Request ID tracking for end-to-end observability
app.use(requestIdMiddleware);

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

// Auth login brute-force protection: 15 attempts per 15 minutes per IP
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts from this IP, please try again after 15 minutes.' },
});
app.use('/api/auth/login', loginLimiter);

// Public form abuse protection (inquiries, reviews, agency applications): 30 submissions per 15 min per IP
const publicPostLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many submissions from this IP, please try again after 15 minutes.' },
});

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || /^http:\/\/localhost(:\d+)?$/.test(origin) || config.clientUrl === '*' || config.clientUrl.split(',').includes(origin)) {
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

// Serve uploaded files
app.use('/uploads', express.static(UPLOAD_DIR));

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

// Automated Multi-Tenant SaaS Test Suite Endpoint (Super Admin only)
app.get('/api/test-saas', authRequired, requireSuperAdmin, async (req, res) => {
  try {
    const result = await runIsolationTests();
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Enforce subscription lifecycle access controls (read-only during grace period, block on suspension)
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
  '/api/owners'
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

// 404 for unknown API routes
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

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

  res.status(err.status || 500).json({
    error: err.message || 'Server error',
    requestId: reqId
  });
});

app.listen(config.port, async () => {
  console.log(`\n🏠 Real Estate CRM API running on http://localhost:${config.port}`);
  console.log(`   CORS origin: ${config.clientUrl}`);
  try {
    // 849201948 is a fixed 64-bit advisory lock key for startup schema migrations
    await withAdvisoryLock(849201948, async () => {
      await runDataIntegrityMigration();
      await runNotificationPreferencesMigration();
      await runStorageMigration();
      await runAuthAndLifecycleMigration();
      await runObservabilityAndActorsMigration();
      await runClientEngagementMigration();
      await migrateTenantBranding();
      await runAccountTypesMigration();
      await runI18nCurrencyMigration();
      await exchangeRateService.getRates();
    });

    // Automated daily subscription lifecycle cron (runs at 02:00 AM off-peak)
    initSubscriptionLifecycleCron();
  } catch (err) {
    console.error('Migration execution error on startup:', err);
  }
});

