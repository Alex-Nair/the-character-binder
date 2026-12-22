import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "@/db";
import { accounts, sessions, users, verifications } from "@/db/schema";
import { hashPassword, verifyPassword } from "./password";

export async function createAuth(db: Awaited<ReturnType<typeof getDb>>) {
  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "sqlite",
      transaction: true,
      schema: { user: users, session: sessions, account: accounts, verification: verifications },
    }),
    advanced: { database: { generateId: "serial" } },
    user: { fields: { name: "username" } },
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      password: { hash: hashPassword, verify: verifyPassword },
    },
    // Session reads always check SQLite, including after account changes.
    session: { disableSessionRefresh: true },
    plugins: [nextCookies()],
  });
}

let auth: ReturnType<typeof createAuth> | undefined;
export function getAuth() {
  return auth ??= getDb().then(createAuth).catch(error => {
    auth = undefined;
    throw error;
  });
}
