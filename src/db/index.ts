import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _postgresDb: NodePgDatabase<typeof schema> | undefined;
}

function getEnvValue(key: string): string | undefined {
  const nodeVal = process.env[key];
  return nodeVal && nodeVal.length > 0 ? nodeVal : undefined;
}

function buildPoolConfig(maxConnections: number): PoolConfig {
  const databaseUrl = getEnvValue('DATABASE_URL');

  if (databaseUrl) {
    const parsed = new URL(databaseUrl);
    const sslMode = parsed.searchParams.get('sslmode');
    const isInternalOrLocalHost =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      !parsed.hostname.includes('.');
    const useSsl =
      sslMode === 'disable' || getEnvValue('SQL_SSL') === 'false'
        ? false
        : sslMode === 'require' ||
            sslMode === 'verify-full' ||
            getEnvValue('SQL_SSL') === 'true'
          ? { rejectUnauthorized: false }
          : isInternalOrLocalHost
            ? false
            : { rejectUnauthorized: false };

    return {
      host: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : 5432,
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: parsed.pathname.replace(/^\//, '') || 'neondb',
      ...(useSsl ? { ssl: useSsl } : {}),
      max: maxConnections,
      connectionTimeoutMillis: 15000,
    };
  }

  return {
    host: getEnvValue('SQL_HOST'),
    port: getEnvValue('SQL_PORT') ? Number(getEnvValue('SQL_PORT')) : undefined,
    user: getEnvValue('SQL_USER'),
    password: getEnvValue('SQL_PASSWORD'),
    database: getEnvValue('SQL_DB_NAME'),
    ...(getEnvValue('SQL_SSL') === 'true'
      ? { ssl: { rejectUnauthorized: false } }
      : {}),
    max: maxConnections,
    connectionTimeoutMillis: 15000,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig(20));
    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

function getDb(): NodePgDatabase<typeof schema> {
  if (!global._postgresDb) {
    global._postgresDb = drizzle(createPool(), { schema });
  }
  return global._postgresDb;
}

export const db: NodePgDatabase<typeof schema> = new Proxy(
  {} as NodePgDatabase<typeof schema>,
  {
    get(_target, prop) {
      const instance = getDb();
      const value = Reflect.get(instance, prop, instance);
      return typeof value === 'function' ? value.bind(instance) : value;
    },
  }
);
