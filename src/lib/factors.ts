import { and, eq, gt, ne } from "drizzle-orm";
import { accounts, emailFactors, sessions, users } from "@/db/schema";
import type { DB, Tx } from "@/db/auth-storage";
import { authWrite, lockUser } from "@/db/auth-storage";
import { createAuth, publishSession } from "./auth";
import { confirmCode, type Challenge } from "./recovery";

export async function factorEnabled(db: DB | Tx, id: number) {
  const [factor] = await db.select().from(emailFactors).where(eq(emailFactors.userId, id));
  return !!factor;
}

export type FactorChange = Extract<Challenge, { userId: number }> & { purpose: "enable" | "disable" };
export function changeFactor(db: DB, input: FactorChange, token: string, code: string) {
  return confirmCode(db, input, token, code, async tx => {
    const id = input.userId;
    const [active] = await tx.select({ id: users.id }).from(users)
      .innerJoin(sessions, eq(sessions.userId, users.id))
      .where(and(eq(users.id, id), eq(users.email, input.email),
        eq(sessions.id, Number(input.sessionId)), gt(sessions.expiresAt, new Date())));
    const enable = input.purpose === "enable";
    if (!active || await factorEnabled(tx, id) === enable) throw new Error("Stale verification");
    await tx.update(users).set({ emailVerified: true }).where(eq(users.id, id));
    if (enable) await tx.insert(emailFactors).values({ userId: id });
    else await tx.delete(emailFactors).where(eq(emailFactors.userId, id));
    await tx.delete(sessions).where(and(eq(sessions.userId, id), ne(sessions.id, Number(input.sessionId))));
  });
}

// Bind the second step to the exact credential and policy that passed the first.
export async function loginState(db: DB | Tx, email: string) {
  const [user] = await db.select({
    id: users.id, email: users.email, verified: users.emailVerified,
    hash: accounts.password, factor: emailFactors.userId,
  }).from(users).innerJoin(accounts, and(eq(accounts.userId, users.id), eq(accounts.providerId, "credential")))
    .leftJoin(emailFactors, eq(emailFactors.userId, users.id)).where(eq(users.email, email));
  if (!user?.hash) return null;
  const purpose = user.factor ? "login" : !user.verified ? "legacy" : undefined;
  return {
    userId: user.id, email, oldEmail: email, sessionId: "", binding: user.hash, purpose,
  } as const;
}
type Login = NonNullable<Awaited<ReturnType<typeof loginState>>>;

export async function completeLogin(db: DB, input: Login, password: string, headers: Headers,
  challenge?: { token: string; code: string }) {
  const commit = async (tx: Tx) => {
    if (!await lockUser(tx, input.userId)) throw new Error("Login changed");
    const live = await loginState(tx, input.email);
    if (!live || live.userId !== input.userId || live.purpose !== input.purpose || live.binding !== input.binding)
      throw new Error("Login changed");
    if (live.purpose === "legacy")
      await tx.update(users).set({ emailVerified: true }).where(eq(users.id, live.userId));
    const auth = await createAuth(tx, live.purpose === "login" ? live.userId : undefined);
    const result = await auth.api.signInEmail({ returnHeaders: true, headers, body: { email: live.email, password } });
    publishSession(tx, result.headers);
  };
  if (input.purpose) {
    if (!challenge) return false;
    return confirmCode(db, input, challenge.token, challenge.code, commit);
  }
  if (challenge) return false;
  await authWrite(db, commit);
  return true;
}
