import { Router } from 'express';
import { pool, one } from '../db.js';
import config from '../config.js';
import { authRequired, requireSuperAdmin } from '../middleware/auth.js';
import { asyncHandler } from '../util/helpers.js';
import sseService from '../services/sseService.js';
import { isUsingS3 } from '../services/storageService.js';

const router = Router();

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
        return requireSuperAdmin(req, res, () => {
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
  requireSuperAdmin,
  asyncHandler(serveDiagnostics)
);

export default router;
