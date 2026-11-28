import dotenv from 'dotenv';
import { enforceEnvironmentValidation } from './util/envValidator.js';
dotenv.config();

enforceEnvironmentValidation();

const useDatabaseUrl = Boolean(
  process.env.DATABASE_URL &&
    (process.env.NODE_ENV === 'production' ||
      process.env.DB_SSL === 'true' ||
      process.env.USE_SUPABASE === 'true' ||
      !process.env.PGHOST)
);

const VALID_ENVS = ['development', 'test', 'production', 'staging'];
const isRemoteDb = Boolean(
  useDatabaseUrl &&
  process.env.DATABASE_URL &&
  !process.env.DATABASE_URL.includes('localhost') &&
  !process.env.DATABASE_URL.includes('127.0.0.1')
);
const isProdHost = Boolean(process.env.PGHOST && !['localhost', '127.0.0.1'].includes(process.env.PGHOST));
const isDeployment = isRemoteDb || isProdHost || Boolean(process.env.RENDER || process.env.VERCEL || process.env.FLY_APP_NAME || process.env.AWS_EXECUTION_ENV || process.env.IS_PRODUCTION);

if (isDeployment && process.env.NODE_ENV !== 'production') {
  console.error(`FATAL: In a production deployment environment, NODE_ENV must be set to "production". Currently: "${process.env.NODE_ENV}". Exiting process.`);
  process.exit(1);
}

if (process.env.NODE_ENV && !VALID_ENVS.includes(process.env.NODE_ENV)) {
  console.error(`FATAL: Invalid NODE_ENV "${process.env.NODE_ENV}". Must be one of: ${VALID_ENVS.join(', ')}. Exiting process.`);
  process.exit(1);
}

if (!process.env.NODE_ENV) {
  console.warn('WARNING: NODE_ENV is not set. Defaulting to development.');
}

const config = {
  agencyId: parseInt(process.env.AGENCY_ID || '1', 10),
  port: parseInt(process.env.PORT || '4000', 10),
  trustProxy: process.env.TRUST_PROXY
    ? (['true', 'false'].includes(process.env.TRUST_PROXY)
        ? process.env.TRUST_PROXY === 'true'
        : (!isNaN(Number(process.env.TRUST_PROXY)) ? Number(process.env.TRUST_PROXY) : process.env.TRUST_PROXY))
    : (process.env.NODE_ENV === 'production' ? 1 : false),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET,
  serverUrl: process.env.API_BASE_URL || process.env.SERVER_URL || `http://localhost:${process.env.PORT || '4000'}`,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  maxUploadMb: parseInt(process.env.MAX_UPLOAD_MB || '25', 10),
  exchangeRateApiUrl: process.env.EXCHANGE_RATE_API_URL || null,
  exchangeRateApiKey: process.env.EXCHANGE_RATE_API_KEY || null,
  platformName: process.env.PLATFORM_NAME || 'propertee',
  resendApiKey: process.env.RESEND_API_KEY || null,
  emailFrom: process.env.EMAIL_FROM_ADDRESS || (process.env.NODE_ENV === 'production' ? null : 'CRM Notifications <notifications@crm.test>'),
  emailTestMode: process.env.EMAIL_TEST_MODE === 'true',
  emailTestRecipient: (process.env.EMAIL_TEST_RECIPIENT || '').trim() || null,
  smtp: {
    host: process.env.SMTP_HOST || null,
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    user: process.env.SMTP_USER || null,
    pass: process.env.SMTP_PASS || null,
    secure: process.env.SMTP_SECURE === 'true' || process.env.SMTP_PORT === '465',
    from: process.env.EMAIL_FROM_ADDRESS || process.env.SMTP_USER || (process.env.NODE_ENV === 'production' ? null : 'CRM Notifications <notifications@crm.test>'),
  },
  smsApiKey: process.env.SMS_PROVIDER_API_KEY || null,
  smsFrom: process.env.SMS_FROM_NUMBER || null,
  storageProvider: process.env.STORAGE_PROVIDER || (process.env.S3_BUCKET ? 's3' : 'local'),
  s3: {
    bucket: process.env.S3_BUCKET || null,
    region: process.env.S3_REGION || 'us-east-1',
    endpoint: process.env.S3_ENDPOINT || null,
    accessKeyId: process.env.S3_ACCESS_KEY_ID || null,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || null,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
    publicUrlBase: process.env.S3_PUBLIC_URL_BASE || null,
  },
  signedUrlExpiresSeconds: parseInt(process.env.SIGNED_URL_EXPIRES_SECONDS || '3600', 10),
  db: useDatabaseUrl
    ? {
        connectionString: process.env.DATABASE_URL,
        ssl: process.env.DB_SSL === 'false' ? false : (process.env.DB_CA_CERT ? { ca: process.env.DB_CA_CERT, rejectUnauthorized: true } : { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true' }),
      }
    : {
        host: process.env.PGHOST || 'localhost',
        port: parseInt(process.env.PGPORT || '5432', 10),
        user: process.env.PGUSER || 'postgres',
        password: process.env.PGPASSWORD || 'postgres',
        database: process.env.PGDATABASE || 'real_estate_crm',
        ssl: process.env.DB_SSL === 'true' ? (process.env.DB_CA_CERT ? { ca: process.env.DB_CA_CERT, rejectUnauthorized: true } : { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true' }) : false,
      },
};

if (process.env.NODE_ENV === 'production' && config.storageProvider !== 's3') {
  console.error('FATAL: Local disk storage is not safe for private files in production. STORAGE_PROVIDER must be set to "s3". Exiting process.');
  process.exit(1);
}

export default config;
