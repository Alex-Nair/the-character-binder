import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { and, eq, gt, lt, lte, sql } from "drizzle-orm";
import type { getDb } from "@/db";
import {
  users,
  accounts,
  sessions,
  emailChallenges as codes,
  passwordResets as resets,
} from "@/db/schema";
import { hashPassword } from "./password";

type DB = Awaited<ReturnType<typeof getDb>>;
type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
const ttl = 600_000;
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
  | { email: string; userId: number; sessionId: string; oldEmail: string };
function proof(token: string, code: string, input: Challenge) {
  return input.userId === undefined
    ? mac("signup", token, code, input.email, input.username, input.password)
    : mac(
        "change",
        token,
        code,
        input.email,
        input.userId,
        input.sessionId,
        input.oldEmail,
      );
}
export async function issueCode(db: DB, input: Challenge, token: string) {
  await db.delete(codes).where(lte(codes.expires, Date.now()));
  const [exists] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`${users.email} = ${input.email} COLLATE NOCASE`);
  // Keep failed verification work the same even when delivery is suppressed.
  const code = randomInt(1000000).toString().padStart(6, "0");
  await db
    .insert(codes)
    .values({
      token: digest(token),
      proof: exists
        ? randomBytes(32).toString("hex")
        : proof(token, code, input),
      userId: input.userId,
      expires: Date.now() + ttl,
    });
  if (!exists) return code;
}

// Count an attempt and consume a valid proof in the same transaction as the change.
export async function confirmCode(
  db: DB,
  input: Challenge,
  token: string,
  code: string,
  commit: (tx: Tx) => Promise<void>,
) {
  if (!/^[\w-]{43}$/.test(token)) return false;
  return db.transaction(
    async (tx) => {
      const [row] = await tx
        .update(codes)
        .set({ attempts: sql`${codes.attempts}+1` })
        .where(
          and(
            eq(codes.token, digest(token)),
            gt(codes.expires, Date.now()),
            lt(codes.attempts, 3),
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
      )
        return false;
      await tx.delete(codes).where(eq(codes.id, row.id));
      await commit(tx);
      return true;
    },
    { behavior: "immediate" },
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
          sql`exists(select 1 from ${sessions} where ${sessions.id}=${Number(input.sessionId)} and ${sessions.userId}=${input.userId} and ${sessions.expiresAt} > unixepoch())`,
        ),
      )
      .returning({ id: users.id });
    if (!changed) throw new Error("Stale session");
    await tx.delete(resets).where(eq(resets.userId, input.userId));
    await tx.delete(codes).where(eq(codes.userId, input.userId));
  });
}

export async function issueReset(db: DB, email: string) {
  await db.delete(resets).where(lte(resets.expires, Date.now()));
  const [user] = await db
    .select({ id: users.id, email: users.email, password: accounts.password })
    .from(users)
    .innerJoin(
      accounts,
      and(eq(users.id, accounts.userId), eq(accounts.providerId, "credential")),
    )
    .where(sql`${users.email} = ${email} COLLATE NOCASE`);
  if (!user?.password) return;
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
  return db.transaction(
    async (tx) => {
      const id = await resetTarget(tx, token);
      if (!id) return false;
      await tx
        .update(accounts)
        .set({ password: hash })
        .where(
          and(eq(accounts.userId, id), eq(accounts.providerId, "credential")),
        );
      await tx.delete(resets).where(eq(resets.userId, id));
      await tx.delete(codes).where(eq(codes.userId, id));
      await tx.delete(sessions).where(eq(sessions.userId, id));
      return true;
    },
    { behavior: "immediate" },
  );
}
