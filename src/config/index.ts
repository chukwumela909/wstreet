import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const requiredEnvVars = [
  'MONGODB_URI',
  'JWT_PRIVATE_KEY',
  'JWT_PUBLIC_KEY',
] as const;

for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    throw new Error(`Missing required environment variable: ${envVar}`);
  }
}

export const config = {
  env: process.env['NODE_ENV'] || 'development',
  port: parseInt(process.env['PORT'] || '3000', 10),

  mongodb: {
    uri: process.env['MONGODB_URI']!,
  },

  jwt: {
    privateKey: Buffer.from(process.env['JWT_PRIVATE_KEY']!, 'base64').toString('utf-8'),
    publicKey: Buffer.from(process.env['JWT_PUBLIC_KEY']!, 'base64').toString('utf-8'),
    accessTokenTTL: parseInt(process.env['JWT_ACCESS_TOKEN_TTL'] || '900', 10), // 15 minutes
    refreshTokenTTL: parseInt(process.env['JWT_REFRESH_TOKEN_TTL'] || '604800', 10), // 7 days
    issuer: process.env['JWT_ISSUER'] || 'auth.worldstreet',
    audience: process.env['JWT_AUDIENCE'] || 'worldstreet',
  },

  cookie: {
    domain: process.env['COOKIE_DOMAIN'] || 'localhost',
    secure: process.env['COOKIE_SECURE'] === 'true',
    sameSite: 'strict' as const,
    httpOnly: true,
  },

  email: {
    host: process.env['SMTP_HOST'] || 'smtp.example.com',
    port: parseInt(process.env['SMTP_PORT'] || '587', 10),
    secure: process.env['SMTP_SECURE'] === 'true',
    user: process.env['SMTP_USER'] || '',
    pass: process.env['SMTP_PASS'] || '',
    from: process.env['SMTP_FROM'] || 'noreply@worldstreet.com',
  },

  emailVerification: {
    ttl: parseInt(process.env['EMAIL_VERIFICATION_TTL'] || '86400', 10), // 24 hours
    url: process.env['EMAIL_VERIFICATION_URL'] || 'http://localhost:3000/auth/verify-email',
  },

  rateLimit: {
    windowMs: parseInt(process.env['RATE_LIMIT_WINDOW_MS'] || '900000', 10), // 15 minutes
    maxRequests: parseInt(process.env['RATE_LIMIT_MAX_REQUESTS'] || '100', 10),
  },

  argon2: {
    memoryCost: parseInt(process.env['ARGON2_MEMORY_COST'] || '65536', 10),
    timeCost: parseInt(process.env['ARGON2_TIME_COST'] || '3', 10),
    parallelism: parseInt(process.env['ARGON2_PARALLELISM'] || '4', 10),
  },
} as const;

export type Config = typeof config;
