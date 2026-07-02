import mysql, { type Pool } from "mysql2/promise";
import { config } from "../config";
import { logger } from "../../lib/logger";

let pool: Pool | null = null;

export function getPool(): Pool {
  if (pool) {
    return pool;
  }

  pool = mysql.createPool({
    host: config.db.host,
    port: config.db.port,
    database: config.db.database,
    user: config.db.user,
    password: config.db.password,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10_000,
  });

  pool.on("connection", () => {
    logger.debug("MySQL connection established");
  });

  return pool;
}

export async function withReconnect<T>(fn: (p: Pool) => Promise<T>): Promise<T> {
  const attempts = 3;
  let lastError: unknown;

  for (let i = 0; i < attempts; i++) {
    try {
      return await fn(getPool());
    } catch (err) {
      lastError = err;
      const isConnErr =
        err instanceof Error &&
        /PROTOCOL_CONNECTION_LOST|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|PoolClosed/i.test(
          err.message,
        );

      logger.warn({ err, attempt: i + 1 }, "MySQL query failed, will retry if connection issue");

      if (!isConnErr) {
        throw err;
      }

      pool = null;
      await new Promise((resolve) => setTimeout(resolve, 500 * (i + 1)));
    }
  }

  throw lastError;
}
