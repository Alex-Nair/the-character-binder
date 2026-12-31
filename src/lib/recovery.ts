import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { and, eq, exists, gt, lt, lte, or, sql } from "drizzle-orm";
import { authWrite, lockUser, type DB, type Tx } from "@/db/auth-storage";
import {
  users,
  accounts,
  sessions,
  emailChallenges as codes,
  passwordResets as resets,
} from "@/db/schema";
import { hashPassword } from "./password";


import { authPolicy } from "./server-policy";
const ttl = authPolicy.ttl;

export async function cleanChallenges(tx: Tx) {
  const now = Date.now();
  await tx.delete(codes).where(or(lte(codes.expires, now), gt(codes.attempts, authPolicy.codeAttempts - 1)));
  await tx.delete(resets).where(lte(resets.expires, now));
}
// A failed send can race a resend. Retire only the token that failed.
export function discardChallenge(db: DB, kind: "code" | "reset", token: string) {
  return authWrite(db, async tx => {
    if (kind === "code") await tx.delete(codes).where(eq(codes.token, digest(token)));
    else await tx.delete(resets).where(eq(resets.token, digest(token)));
  });
}

export const newToken = () => randomBytes(32).toString("base64url");
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
function mac(...values: unknown[]) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("Missing authentication secret");
  return createHmac("sha256", secret)
    .update(JSON.stringify(values))
    .digest("hex");
}
export type Challenge =
  | { email: string; username: string; password: string; userId?: never }
  | { email: string; userId: number; sessionId: string; oldEmail: string; purpose?: "enable" | "disable" | "login" | "legacy"; binding?: string };
function proof(token: string, code: string, input: Challenge) {
  return input.userId === undefined
    ? mac("signup", token, code, input.email, input.username, input.password)
    : mac(
        input.purpose ?? "change", input.binding,
        token,
        code,
        input.email,
        input.userId,
        input.sessionId,
        input.oldEmail,
      );
}
const recipient = (email: string) => mac("recipient", email.toLowerCase());
export async function invalidate(tx: Tx, userId: number, email: string) {
  await tx.delete(codes).where(or(eq(codes.userId, userId), eq(codes.emailKey, recipient(email))));
  await tx.delete(resets).where(eq(resets.userId, userId));
}
export function issueCode(db: DB, input: Challenge, token: string) {
  return authWrite(db, tx => createCode(tx, input, token));
}
async function createCode(db: Tx, input: Challenge, token: string) {
  if (input.userId !== undefined && !await lockUser(db, input.userId)) return;
  await db.execute(sql`select pg_advisory_xact_lock(742014,hashtext(lower(${input.email} collate "pg_c_utf8")))`);
  const [exists] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email} collate "pg_c_utf8") = lower(${input.email} collate "pg_c_utf8")`);
  // A signup for an existing address must never cancel its owner's login code.
  if (input.userId !== undefined && input.purpose) {
    if (exists?.id !== input.userId) return;
  } else if (exists) return;
  const emailKey = recipient(input.email);
  await db.delete(codes).where(or(eq(codes.emailKey, emailKey),
    input.userId === undefined ? undefined : eq(codes.userId, input.userId)));
  const code = randomInt(1000000).toString().padStart(6, "0");
  await db
    .insert(codes)
    .values({
      token: digest(token),
      emailKey,
      proof: proof(token, code, input),
      userId: input.userId,
      expires: Date.now() + ttl,
    });
  return code;
}

// Count an attempt and consume a valid proof in the same transaction as the change.
export async function confirmCode(
  db: DB,
  input: Challenge,
  token: string,
  code: string,
  commit: (tx: Tx) => Promise<void>,
) {
  if (typeof token !== "string" || typeof code !== "string" || !/^[\w-]{43}$/.test(token)) return false;
  return authWrite(db,
    async (tx) => {
      if (input.userId !== undefined && !await lockUser(tx, input.userId)) return false;
      const [row] = await tx
        .update(codes)
        .set({ attempts: sql`${codes.attempts}+1` })
        .where(
          and(
            eq(codes.token, digest(token)),
            gt(codes.expires, Date.now()),
            lt(codes.attempts, authPolicy.codeAttempts),
          ),
        )
        .returning();
      if (
        !row ||
        !/^\d{6}$/.test(code) ||
        !timingSafeEqual(
          Buffer.from(row.proof),
          Buffer.from(proof(token, code, input)),
        )
      ) {
        if (row && row.attempts >= authPolicy.codeAttempts) await tx.delete(codes).where(eq(codes.id, row.id));
        return false;
      }
      if (row.expires <= Date.now()) return false;
      if (input.userId !== undefined) await invalidate(tx, input.userId, input.email);
      else await tx.delete(codes).where(eq(codes.id, row.id));
      await commit(tx);
      return true;
    },

  );
}

export async function changeEmail(
  db: DB,
  input: Extract<Challenge, { userId: number }>,
  token: string,
  code: string,
) {
  return confirmCode(db, input, token, code, async (tx) => {
    const [changed] = await tx
      .update(users)
      .set({ email: input.email, emailVerified: true })
      .where(
        and(
          eq(users.id, input.userId),
          eq(users.email, input.oldEmail),
          exists(tx.select({ id: sessions.id }).from(sessions).where(and(
            eq(sessions.id, Number(input.sessionId)), eq(sessions.userId, input.userId),
            gt(sessions.expiresAt, new Date()),
          ))),
        ),
      )
      .returning({ id: users.id });
    if (!changed) throw new Error("Stale session");
    await invalidate(tx, input.userId, input.oldEmail);
  });
}

export function issueReset(db: DB, email: string) {
  return authWrite(db, tx => createReset(tx, email));
}
async function createReset(db: Tx, email: string) {

  const [user] = await db
    .select({ id: users.id, email: users.email, password: accounts.password })
    .from(users)
    .innerJoin(
      accounts,
      and(eq(users.id, accounts.userId), eq(accounts.providerId, "credential")),
    )
    .where(sql`lower(${users.email} collate "pg_c_utf8") = lower(${email} collate "pg_c_utf8")`).for("update", { of: users });
  if (!user?.password) return;
  await db.delete(resets).where(eq(resets.userId, user.id));
  const token = newToken();
  await db
    .insert(resets)
    .values({
      userId: user.id,
      token: digest(token),
      binding: mac("reset", user.email, user.password),
      expires: Date.now() + ttl,
    });
  return token;
}
export async function resetTarget(db: DB | Tx, token: string) {
  if (typeof token !== "string" || !/^[\w-]{43}$/.test(token)) return null;
  const [row] = await db
    .select({
      id: resets.userId,
      binding: resets.binding,
      email: users.email,
      password: accounts.password,
    })
    .from(resets)
    .innerJoin(users, eq(users.id, resets.userId))
    .innerJoin(
      accounts,
      and(eq(users.id, accounts.userId), eq(accounts.providerId, "credential")),
    )
    .where(
      and(eq(resets.token, digest(token)), gt(resets.expires, Date.now())),
    );
  return row?.password && row.binding === mac("reset", row.email, row.password)
    ? row.id
    : null;
}
export async function redeem(db: DB, token: string, password: string) {
  const hash = await hashPassword(password);
  return authWrite(db,
    async (tx) => {

      const id = await resetTarget(tx, token);
      if (!id || !await lockUser(tx, id) || await resetTarget(tx, token) !== id) return false;
      const [claimed] = await tx.delete(resets).where(and(
        eq(resets.token, digest(token)), gt(resets.expires, Date.now()),
      )).returning();
      if (!claimed || claimed.expires <= Date.now()) return false;
      const [owner] = await tx.select({ email: users.email }).from(users).where(eq(users.id, id));
      await tx
        .update(accounts)
        .set({ password: hash })
        .where(
          and(eq(accounts.userId, id), eq(accounts.providerId, "credential")),
        );
      await invalidate(tx, id, owner.email);
      await tx.delete(sessions).where(eq(sessions.userId, id));
      return true;
    },

  );
}
