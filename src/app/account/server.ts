"use server";

import { and, eq, exists } from "drizzle-orm";
import { headers } from "next/headers";
import { rotatePassword, verifiedCredential } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { accounts, users } from "@/db/schema";
import { getSession } from "@/lib/account";
import { allowAttempt, retryMessage } from "@/lib/auth-limit";
import { emailPattern } from "@/lib/email";
import { logout } from "@/lib/logout";
import { breachError, newPasswordError } from "@/lib/password";
import { findUser } from "@/lib/users";

export type Operation = "username" | "email" | "password" | "delete";
export type Errors = Partial<Record<"username" | "email" | "current" | "password" | "form", string>>;

export async function changeAccount(operation: Operation, data: FormData): Promise<Errors> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!allowAttempt("account", String(session.user.id))) return { form: retryMessage };
  const id = Number(session.user.id);
  const db = await getDb();
  const read = (key: string) => {
    const value = data.get(key);
    return typeof value === "string" ? value : "";
  };
  const errors: Errors = {};
  const stale = { form: "Account details changed. Refresh and try again." };
  const current = read("current");
  let hash: string | null = null;
  if (operation === "email" || operation === "password" || operation === "delete") {
    hash = await verifiedCredential(db, id, current);
    if (!hash) return { current: "Incorrect password." };
  }
  const unchanged = hash ? exists(db.select({ id: accounts.id }).from(accounts).where(and(
    eq(accounts.userId, id), eq(accounts.providerId, "credential"), eq(accounts.password, hash),
  ))) : undefined;

  if (operation === "username" || operation === "email") {
    const isName = operation === "username";
    if (!isName && session.user.emailVerified) {
      return { email: "Changing a verified email requires email confirmation, which is not configured." };
    }
    const value = read(operation).trim();
    if (Array.from(value).length > 100) return { [operation]: "Use at most 100 characters." };
    const old = isName ? session.user.name : session.user.email;
    const taken = { [operation]: isName ? "That username is already taken." : "That email is already registered." };
    if (isName && Array.from(value).length < 3) return { username: "Use at least 3 characters." };
    if (isName && value.includes("@")) return { username: "Usernames cannot contain @." };
    if (!isName && !emailPattern.test(value)) return { email: "Enter a valid email address." };
    if (value.toLowerCase() === old.toLowerCase()) {
      return { [operation]: "Choose a different " + operation + "." };
    }
    if (await findUser(operation, value)) return taken;
    try {
      const rows = await db.update(users)
        .set(isName ? { username: value } : { email: value.toLowerCase(), emailVerified: false })
        .where(and(eq(users.id, id), eq(users[operation], old),
          unchanged, isName ? undefined : eq(users.emailVerified, false))).returning({ id: users.id });
      if (!rows.length) return stale;
    } catch (error) {
      if (await findUser(operation, value)) return taken;
      throw error;
    }
  } else if (operation === "password" || operation === "delete") {
    if (operation === "delete") {
      if (read("username") !== session.user.name) errors.username = "Enter your exact username.";
    } else {
      const password = read("password");
      if (password === current) errors.password = "Choose a different password.";
      else {
        const error = newPasswordError(password);
        if (error) errors.password = error;
      }
    }
    if (!hash || Object.keys(errors).length) return errors;

    // Match the verified hash again at write time in case another session changed it.
    if (operation === "delete") {
      const deleted = await db.delete(users).where(and(
        eq(users.id, id), eq(users.username, session.user.name),
        unchanged,
      )).returning({ id: users.id });
      if (!deleted.length) return stale;
      return logout();
    }
    const password = read("password");
    const breach = await breachError(password);
    if (breach) return { password: breach };
    const changed = await rotatePassword(db, await headers(), id, hash, current, password);
    if (!changed) return stale;
  } else {
    return { form: "Invalid operation." };
  }
  revalidatePath("/", "layout");
  return {};
}

