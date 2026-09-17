import dotenv from 'dotenv';
dotenv.config();

const config = {
  port: parseInt(process.env.PORT || '4000', 10),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET || 'dev_secret_change_me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  maxUploadMb: parseInt(process.env.MAX_UPLOAD_MB || '25', 10),
  exchangeRateApiUrl: process.env.EXCHANGE_RATE_API_URL || process.env.URL || null,
  exchangeRateApiKey: process.env.EXCHANGE_RATE_API_KEY || null,
  db: process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL }
    : {
        host: process.env.PGHOST || 'localhost',
        port: parseInt(process.env.PGPORT || '5432', 10),
        user: process.env.PGUSER || 'postgres',
        password: process.env.PGPASSWORD || 'postgres',
        database: process.env.PGDATABASE || 'real_estate_crm',
      },
};

export default config;
