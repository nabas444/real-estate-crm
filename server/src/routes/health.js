import { Router } from 'express';
import { pool, one } from '../db.js';
import config from '../config.js';
import { authRequired } from '../middleware/auth.js';
import { asyncHandler } from '../util/helpers.js';
import sseService from '../services/sseService.js';
import { isUsingS3 } from '../services/storageService.js';

const router = Router();

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

function formatUptime(seconds) {
  const d = Math.floor(seconds / (3600 * 24));
  const h = Math.floor((seconds % (3600 * 24)) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const parts = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
}

function assessConfigReadiness() {
  const issues = [];
  const warnings = [];

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    warnings.push('NODE_ENV is not set to "production"');
  }

  const s3Ok = config.storageProvider === 's3';
  if (!s3Ok) {
    if (isProd) issues.push('STORAGE_PROVIDER must be "s3" in production');
    else warnings.push('STORAGE_PROVIDER is local (acceptable for dev/test only)');
  }

  const trustProxyOk = config.trustProxy !== false && config.trustProxy !== 0;
  if (!trustProxyOk && isProd) {
    warnings.push('TRUST_PROXY is disabled: rate limiting and client IP resolution behind reverse proxy may be inaccurate');
  }

  const clientUrlOk = typeof config.clientUrl === 'string' && !config.clientUrl.includes('*');
  if (!clientUrlOk) {
    issues.push('CLIENT_URL contains wildcard "*" or is invalid');
  }

  const dbSslOk = Boolean(config.db?.ssl);
  if (!dbSslOk && isProd) {
    issues.push('DB_SSL is not enabled in production');
  }

  const jwtSecretOk = typeof config.jwtSecret === 'string' && config.jwtSecret.length >= 32;
  if (!jwtSecretOk) {
    issues.push('JWT_SECRET is shorter than 32 characters');
  }

  const turnstileOk = Boolean(process.env.TURNSTILE_SECRET_KEY);
  if (!turnstileOk && isProd) {
    warnings.push('Cloudflare Turnstile secret key is not set; bot protection is in demo/bypass mode');
  }

  const emailOk = Boolean(config.resendApiKey || (config.smtp?.host && config.smtp?.user));
  if (!emailOk) {
    warnings.push('No email provider credentials configured (Resend or SMTP)');
  }

  if (config.emailTestMode) {
    warnings.push('EMAIL_TEST_MODE is enabled (temporary Resend sandbox via onboarding@resend.dev; restricted recipients only)');
  }

  return {
    status: issues.length > 0 ? 'not_ready' : (warnings.length > 0 ? 'ready_with_warnings' : 'production_ready'),
    isProduction: isProd,
    storageProvider: config.storageProvider,
    trustProxy: config.trustProxy,
    clientUrl: config.clientUrl,
    dbSsl: dbSslOk,
    jwtSecretValid: jwtSecretOk,
    turnstileConfigured: turnstileOk,
    emailConfigured: emailOk,
    emailTestMode: Boolean(config.emailTestMode),
    issues,
    warnings
  };
}

/**
 * GET /api/health
 * Public, lightweight probe suitable for uptime monitors (UptimeRobot, Better Stack, Kubernetes).
 * Returns HTTP 200 if database connectivity succeeds, or HTTP 503 if unreachable.
 */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    // If ?detail=true is requested, route to diagnostics check
    if (req.query.detail === 'true') {
      return authRequired(req, res, () => {
        return requireAdmin(req, res, () => {
          return serveDiagnostics(req, res);
        });
      });
    }

    try {
      const start = Date.now();
      await pool.query('SELECT 1');
      const latencyMs = Date.now() - start;

      res.status(200).json({
        ok: true,
        status: 'healthy',
        uptime: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
        database: {
          status: 'connected',
          latencyMs
        }
      });
    } catch (err) {
      res.status(503).json({
        ok: false,
        status: 'unhealthy',
        timestamp: new Date().toISOString(),
        error: 'Database connection failed'
      });
    }
  })
);

async function serveDiagnostics(req, res) {
  const start = Date.now();
  await pool.query('SELECT 1');
  const latencyMs = Date.now() - start;

  const mem = process.memoryUsage();
  const sseMetrics = sseService.getMetrics ? sseService.getMetrics() : { connectedUsers: 0, totalConnections: 0 };

  const counts = await one(`
    SELECT
      (SELECT COUNT(*)::int FROM organizations) AS total_tenants,
      (SELECT COUNT(*)::int FROM users WHERE active = true) AS active_users,
      (SELECT COUNT(*)::int FROM properties) AS total_properties,
      (SELECT COUNT(*)::int FROM leads) AS total_leads
  `);

  res.json({
    ok: true,
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: {
      seconds: Math.floor(process.uptime()),
      formatted: formatUptime(process.uptime())
    },
    database: {
      status: 'connected',
      pingLatencyMs: latencyMs,
      pool: {
        total: pool.totalCount,
        idle: pool.idleCount,
        waiting: pool.waitingCount
      }
    },
    memory: {
      rssMb: Math.round(mem.rss / 1024 / 1024),
      heapTotalMb: Math.round(mem.heapTotal / 1024 / 1024),
      heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
      externalMb: Math.round(mem.external / 1024 / 1024)
    },
    storage: {
      provider: isUsingS3() ? 's3' : 'local',
      bucket: isUsingS3() ? config.s3?.bucket : null,
      maxUploadMb: config.maxUploadMb
    },
    configReadiness: assessConfigReadiness(),
    realtime: {
      sseConnectedClients: sseMetrics.totalConnections,
      sseConnectedUsers: sseMetrics.connectedUsers
    },
    platformCounts: counts,
    system: {
      nodeVersion: process.version,
      platform: process.platform,
      env: process.env.NODE_ENV || 'development'
    }
  });
}

/**
 * GET /api/health/diagnostics
 * Super Admin diagnostic probe providing deep operational telemetry.
 */
router.get(
  '/diagnostics',
  authRequired,
  requireAdmin,
  asyncHandler(serveDiagnostics)
);

export default router;
