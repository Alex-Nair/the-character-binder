import type { Client } from "@libsql/client";
import type { getDb } from "./index";

export type DB = Awaited<ReturnType<typeof getDb>>;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

// SQLite-specific compatibility for existing databases. Fresh installs use schema.ts.
export async function installAuthStorage(client: Client) {
  const tx = await client.transaction("write");
  try {
    const columns = (await tx.execute("PRAGMA table_info(email_challenges)")).rows;
    if (columns.length && !columns.some(c => c.name === "email_key")) {
      await tx.execute("ALTER TABLE email_challenges ADD COLUMN email_key TEXT");
      // Old challenges have no recipient binding and cannot safely be reused.
      await tx.execute("DELETE FROM email_challenges");
    }
    if (columns.length) {
      await tx.execute("CREATE UNIQUE INDEX IF NOT EXISTS code_email ON email_challenges(email_key)");
      await tx.execute("CREATE UNIQUE INDEX IF NOT EXISTS code_user ON email_challenges(user_id)");
      await tx.execute("DELETE FROM password_resets WHERE id NOT IN (SELECT max(id) FROM password_resets GROUP BY user_id)");
      await tx.execute("CREATE UNIQUE INDEX IF NOT EXISTS one_reset ON password_resets(user_id)");
    }
    await tx.execute("CREATE TABLE IF NOT EXISTS email_factors(user_id INTEGER PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE)");
    await tx.execute("CREATE TABLE IF NOT EXISTS auth_buckets(key TEXT PRIMARY KEY NOT NULL,started INTEGER NOT NULL,hits REAL NOT NULL,strikes INTEGER NOT NULL,blocked_until INTEGER NOT NULL,touched INTEGER NOT NULL)");
    await tx.execute("CREATE INDEX IF NOT EXISTS bucket_age ON auth_buckets(touched)");
    await tx.execute("CREATE TABLE IF NOT EXISTS auth_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,time INTEGER NOT NULL,subject TEXT NOT NULL,network TEXT NOT NULL,action TEXT NOT NULL,outcome TEXT NOT NULL)");
    await tx.execute("CREATE INDEX IF NOT EXISTS audit_age ON auth_audit(time)");
    await tx.execute("CREATE INDEX IF NOT EXISTS audit_network ON auth_audit(network,time)");
    await tx.commit();
  } finally {
    tx.close();
  }
}

// SQLite has one writer. Queue local writers so a synchronous lock wait cannot
// starve the active transaction. Database constraints also apply across processes.
let tail = Promise.resolve();
export function authWrite<T>(db: DB, fn: (tx: Tx) => Promise<T>) {
  return serializeWrite(() => db.transaction(fn, { behavior: "immediate" }));
}

export function serializeWrite<T>(work: () => Promise<T>) {
  const result = tail.then(work);
  tail = result.then(() => {}, () => {});
  return result;
}
