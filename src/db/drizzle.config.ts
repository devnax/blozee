import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

function resolveDbCredentials() {
  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl) {
    const parsed = new URL(databaseUrl);
    const sslMode = parsed.searchParams.get('sslmode');
    const isInternalOrLocalHost =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      !parsed.hostname.includes('.');
    const useSsl =
      sslMode === 'disable' || process.env.SQL_SSL === 'false'
        ? false
        : sslMode === 'require' ||
            sslMode === 'verify-full' ||
            process.env.SQL_SSL === 'true'
          ? ({ rejectUnauthorized: false } as const)
          : isInternalOrLocalHost
            ? false
            : ({ rejectUnauthorized: false } as const);
    return {
      host: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : 5432,
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: parsed.pathname.replace(/^\//, '') || 'neondb',
      ssl: useSsl,
    };
  }

  const sqlHost = process.env.SQL_HOST;
  const sqlDbName = process.env.SQL_DB_NAME;
  const user = process.env.SQL_ADMIN_USER;
  const password = process.env.SQL_ADMIN_PASSWORD;

  if (!sqlHost) {
    throw new Error('DATABASE_URL or SQL_HOST must be set in environment variables.');
  }
  if (!sqlDbName) {
    throw new Error('DATABASE_URL or SQL_DB_NAME must be set in environment variables.');
  }
  if (!user) {
    throw new Error('DATABASE_URL or SQL_ADMIN_USER must be set in environment variables.');
  }
  if (!password) {
    throw new Error('DATABASE_URL or SQL_ADMIN_PASSWORD must be set in environment variables.');
  }

  return {
    host: sqlHost,
    ...(process.env.SQL_PORT ? { port: Number(process.env.SQL_PORT) } : {}),
    user,
    password,
    database: sqlDbName,
    ssl: process.env.SQL_SSL === 'true' ? ({ rejectUnauthorized: false } as const) : false,
  };
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: resolveDbCredentials(),
  verbose: true,
});
