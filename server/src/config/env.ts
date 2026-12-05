import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export const env = {
  port: Number(process.env.PORT || 3001),
  nodeEnv: process.env.NODE_ENV || 'development',
  sessionSecret: process.env.SESSION_SECRET || 'dev-only-change-before-production',
  databasePath: path.resolve(process.cwd(), process.env.DATABASE_PATH || './server/data/r_ornate.db'),
  adminUsername: (process.env.ADMIN_USERNAME || '').trim(),
  adminPassword: process.env.ADMIN_PASSWORD || '',
  adminDisplayName: (process.env.ADMIN_DISPLAY_NAME || 'Community Admin').trim(),
};
