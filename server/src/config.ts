import 'dotenv/config';
import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  DB_HOST: z.string().default('localhost'),
  DB_PORT: z.coerce.number().int().positive().default(3306),
  DB_NAME: z.string().default('campus_library'),
  LMS_AUTH_PASSWORD: z.string().min(12, 'LMS_AUTH_PASSWORD must be at least 12 characters'),
  LMS_STAFF_PASSWORD: z.string().min(12, 'LMS_STAFF_PASSWORD must be at least 12 characters'),
  LMS_PATRON_PASSWORD: z.string().min(12, 'LMS_PATRON_PASSWORD must be at least 12 characters'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  // Number of reverse proxies in front of the app (1 on Render). Unset = trust only loopback.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).optional(),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid server configuration (see server/.env.example):');
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

export const config = parsed.data;
export const isProduction = config.NODE_ENV === 'production';
