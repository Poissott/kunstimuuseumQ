import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { config } from './config';

export const pool = new pg.Pool({ connectionString: config.databaseUrl });

export async function migrate(): Promise<void> {
  const sql = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  await pool.query(sql);
}

/** Runs `fn` inside a transaction, rolling back on any error. */
export async function transaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function adminLog(ip: string, action: string, details: Record<string, unknown> = {}): Promise<void> {
  await pool.query('INSERT INTO admin_log (ip, action, details) VALUES ($1, $2, $3)', [ip, action, details]);
}

export const isUniqueViolation = (err: unknown) => (err as { code?: string })?.code === '23505';
