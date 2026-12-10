import 'dotenv/config';
import crypto from 'node:crypto';

const isProd = process.env.NODE_ENV === 'production';

let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.startsWith('change-me')) {
  if (isProd) {
    throw new Error('JWT_SECRET is not set. Put a long random value in backend/.env before starting in production.');
  }
  // Development only: a secret that lasts until the server restarts.
  jwtSecret = crypto.randomBytes(48).toString('hex');
  console.warn('[config] JWT_SECRET not set – using a temporary one. Everyone is signed out when the server restarts.');
}

export const config = {
  isProd,
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/manna_erp',
  jwtSecret,
  jwtExpires: process.env.JWT_EXPIRES || '12h',
  corsOrigins: (process.env.CORS_ORIGIN || 'http://127.0.0.1:8080,http://localhost:8080').split(',').map((s) => s.trim()).filter(Boolean),
  demoMode: process.env.DEMO_MODE === 'true',
  seedPassword: process.env.SEED_PASSWORD || 'demo',
  /** shown on the sign-in screen when there is more than one company */
  appName: process.env.APP_NAME || 'Manna ERP',
  /** the first company the seed makes */
  company: {
    code: (process.env.COMPANY_CODE || 'MANNA').toUpperCase(),
    name: process.env.COMPANY_NAME || 'Manna Tyre Retreading',
    address: process.env.COMPANY_ADDRESS || '[YOUR ADDRESS]',
    gstin: process.env.COMPANY_GSTIN || '[YOUR GSTIN]',
    state: process.env.COMPANY_STATE || '32 – Kerala',
  },
};
