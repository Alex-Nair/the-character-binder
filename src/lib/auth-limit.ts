import { createHmac, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { cookies, headers } from "next/headers";
import { authPolicy as policy } from "./server-policy";
import { and, countDistinct, eq, gt, inArray, lt, lte, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { authWrite, type DB, type Tx } from "@/db/auth-storage";
import { authAudit, authBuckets as buckets } from "@/db/schema";

type Action = "login" | "signup" | "account" | "public-mail" | "mail" | "reset" | "verify";
function retryMessage(ms: number) {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  const parts = [minutes && minutes + (minutes === 1 ? " minute" : " minutes"),
    rest && rest + (rest === 1 ? " second" : " seconds")].filter(Boolean);
  return "Too many attempts. Try again in " + parts.join(" and ") + ".";
}

export function tag(value: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("Missing authentication secret");
  return createHmac("sha256", secret).update("auth-rate:" + value).digest("hex");
}

// Only accept a single IP overwritten by a trusted ingress, never a client-supplied chain.
export function networkOf(h: Headers) {
  const header = process.env.AUTH_TRUSTED_IP_HEADER;
  const ip = header && /^[a-z0-9-]+$/i.test(header) && h.get(header)?.trim();
  if (!ip || ip.includes("%") || !isIP(ip)) return "unknown";
  if (isIP(ip) === 4) return ip;
  return new URL("http://[" + ip + "]").hostname;
}

async function consume(tx: Tx, key: string, now: number, limit: number, window: number, progressive: boolean, weight = 1) {
  // Upsert acquires the row before reading its counters (also needed on PostgreSQL).
  const [row] = await tx.insert(buckets).values({
    key, started: now, hits: 0, strikes: 0, until: 0, touched: now,
  }).onConflictDoUpdate({ target: buckets.key, set: { touched: now } }).returning();
  if (row.until > now) return false;
  const fresh = now >= row.started + window || row.until > 0;
  const hits = (fresh ? 0 : row.hits) + weight;
  const started = fresh ? now : row.started;
  let strikes = now - row.started >= policy.decay ? 0 : row.strikes;
  let until = 0;
  if (hits > limit) {
    strikes = progressive ? Math.min(strikes + 1, policy.maxStrikes) : 0;
    until = progressive ? now + Math.min(policy.maxCooldown, window * 2 ** (strikes - 1)) : started + window;
  }
  await tx.update(buckets).set({ started, hits, strikes, until }).where(eq(buckets.key, key));
  return !until;
}

export async function recordAttempt(db: DB, action: Action, identity: string, network: string, now = Date.now()) {
  const decision = await attemptDecision(db, action, identity, network, now);
  return typeof decision === "number" ? decision : null;
}

export function attemptDecision(db: DB, action: Action, identity: string, network: string, now = Date.now()) {
  const subject = tag("subject:" + identity.trim().toLowerCase());
  const source = network === "unknown" ? network : tag("network:" + network);
  return authWrite(db, async tx => {
    const mail = action === "mail" || action === "public-mail";
    const service = mail ? "mail" : "auth";
    let reason = "";
    if (!await consume(tx, service, now, mail ? policy.mailService : policy.service, policy.window, false)) reason = "service";
    else if (source !== "unknown" && !await consume(tx, "net:" + source, now,
      policy.network, policy.networkWindow, true, mail ? policy.mailNetworkWeight : 1)) reason = "network";
    if (!reason && source !== "unknown" && action === "login") {
      // A burst of failures across many identities deserves a longer cooldown
      // even if no individual account reached its own threshold.
      const [recent] = await tx.select({ targets: countDistinct(authAudit.subject) })
        .from(authAudit).where(and(eq(authAudit.network, source), eq(authAudit.action, "login"),
          gt(authAudit.time, now - policy.sprayWindow), inArray(authAudit.outcome, ["invalid", "blocked:identity"])));
      const key = "spray:" + source;
      const [block] = await tx.select({ until: buckets.until }).from(buckets).where(eq(buckets.key, key));
      if (block?.until > now || (recent.targets >= policy.sprayTargets && !await consume(tx, key, now, 1, policy.window, true)))
        reason = "spray";
    }
    const limit = mail ? policy.mail : action === "verify" ? policy.verificationAttempts :
      action === "account" ? policy.accountAttempts : policy.attempts;
    if (!reason && action === "public-mail" && !await consume(tx, "public-mail:" + subject, now,
      policy.publicMail, policy.mailWindow, true)) reason = "identity";
    if (!reason && !await consume(tx, (mail ? "mail" : action) + ":" + subject, now, limit,
      mail ? policy.mailWindow : policy.window, true)) reason = "identity";
    const [entry] = await tx.insert(authAudit).values({
      time: now, action, subject, network: source, outcome: reason ? "blocked:" + reason : "allowed",
    }).returning({ id: authAudit.id });
    await tx.delete(authAudit).where(lte(authAudit.time, now - policy.retention));
    if (entry.id > policy.maxAuditRows)
      await tx.delete(authAudit).where(lte(authAudit.id, entry.id - policy.maxAuditRows));
    await tx.delete(buckets).where(lte(buckets.touched, now - policy.bucketRetention));
    if (!reason) return entry.id;
    const keys = [service, "net:" + source, action + ":" + subject];
    if (action === "login") keys.push("spray:" + source);
    if (mail) keys.push("mail:" + subject);
    const rows = await tx.select({ until: buckets.until }).from(buckets).where(inArray(buckets.key, keys));
    return { retry: retryMessage(Math.max(now, ...rows.map(row => row.until)) - now) };
  });
}

let warned = false;
export async function allowAttempt(action: Action, identity: string) {
  let source = networkOf(await headers());
  if (source === "unknown") {
    if (!warned && process.env.NODE_ENV === "production") {
      console.warn("Trusted client IP missing or invalid. Check AUTH_TRUSTED_IP_HEADER and ingress rewriting. Using browser fallback.");
      warned = true;
    }
    // Development or an ingress without a trustworthy IP. Service and identity
    // counters remain independent of this fallback browser identifier.
    const jar = await cookies();
    const key = "binder-auth-device";
    let id = jar.get(key)?.value;
    if (!id || !/^[a-f0-9-]{36}$/.test(id)) {
      id = randomUUID();
      jar.set(key, id, {
        httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
        path: "/", maxAge: policy.deviceSeconds,
      });
    }
    source = "browser:" + id;
  }
  return attemptDecision(await getDb(), action, identity, source);
}
export type LoginOutcome = "invalid" | "challenge" | "success" | "delivery-error" | "service-error";
export async function loginOutcome(id: number, outcome: LoginOutcome) {
  const db = await getDb();
  await settleAttempt(db, id, outcome);
}

// Charge the full cost up front. Only completed, server-verified work earns
// a partial refund. A previous success never discounts a failed attempt.
export function settleAttempt(db: DB, id: number, outcome: LoginOutcome) {
  return authWrite(db, async tx => {
    const [event] = await tx.update(authAudit).set({ outcome })
      .where(and(eq(authAudit.id, id), eq(authAudit.outcome, "allowed"))).returning();
    if (!event || (outcome !== "success" && outcome !== "challenge") || event.action.endsWith("mail")) return;
    const [previous] = await tx.select({ id: authAudit.id }).from(authAudit).where(and(
      eq(authAudit.network, event.network), eq(authAudit.subject, event.subject),
      eq(authAudit.outcome, "success"), lt(authAudit.id, id),
      gt(authAudit.time, event.time - policy.trustWindow),
    )).limit(1);
    const credit = 1 - (previous && outcome === "success" ? policy.trustedWeight : policy.firstSuccessWeight);
    const keys = [event.action + ":" + event.subject, "net:" + event.network];
    await tx.update(buckets).set({
      hits: sql`case when ${buckets.hits} >= ${credit} then ${buckets.hits} - ${credit} else 0 end`,
      strikes: sql`case when ${buckets.key} = ${keys[0]} and ${buckets.strikes}>0 then ${buckets.strikes}-1 else ${buckets.strikes} end`,
    }).where(and(inArray(buckets.key, keys), lte(buckets.started, event.time), eq(buckets.until, 0)));
  });
}
