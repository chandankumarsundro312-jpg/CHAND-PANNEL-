import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function getConnectionString(): string | undefined {
  return (
    process.env['DATABASE_URL']?.trim() ||
    process.env['POSTGRES_URL']?.trim() ||
    process.env['POSTGRES_PRISMA_URL']?.trim() ||
    undefined
  );
}

export function isDatabaseConfigured(): boolean {
  if (getConnectionString()) return true;
  return Boolean(
    process.env['SQL_HOST']?.trim() &&
      process.env['SQL_USER']?.trim() &&
      process.env['SQL_DB_NAME']?.trim(),
  );
}

function shouldUseSsl(connectionString?: string): boolean {
  const sslMode = process.env['PGSSLMODE']?.trim().toLowerCase();
  if (sslMode === 'disable') return false;
  if (sslMode === 'require' || sslMode === 'verify-ca' || sslMode === 'verify-full') {
    return true;
  }
  if (process.env['DATABASE_SSL']?.trim().toLowerCase() === 'false') {
    return false;
  }
  if (connectionString) {
    if (/sslmode=disable/i.test(connectionString)) return false;
    if (/(localhost|127\.0\.0\.1|::1)/i.test(connectionString)) return false;
    return true;
  }
  return Boolean(process.env['VERCEL']);
}

function buildPoolConfig(): PoolConfig {
  const connectionString = getConnectionString();
  const isServerless = Boolean(process.env['VERCEL']);
  const useSsl = shouldUseSsl(connectionString);

  if (connectionString) {
    return {
      connectionString,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
      max: isServerless ? 5 : 10,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 15000,
    };
  }

  const parsedPort = process.env['SQL_PORT'] ? Number(process.env['SQL_PORT']) : undefined;
  return {
    host: process.env['SQL_HOST'],
    port: parsedPort && Number.isInteger(parsedPort) ? parsedPort : undefined,
    user: process.env['SQL_USER'],
    password: process.env['SQL_PASSWORD'],
    database: process.env['SQL_DB_NAME'],
    ssl: useSsl ? { rejectUnauthorized: false } : false,
    max: isServerless ? 5 : 10,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 15000,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });
