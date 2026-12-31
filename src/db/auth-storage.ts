import { inArray, sql } from "drizzle-orm";
import type { getDb } from "./index";
import { sheets, users } from "./schema";

export type DB = Awaited<ReturnType<typeof getDb>>;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

// Resource order: users, sheets in ascending order, parties, storage totals,
// then activity buckets. Never retry callbacks with observable side effects.
const effects = new WeakMap<Tx, Array<() => Promise<void>>>();
export function afterCommit(tx: Tx, publish: () => Promise<void>) {
  const queue = effects.get(tx);
  if (!queue) throw new Error("Missing authentication transaction");
  queue.push(publish);
}

export async function authWrite<T>(db: DB, fn: (tx: Tx) => Promise<T>) {
  const queue: Array<() => Promise<void>> = [];
  const result = await db.transaction(async tx => {
    effects.set(tx, queue);
    try { return await fn(tx); } finally { effects.delete(tx); }
  });
  for (const publish of queue) await publish();
  return result;
}

export function consistentRead<T>(db: DB, fn: (tx: Tx) => Promise<T>) {
  return db.transaction(fn, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function lockSheets(tx: Tx, ...ids: number[]) {
  if (!ids.length) return;
  await tx.select({id:sheets.id}).from(sheets).where(inArray(sheets.id, ids))
    .orderBy(sheets.id).for("no key update");
}

export async function lockUser(tx: Tx, id: number) {
  const [user] = await tx.select({id:users.id}).from(users)
    .where(sql`${users.id}=${id}`).for("update");
  return !!user;
}
