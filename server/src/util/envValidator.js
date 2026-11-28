/**
 * Startup Environment Configuration Schema & Validation (ARCH-09)
 * Validates all required environment variables at boot and prints actionable diagnostics.
 */

function extractEmailAddress(value) {
  if (!value) return '';
  const str = String(value).trim();
  const match = str.match(/<([^>]+)>/);
  return (match ? match[1] : str).trim().toLowerCase();
}

function isResendTestDomain(value) {
  const email = extractEmailAddress(value);
  return email.endsWith('@resend.dev') || email.includes('resend.dev');
}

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

  // 4. Email Test Mode Flag Validation (safe explicit temporary override)
  if (
    env.EMAIL_TEST_MODE !== undefined &&
    env.EMAIL_TEST_MODE !== '' &&
    !['true', 'false'].includes(env.EMAIL_TEST_MODE)
  ) {
    errors.push('EMAIL_TEST_MODE must be "true" or "false" when set.');
  }
  const isEmailTestMode = env.EMAIL_TEST_MODE === 'true';

  if (env.EMAIL_TEST_RECIPIENT && !String(env.EMAIL_TEST_RECIPIENT).includes('@')) {
    errors.push('EMAIL_TEST_RECIPIENT must be a valid email address when set.');
  }

  if (isEmailTestMode) {
    warnings.push(
      'TEMPORARY EMAIL_TEST_MODE=true IS ACTIVE: Resend testing sender (onboarding@resend.dev) can only deliver to your Resend account owner email or *@resend.dev test addresses (unless EMAIL_TEST_RECIPIENT is set). Disable EMAIL_TEST_MODE and configure a verified domain EMAIL_FROM_ADDRESS before full production launch.'
    );
  } else if (env.EMAIL_TEST_RECIPIENT) {
    warnings.push('EMAIL_TEST_RECIPIENT is set but EMAIL_TEST_MODE is not "true"; EMAIL_TEST_RECIPIENT will be ignored.');
  }

  // 5. Production Hardening Requirements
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
    if (isEmailTestMode) {
      if (!env.RESEND_API_KEY) {
        errors.push('EMAIL_TEST_MODE=true in production requires RESEND_API_KEY to be configured.');
      }
      if (!env.EMAIL_FROM_ADDRESS) {
        errors.push('EMAIL_FROM_ADDRESS is required even when EMAIL_TEST_MODE=true (set to "onboarding@resend.dev").');
      } else {
        const senderEmail = extractEmailAddress(env.EMAIL_FROM_ADDRESS);
        if (isResendTestDomain(senderEmail) && senderEmail !== 'onboarding@resend.dev') {
          errors.push(
            'When using resend.dev with EMAIL_TEST_MODE=true, EMAIL_FROM_ADDRESS must use "onboarding@resend.dev".'
          );
        } else if (!isResendTestDomain(senderEmail)) {
          warnings.push(
            'EMAIL_TEST_MODE=true is enabled while EMAIL_FROM_ADDRESS uses a custom domain. Set EMAIL_TEST_MODE=false (or remove it) to exit test mode.'
          );
        }
      }
    } else if (!env.EMAIL_FROM_ADDRESS || isResendTestDomain(env.EMAIL_FROM_ADDRESS)) {
      errors.push(
        'EMAIL_FROM_ADDRESS must be configured with a production verified sender domain (or set EMAIL_TEST_MODE=true temporarily to test with onboarding@resend.dev).'
      );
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

  if (process.env.EMAIL_TEST_MODE === 'true') {
    console.warn('\n========================================================');
    console.warn('⚠️  TEMPORARY EMAIL TEST MODE ACTIVE (EMAIL_TEST_MODE=true)');
    console.warn('   Sender: onboarding@resend.dev (unverified sandbox mode)');
    console.warn('   Resend restricts delivery to your Resend account email');
    console.warn('   (or EMAIL_TEST_RECIPIENT if configured).');
    console.warn('   Switch EMAIL_TEST_MODE=false once your domain is verified.');
    console.warn('========================================================\n');
  }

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
