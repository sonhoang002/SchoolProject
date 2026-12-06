import mysql, { type Pool, type PoolConnection, type RowDataPacket } from 'mysql2/promise';
import { config } from './config.js';
import type { SessionUser } from './lib/auth.js';

/**
 * The app holds three connection pools, one per least-privilege MySQL
 * account (see database/04_security.sql). A request only ever touches the
 * pool that matches the signed-in user's role, so even a bug in a route
 * cannot read data that account was never granted.
 */
function makePool(user: string, password: string): Pool {
  return mysql.createPool({
    host: config.DB_HOST,
    port: config.DB_PORT,
    database: config.DB_NAME,
    user,
    password,
    connectionLimit: 10,
    waitForConnections: true,
    dateStrings: true, // DATE/DATETIME come back as 'YYYY-MM-DD[ hh:mm:ss]'
    decimalNumbers: true, // DECIMAL comes back as number, not string
    supportBigNumbers: true,
  });
}

export const pools = {
  auth: makePool('lms_auth', config.LMS_AUTH_PASSWORD),
  staff: makePool('lms_staff', config.LMS_STAFF_PASSWORD),
  patron: makePool('lms_patron', config.LMS_PATRON_PASSWORD),
};

export function poolFor(user: SessionUser): Pool {
  return user.role === 'librarian' ? pools.staff : pools.patron;
}

/**
 * Borrow a connection, tag it with the signed-in user (the audit triggers
 * record @app_user), run `fn`, and always clear the tag before releasing.
 */
export async function withConnection<T>(
  pool: Pool,
  user: SessionUser | null,
  fn: (conn: PoolConnection) => Promise<T>,
): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.query('SET @app_user = ?', [user ? `${user.role}:${user.id}` : null]);
    return await fn(conn);
  } finally {
    await conn.query('SET @app_user = NULL').catch(() => undefined);
    conn.release();
  }
}

/** Same as withConnection but wrapped in a transaction. */
export async function withTransaction<T>(
  pool: Pool,
  user: SessionUser | null,
  fn: (conn: PoolConnection) => Promise<T>,
): Promise<T> {
  return withConnection(pool, user, async (conn) => {
    await conn.beginTransaction();
    try {
      const result = await fn(conn);
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback().catch(() => undefined);
      throw err;
    }
  });
}

export type Row = RowDataPacket & Record<string, unknown>;

/** Run a SELECT and return its rows. */
export async function select<T = Row>(
  conn: Pool | PoolConnection,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const [rows] = await conn.query<RowDataPacket[]>(sql, params);
  return rows as T[];
}

/** CALL a procedure that returns a result set and return the first set. */
export async function callForRows<T = Row>(
  conn: Pool | PoolConnection,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const [result] = await conn.query<RowDataPacket[][]>(sql, params);
  return (result[0] ?? []) as T[];
}

export async function closePools(): Promise<void> {
  await Promise.all(Object.values(pools).map((p) => p.end()));
}
