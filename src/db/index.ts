import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function getRawConnectionString(): string | undefined {
  const candidates = [
    process.env['DATABASE_URL'],
    process.env['SUPABASE_DB_URL'],
    process.env['POSTGRES_URL'],
    process.env['POSTGRES_PRISMA_URL'],
    process.env['POSTGRES_URL_NON_POOLING'],
  ];

  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (trimmed && /^postgres(ql)?:\/\//i.test(trimmed)) {
      return trimmed;
    }
  }
  return undefined;
}

export function isDatabaseConfigured(): boolean {
  if (getRawConnectionString()) return true;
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

function sanitizeConnectionStringForPg(connectionString: string): string {
  // Strip sslmode/pgbouncer query params so pg's URL parser does not override our explicit SSL config
  // (critical for Supabase Pooler / Direct connections where sslmode=require otherwise fails cert verification).
  try {
    const parsed = new URL(connectionString);
    parsed.searchParams.delete('sslmode');
    parsed.searchParams.delete('pgbouncer');
    return parsed.toString();
  } catch {
    return connectionString;
  }
}

function buildPoolConfig(): PoolConfig {
  const rawConnectionString = getRawConnectionString();
  const isServerless = Boolean(process.env['VERCEL']);
  const useSsl = shouldUseSsl(rawConnectionString);

  if (rawConnectionString) {
    return {
      connectionString: sanitizeConnectionStringForPg(rawConnectionString),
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
