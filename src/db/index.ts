import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _postgresDb: NodePgDatabase<typeof schema> | undefined;
}

interface HyperdriveBindingLike {
  connectionString?: string;
}

interface CloudflareContextLike {
  env?: Record<string, unknown> & {
    HYPERDRIVE?: HyperdriveBindingLike;
  };
}

const cfPools = new WeakMap<object, NodePgDatabase<typeof schema>>();

function getCloudflareContext(): CloudflareContextLike | undefined {
  return (globalThis as Record<symbol, unknown>)[
    Symbol.for('__cloudflare-context__')
  ] as CloudflareContextLike | undefined;
}

function getEnvValue(key: string): string | undefined {
  const cfEnv = getCloudflareContext()?.env;
  const cfVal = cfEnv?.[key];
  if (typeof cfVal === 'string' && cfVal.length > 0) {
    return cfVal;
  }
  const nodeVal = process.env[key];
  return nodeVal && nodeVal.length > 0 ? nodeVal : undefined;
}

function getHyperdriveConnectionString(): string | undefined {
  const cfEnv = getCloudflareContext()?.env;
  const conn = cfEnv?.HYPERDRIVE?.connectionString;
  return typeof conn === 'string' && conn.length > 0 ? conn : undefined;
}

function buildPoolConfig(maxConnections: number): PoolConfig {
  const hyperdriveUrl = getHyperdriveConnectionString();
  if (hyperdriveUrl) {
    return {
      connectionString: hyperdriveUrl,
      max: maxConnections,
      connectionTimeoutMillis: 15000,
    };
  }

  const databaseUrl = getEnvValue('DATABASE_URL');

  if (databaseUrl) {
    const parsed = new URL(databaseUrl);
    const sslMode = parsed.searchParams.get('sslmode');
    const useSsl =
      sslMode === 'disable'
        ? false
        : getEnvValue('SQL_SSL') === 'false'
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
    global._postgresPool = new Pool(buildPoolConfig(10));
    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

function getDb(): NodePgDatabase<typeof schema> {
  const cfCtx = getCloudflareContext();
  if (cfCtx && typeof cfCtx === 'object') {
    const existing = cfPools.get(cfCtx);
    if (existing) {
      return existing;
    }
    const usingHyperdrive = Boolean(getHyperdriveConnectionString());
    const reqPool = new Pool({
      ...buildPoolConfig(usingHyperdrive ? 5 : 4),
      idleTimeoutMillis: 50,
    });
    reqPool.on('error', (err) => {
      console.error('Unexpected error on Worker SQL pool client:', err);
    });
    const reqDb = drizzle(reqPool, { schema });
    cfPools.set(cfCtx, reqDb);
    return reqDb;
  }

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
