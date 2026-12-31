import { invalidate } from "./recovery";
import { parseSetCookieHeader, toCookieOptions } from "better-auth/cookies";
import { cookies } from "next/headers";
import { authWrite, afterCommit, lockUser } from "@/db/auth-storage";
import { betterAuth } from "better-auth";
import { and, eq } from "drizzle-orm";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "@/db";
import { accounts, emailFactors, sessions, users, verifications } from "@/db/schema";
import { hashPassword, verifyPassword, minPassword, maxPassword } from "./password";

type Database = Awaited<ReturnType<typeof getDb>>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export async function createAuth(db: Database | Transaction, confirmedLoginId?: number) {
  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "pg",
      transaction: true,
      schema: { user: users, session: sessions, account: accounts, verification: verifications },
    }),
    advanced: { database: { generateId: "serial" } },
    // Also guard direct Better Auth password sign-ins. Only the transaction
    // that consumed the email proof can authorize a two-step login.
    databaseHooks: {
      session: {
        create: {
          async before(session, context) {
            if (context?.path !== "/sign-in/email") return;
            const id = Number(session.userId);
            const [policy] = await db.select({
              verified: users.emailVerified, factor: emailFactors.userId,
            }).from(users).leftJoin(emailFactors, eq(emailFactors.userId, users.id))
              .where(eq(users.id, id));
            if (!policy?.verified || (policy.factor && confirmedLoginId !== id)) return false;
          },
        },
      },
    },
    user: { fields: { name: "username" } },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: minPassword,
      // Better Auth measures UTF-16 units. Actions enforce the code point limit.
      maxPasswordLength: maxPassword * 2,
      autoSignIn: true,
      password: { hash: hashPassword, verify: verifyPassword },
    },
    // Session reads always check PostgreSQL, including after account changes.
    session: { disableSessionRefresh: true },
    plugins: "$client" in db ? [nextCookies()] : [],
  });
}

export async function verifiedCredential(db: Database, id: number, password: string) {
  if (!password) return null;
  const [credential] = await db.select({ hash: accounts.password }).from(accounts)
    .where(and(eq(accounts.userId, id), eq(accounts.providerId, "credential")));
  const hash = credential?.hash;
  return hash && await verifyPassword({ password, hash }) ? hash : null;
}

// Keep the verified credential check and Better Auth's session rotation in one
// PostgreSQL transaction. A stale request must not overwrite a newer credential.
export function rotatePassword(db: Database, headers: Headers, userId: number,
  verifiedHash: string, currentPassword: string, newPassword: string) {
  return authWrite(db, async tx => {
    if (!await lockUser(tx, userId)) return false;
    const [credential] = await tx.select({ id: accounts.id }).from(accounts).where(and(
      eq(accounts.userId, userId), eq(accounts.providerId, "credential"),
      eq(accounts.password, verifiedHash),
    ));
    if (!credential) return false;
    const { api } = await createAuth(tx);
    const session = await api.getSession({ headers });
    if (!session || Number(session.user.id) !== userId) return false;
    const result = await api.changePassword({
      headers, returnHeaders: true,
      body: { currentPassword, newPassword, revokeOtherSessions: true },
    });
    if (!result.response.token) throw new Error("Session replacement failed");
    await invalidate(tx, userId, session.user.email);
    publishSession(tx, result.headers);
    return result.headers;
  });
}
let auth: ReturnType<typeof createAuth> | undefined;
export function getAuth() {
  return auth ??= getDb().then(createAuth).catch(error => {
    auth = undefined;
    throw error;
  });
}

export function publishSession(tx: Transaction, headers: Headers) {
  afterCommit(tx, async () => {
    let jar;
    try { jar = await cookies(); } catch (error) {
      if (error instanceof Error && error.message.includes("outside a request scope")) return;
      throw error;
    }
    for (const line of headers.getSetCookie()) {
      parseSetCookieHeader(line).forEach((value, key) => {
        jar.set(key, value.value, toCookieOptions(value));
      });
    }
  });
}
