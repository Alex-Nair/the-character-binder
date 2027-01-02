import { sql } from "drizzle-orm";
import { authWrite, type DB, type Tx } from "@/db/auth-storage";
import {
  changedOwners, lockBudget, loadBudget, saveBudget, usage,
} from "@/db/storage";
import { charge, type StorageLimits, type Budget } from "./storage-policy";
import { storagePolicy, exportPolicy } from "./server-policy";
import { Validation } from "./sheet/mutate";

const full = "The owner's storage allowance is full. Back up or remove content to free space.";
const aggregateLimitMessage = "Unable to save this change right now. Please try again later.";

export function spend(previous: Budget | undefined, bytes: number, now: number,
  limits: StorageLimits, exporting = false) {
  if (!exporting && bytes > limits.hardBytes)
    throw new Validation("This operation is too large. Try copying a smaller section.");
  // A download may exceed even the hard threshold, but only from zero debt.
  const cost = Math.min(bytes, limits.hardBytes);
  const next = charge(previous, cost, true, now, limits);
  if (next) return next;
  // Find the earliest admissible second without persisting failed attempts.
  let low = 1, high = Math.ceil((Math.max(0, (previous?.touched ?? now) - now) +
    limits.refillMs + limits.drainMs * Math.max(limits.hardBytes, previous?.debt ?? 0) / limits.softBytes) / 1000) + 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (charge(previous, cost, true, now + mid * 1000, limits)) high = mid;
    else low = mid + 1;
  }
  const action = exporting ? "downloading another backup" : "copying or creating more content";
  throw new Validation(`Please wait ${low} second${low === 1 ? "" : "s"} before ${action}.`);
}

// A cheap, read-only rejection path. Never reserve or refund based on estimates.
export async function admit(db: DB | Tx, actor: number, owner: number | null,
  bytes = 1, limits: StorageLimits = storagePolicy, now = Date.now()) {
  spend(await loadBudget(db, actor), bytes, now, limits);
  if (owner !== null && await usage(db, owner) + bytes > limits.accountBytes)
    throw new Validation(full);
  if (owner !== null && limits.aggregateBytes !== null && await usage(db, 0) + bytes > limits.aggregateBytes)
    throw new Validation(aggregateLimitMessage);
}

export async function reserveExport(tx: Tx, actor: number, bytes: number, now = Date.now()) {
  const next = spend(await lockBudget(tx, actor, true), bytes, now, exportPolicy, true);
  await saveBudget(tx, actor, next, true);
}

// Owner quota and actor activity are independent. Only trusted server code
// supplies actor IDs, clocks, and limits.
export async function meteredWrite<T>(db: DB, work: (tx: Tx) => Promise<T>,
  bulk = false, limits: StorageLimits = storagePolicy, clock = Date.now,
  actor?: number, minimumCharge = 0) {
  return authWrite(db, async tx => {
    await tx.execute(sql`set local binder.meter = 'on'`);
    const result = await work(tx);

    const changes = await changedOwners(tx);
    const charges = new Map<number, number>();
    for (const { owner, bytes, delta } of changes) {
      if (delta <= 0) continue;

      if (bytes > limits.accountBytes) throw new Validation(full);
      const payer = actor ?? owner;
      charges.set(payer, (charges.get(payer) ?? 0) + delta);
    }
    for (const [payer, bytes] of charges) {
      const previous = await lockBudget(tx, payer);
      const next = bulk ? spend(previous, Math.max(bytes, minimumCharge), clock(), limits)
        : charge(previous, bytes, false, clock(), limits)!;
      await saveBudget(tx, payer, next);
    }
    if (limits.aggregateBytes !== null && changes.reduce((sum,c)=>sum+c.delta,0)>0) {
      await tx.execute(sql`select pg_advisory_xact_lock(742017,0)`);
      if (await usage(tx,0)>limits.aggregateBytes) throw new Validation(aggregateLimitMessage);
    }
    return result;
  });
}
