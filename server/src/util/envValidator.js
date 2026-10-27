/**
 * Startup Environment Configuration Schema & Validation (ARCH-09)
 * Validates all required environment variables at boot and prints actionable diagnostics.
 */

export function validateEnvironmentConfig(env = process.env) {
  const isProduction = env.NODE_ENV === 'production';
  const errors = [];
  const warnings = [];

  // 1. Core Runtime
  const validEnvs = ['development', 'test', 'production', 'staging'];
  if (!env.NODE_ENV) {
    warnings.push('NODE_ENV is not set. Defaulting to "development".');
  } else if (!validEnvs.includes(env.NODE_ENV)) {
    errors.push(`NODE_ENV "${env.NODE_ENV}" is invalid. Must be one of: ${validEnvs.join(', ')}`);
  }

  const port = parseInt(env.PORT || '4001', 10);
  if (isNaN(port) || port < 1 || port > 65535) {
    errors.push(`PORT "${env.PORT}" must be a valid integer between 1 and 65535.`);
  }

  // 2. JWT Security
  if (!env.JWT_SECRET) {
    errors.push('JWT_SECRET is required and cannot be empty.');
  } else if (isProduction && env.JWT_SECRET.length < 32) {
    errors.push(`JWT_SECRET is too short (${env.JWT_SECRET.length} chars). Production requires >= 32 characters.`);
  }

  // 3. Database Connection
  const hasDbUrl = Boolean(env.DATABASE_URL);
  const hasPgHost = Boolean(env.PGHOST);
  if (!hasDbUrl && !hasPgHost) {
    errors.push('Database configuration missing. Provide DATABASE_URL or PGHOST/PGUSER/PGDATABASE.');
  }

  // 4. Production Hardening Requirements
  if (isProduction) {
    // S3 Storage provider
    if (env.STORAGE_PROVIDER !== 's3') {
      errors.push('In production, STORAGE_PROVIDER must be set to "s3" for persistent file isolation.');
    } else {
      if (!env.S3_BUCKET) errors.push('S3_BUCKET is required when STORAGE_PROVIDER=s3.');
      if (!env.S3_ACCESS_KEY_ID) errors.push('S3_ACCESS_KEY_ID is required for S3 storage.');
      if (!env.S3_SECRET_ACCESS_KEY) errors.push('S3_SECRET_ACCESS_KEY is required for S3 storage.');
    }

    // Client Origin
    if (!env.CLIENT_URL || env.CLIENT_URL === '*') {
      errors.push('CLIENT_URL cannot be empty or wildcard "*" in production (must be exact client origin(s)).');
    }

    // Email configuration
    if (!env.EMAIL_FROM_ADDRESS || env.EMAIL_FROM_ADDRESS.includes('resend.dev')) {
      errors.push('EMAIL_FROM_ADDRESS must be configured with a production verified sender domain.');
    }

    // Telebirr Payment Gateway
    if (!env.TELEBIRR_APP_ID || env.TELEBIRR_APP_ID.includes('DEMO')) {
      errors.push('TELEBIRR_APP_ID must be a production live gateway identifier.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
}

/**
 * Boot hook called during server startup
 */
export function enforceEnvironmentValidation() {
  const result = validateEnvironmentConfig(process.env);

  for (const warn of result.warnings) {
    console.warn(`[CONFIG WARNING] ⚠️  ${warn}`);
  }

  if (!result.valid) {
    console.error('\n========================================================');
    console.error('🚨 FATAL CONFIGURATION ERROR: Startup checks failed');
    console.error('========================================================');
    for (const err of result.errors) {
      console.error(` ✖ ${err}`);
    }
    console.error('========================================================\n');

    if (process.env.NODE_ENV === 'production') {
      process.exit(1);
    }
  }

  return result;
}
