import { createHash } from "node:crypto";

// Direct auth.api calls skip Better Auth's HTTP limiter. Match its 3/10s
// policy per identity without assuming a trusted proxy supplies client IPs.
const windowMs = 10_000;
const store = globalThis as typeof globalThis & {
  binderAuthAttempts?: Map<string, number[]>;
};
const attempts = (store.binderAuthAttempts ??= new Map<string, number[]>());
export const retryMessage = "Too many attempts. Try again in 10 seconds.";

export function allowAttempt(
  action: "login" | "signup" | "account" | "mail" | "outbound" | "reset",
  identity: string,
) {
  const now = Date.now();
  const cutoff = now - 600_000;
  const key = createHash("sha256")
    .update(action + ":" + identity.trim().toLowerCase())
    .digest("hex");
  // Insertion order tracks last accepted attempt. Bound memory for new identities.
  for (const [id, times] of attempts) {
    if (times[times.length - 1] > cutoff) break;
    attempts.delete(id);
  }
  const recent =
    attempts
      .get(key)
      ?.filter(
        (time) => time > now - (action === "mail" ? 600_000 : windowMs),
      ) ?? [];
  if (recent.length >= (action === "outbound" ? 30 : 3)) return false;
  attempts.delete(key);
  if (attempts.size >= 10_000) attempts.delete(attempts.keys().next().value!);
  attempts.set(key, [...recent, now]);
  return true;
}
