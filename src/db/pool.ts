import { Pool } from "pg";

export function databaseUrl() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url || !/^postgres(?:ql)?:\/\//i.test(url))
    throw new Error("Set DATABASE_URL to a PostgreSQL connection string.");
  return url;
}

export function createPool(connectionString = databaseUrl()) {
  const pool = new Pool({
    connectionString,
    max: 8,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    statement_timeout: 30000,
    lock_timeout: 5000,
    idle_in_transaction_session_timeout: 30000,
  });
  pool.on("error", error => console.error("Idle PostgreSQL connection failed", error.name));
  return pool;
}
