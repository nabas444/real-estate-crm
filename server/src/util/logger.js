import crypto from 'crypto';

const isProduction = process.env.NODE_ENV === 'production';

/**
 * Format a log entry as JSON or readable string depending on environment.
 */
function writeLog(level, message, meta = {}) {
  const timestamp = new Date().toISOString();
  const entry = {
    timestamp,
    level,
    message,
    ...meta
  };

  if (isProduction) {
    // Structured JSON output for centralized log collectors (CloudWatch, Datadog, ELK, Better Stack)
    const json = JSON.stringify(entry);
    if (level === 'error') {
      process.stderr.write(json + '\n');
    } else {
      process.stdout.write(json + '\n');
    }
  } else {
    // Readable output for local development
    const color = level === 'error' ? '\x1b[31m' : level === 'warn' ? '\x1b[33m' : '\x1b[36m';
    const reset = '\x1b[0m';
    const prefix = `${color}[${level.toUpperCase()}]${reset} ${timestamp}`;
    const metaStr = Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : '';
    if (level === 'error') {
      console.error(`${prefix} ${message}${metaStr}`);
    } else if (level === 'warn') {
      console.warn(`${prefix} ${message}${metaStr}`);
    } else {
      console.log(`${prefix} ${message}${metaStr}`);
    }
  }
}

export const logger = {
  info: (msg, meta) => writeLog('info', msg, meta),
  warn: (msg, meta) => writeLog('warn', msg, meta),
  error: (msg, meta) => writeLog('error', msg, meta),
  debug: (msg, meta) => {
    if (process.env.DEBUG || !isProduction) {
      writeLog('debug', msg, meta);
    }
  },
  child: (defaultMeta) => ({
    info: (msg, meta) => writeLog('info', msg, { ...defaultMeta, ...meta }),
    warn: (msg, meta) => writeLog('warn', msg, { ...defaultMeta, ...meta }),
    error: (msg, meta) => writeLog('error', msg, { ...defaultMeta, ...meta }),
    debug: (msg, meta) => writeLog('debug', msg, { ...defaultMeta, ...meta })
  })
};

/**
 * Middleware: Attach a unique Request ID to every incoming request
 * and echo it back in the X-Request-Id header.
 */
export function requestIdMiddleware(req, res, next) {
  const rawId = req.headers['x-request-id'] || req.headers['x-correlation-id'];
  const reqId = (typeof rawId === 'string' && rawId.trim().length > 0)
    ? rawId.trim().substring(0, 64).replace(/[^a-zA-Z0-9_-]/g, '')
    : crypto.randomUUID();

  req.id = reqId;
  res.setHeader('X-Request-Id', reqId);
  req.log = logger.child({ reqId });
  next();
}

/**
 * Middleware: HTTP Request & Response Structured Logger
 */
export function httpLoggerMiddleware(req, res, next) {
  const start = process.hrtime.bigint();

  res.on('finish', () => {
    const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
    const statusCode = res.statusCode;
    const level = statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'info';

    // Do not flood dev logs with repetitive SSE keepalive pings
    if (req.originalUrl?.includes('/notifications/stream') && statusCode === 200) {
      return;
    }

    writeLog(level, `${req.method} ${req.originalUrl || req.url} ${statusCode} - ${elapsedMs.toFixed(2)}ms`, {
      reqId: req.id,
      method: req.method,
      url: req.originalUrl || req.url,
      status: statusCode,
      durationMs: Number(elapsedMs.toFixed(2)),
      tenantId: req.tenantId || req.user?.tenant_id || null,
      userId: req.user?.id || null,
      ip: req.ip || req.connection?.remoteAddress
    });
  });

  next();
}

export default logger;
