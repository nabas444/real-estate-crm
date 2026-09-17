import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import multer from 'multer';
import config from './config.js';
import { pool } from './db.js';
import { UPLOAD_DIR } from './middleware/upload.js';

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
import { migrateTenantBranding } from './scripts/migrate-tenant-branding.js';
import { runAccountTypesMigration } from './scripts/migrate-account-types.js';
import { runI18nCurrencyMigration } from './scripts/migrate-i18n-currency.js';
import { runIsolationTests } from './scripts/test-multi-tenant-isolation.js';
import { exchangeRateService } from './services/exchangeRateService.js';

const app = express();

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
app.use(morgan('dev'));

// Serve uploaded files
app.use('/uploads', express.static(UPLOAD_DIR));

// Public unauthenticated routes for marketing portal
app.use('/api/public', publicRoutes);

// Health check & DB diagnostics
app.get('/api/health', async (req, res) => {
  try {
    // Terminate any idle in transaction sessions older than 5 seconds
    await pool.query(`
      SELECT pg_terminate_backend(pid)
      FROM pg_stat_activity
      WHERE state LIKE 'idle in transaction%'
        AND state_change < now() - INTERVAL '5 seconds'
        AND pid <> pg_backend_pid();
    `).catch(() => {});

    const act = await pool.query(`
      SELECT pid, state, query, wait_event_type, wait_event
      FROM pg_stat_activity
      WHERE datname = current_database() AND pid <> pg_backend_pid()
    `);
    res.json({ ok: true, db: 'connected', activities: act.rows });
  } catch (err) {
    res.status(500).json({ ok: false, db: 'disconnected', error: err.message });
  }
});

// Automated Multi-Tenant SaaS Test Suite Endpoint
app.get('/api/test-saas', async (req, res) => {
  try {
    const result = await runIsolationTests();
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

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

// 404 for unknown API routes
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Central error handler
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE'
      ? `File too large (max ${config.maxUploadMb} MB)`
      : err.message;
    return res.status(400).json({ error: msg });
  }
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Server error' });
});

app.listen(config.port, async () => {
  console.log(`\n🏠 Real Estate CRM API running on http://localhost:${config.port}`);
  console.log(`   CORS origin: ${config.clientUrl}`);
  try {
    await migrateTenantBranding();
    await runAccountTypesMigration();
    await runI18nCurrencyMigration();
    await exchangeRateService.getRates();
  } catch (err) {
    console.error('Migration execution error on startup:', err);
  }
});
