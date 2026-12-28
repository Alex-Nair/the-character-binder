import { storagePolicy as limits } from "./server-policy";

export type Budget = { debt: number; tokens: number; touched: number };
export type StorageLimits = { [K in keyof typeof limits]: K extends "aggregateBytes" ? number | null : number };

// Policy is independent of the database. Only server-side callers supply limits.
// Carry burst pressure forward. A move with no net new storage costs no tokens.
export function charge(previous: Budget | undefined, bytes: number, bulk: boolean,
  now: number, policy: StorageLimits = limits): Budget | null {
  const elapsed = Math.max(0, now - (previous?.touched ?? now));
  const initial = previous?.debt ?? 0;
  const drain = policy.softBytes / policy.drainMs;
  const debt = Math.max(0, initial - elapsed * drain);
  const pressuredMs = Math.min(elapsed, Math.max(0, initial - policy.softBytes) / drain);
  const rate = debt >= policy.softBytes ? policy.pressuredBurst : policy.burst;
  const available = Math.min(rate, (previous?.tokens ?? rate) +
    (pressuredMs * policy.pressuredBurst + (elapsed - pressuredMs) * policy.burst) / policy.refillMs);
  if (bulk && (available < 1 || debt + bytes > policy.hardBytes ||
      (debt >= policy.softBytes && bytes > policy.largeBytes))) return null;
  return {
    debt: Math.min(policy.hardBytes, debt + bytes),
    tokens: available - (bulk ? 1 : 0),
    touched: Math.max(now, previous?.touched ?? now),
  };
}
