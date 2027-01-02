"use server";
import { messages } from "@/lib/messages";
import { validId } from "@/db/id";
import { authWrite, lockUser } from "@/db/auth-storage";
import { authPolicy } from "@/lib/server-policy";

import { and, eq, exists, gt } from "drizzle-orm";
import { headers } from "next/headers";
import { rotatePassword, verifiedCredential } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { getDb } from "@/db";
import { accounts, users, sessions } from "@/db/schema";
import { revokeSession } from "@/lib/account-sessions";
import { getSession } from "@/lib/account";
import { allowAttempt, loginOutcome } from "@/lib/auth-limit";
import { emailPattern } from "@/lib/email";
import { logout } from "@/lib/logout";
import { breachError, newPasswordError } from "@/lib/password";
import { changeFactor, factorEnabled } from "@/lib/factors";
import { deliveryError, notifyChange, requestCode } from "@/lib/mail";
import { changeEmail } from "@/lib/recovery";
import { findUser } from "@/lib/users";

export async function endSession(target: number) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!validId(target)) return;
  const attempt = await allowAttempt("account", String(session.user.id));
  if (typeof attempt !== "number") return attempt.retry;
  const revoked = await revokeSession(await getDb(), Number(session.user.id), Number(session.session.id), target);
  await loginOutcome(attempt, revoked ? "success" : "invalid");
  revalidatePath("/account");
}

export type Operation = "username" | "email" | "password" | "delete" | "enable" | "disable";
export type Errors = Partial<
  Record<
    | "username"
    | "email"
    | "current"
    | "password"
    | "notice"
    | "form"
    | "challenge"
    | "code",
    string
  >
>;

export async function changeAccount(
  operation: Operation,
  data: FormData,
): Promise<Errors> {
  const session = await getSession();
  if (!session) redirect("/login");
  const attempt = await allowAttempt("account", String(session.user.id));
  if (typeof attempt !== "number")
    return { form: attempt.retry };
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
  if (
    operation === "enable" || operation === "disable" ||
    operation === "email" ||
    operation === "password" ||
    operation === "delete"
  ) {
    hash = await verifiedCredential(db, id, current);
    if (!hash) return { current: "Incorrect password." };
  }
  if (operation === "enable" || operation === "disable") {
    if (await factorEnabled(db, id) === (operation === "enable")) return stale;
    const challenge = await requestCode({
      userId: id, sessionId: String(session.session.id), purpose: operation,
      oldEmail: session.user.email, email: session.user.email,
    });
    if (challenge && typeof challenge !== "string") return { form: challenge.retry };
    await loginOutcome(attempt, challenge ? "challenge" : "delivery-error");
    return challenge ? { challenge } : { form: deliveryError };
  }
  const active = exists(db.select({ id: sessions.id }).from(sessions).where(and(
    eq(sessions.id, Number(session.session.id)), eq(sessions.userId, id), gt(sessions.expiresAt, new Date()),
  )));
  const unchanged = hash
    ? exists(
        db
          .select({ id: accounts.id })
          .from(accounts)
          .where(
            and(
              eq(accounts.userId, id),
              eq(accounts.providerId, "credential"),
              eq(accounts.password, hash),
            ),
          ),
      )
    : undefined;

  if (operation === "username" || operation === "email") {
    const isName = operation === "username";

    const value = read(operation).trim();
    if (Array.from(value).length > authPolicy.maxIdentity)
      return { [operation]: `Use at most ${authPolicy.maxIdentity} characters.` };
    const old = isName ? session.user.name : session.user.email;
    const taken = { username: "That username is already taken." };
    if (isName && Array.from(value).length < authPolicy.minUsername)
      return { username: `Use at least ${authPolicy.minUsername} characters.` };
    if (isName && value.includes("@"))
      return { username: "Usernames cannot contain @." };
    if (!isName && !emailPattern.test(value))
      return { email: "Enter a valid email address." };
    if (value.toLowerCase() === old.toLowerCase()) {
      return { [operation]: "Choose a different " + operation + "." };
    }
    if (!isName) {
      const challenge = await requestCode({
          userId: id,
          sessionId: String(session.session.id),
          oldEmail: session.user.email,
          email: value.toLowerCase(),
        });
      if (challenge && typeof challenge !== "string") return { form: challenge.retry };
      await loginOutcome(attempt, challenge ? "challenge" : "delivery-error");
      return challenge ? { challenge } : { form: deliveryError };
    }
    if (await findUser(operation, value)) return taken;
    try {
      const rows = await authWrite(db, async tx => {
        if (!await lockUser(tx,id)) return [];
        return tx.update(users)
        .set({ username: value })
        .where(and(eq(users.id, id), eq(users[operation], old), active, unchanged))
        .returning({ id: users.id });
      });
      if (!rows.length) return stale;
    } catch (error) {
      if (await findUser(operation, value)) return taken;
      throw error;
    }
  } else if (operation === "password" || operation === "delete") {
    if (operation === "delete") {
      if (read("username") !== session.user.name)
        errors.username = "Enter your exact username.";
    } else {
      const password = read("password");
      if (password === current)
        errors.password = "Choose a different password.";
      else {
        const error = newPasswordError(password);
        if (error) errors.password = error;
      }
    }
    if (!hash || Object.keys(errors).length) return errors;

    // Match the verified hash again at write time in case another session changed it.
    if (operation === "delete") {
      const deleted = await authWrite(db, async tx => {
        if (!await lockUser(tx,id)) return [];
        return tx.delete(users)
        .where(
          and(
            eq(users.id, id),
            eq(users.username, session.user.name),
            active, unchanged,
          ),
        )
        .returning({ id: users.id });
      });
      if (!deleted.length) return stale;
      await loginOutcome(attempt, "success");
      return logout();
    }
    const password = read("password");
    const breach = await breachError(password);
    if (breach) return { password: breach };
    const changed = await rotatePassword(
      db,
      await headers(),
      id,
      hash,
      current,
      password,
    );
    if (!changed) return stale;
  } else {
    return { form: "Invalid operation." };
  }
  revalidatePath("/", "layout");
  await loginOutcome(attempt, "success");
  if (!await notifyChange(session.user.email, operation === "password" ? "password" : "username"))
    return { notice: "Change saved, but we could not send the notification email." };
  return {};
}

export async function finishEmail(data: FormData): Promise<Errors> {
  const session = await getSession();
  if (!session) redirect("/login");
  const attempt = await allowAttempt("verify", String(session.user.id));
  if (typeof attempt !== "number") return { code: attempt.retry };
  const invalid = { code: "Invalid or expired code." };
  try {
    const purpose = data.get("purpose");
    const ok = purpose === "enable" || purpose === "disable"
      ? await changeFactor(await getDb(), {
          userId: Number(session.user.id), sessionId: String(session.session.id),
          oldEmail: session.user.email, email: session.user.email, purpose,
        }, String(data.get("challenge")), String(data.get("code")))
      : await changeEmail(
      await getDb(),
      {
        userId: Number(session.user.id),
        sessionId: String(session.session.id),
        oldEmail: session.user.email,
        email: String(data.get("email")).trim().toLowerCase(),
      },
      String(data.get("challenge")),
      String(data.get("code")),
    );
    if (!ok) return invalid;
  } catch (error) {
    unstable_rethrow(error);
    return { code: messages.account };
  }
  revalidatePath("/", "layout");
  const change = data.has("purpose") ? "email verification setting" : "email address";
  await loginOutcome(attempt, "success");
  if (!await notifyChange(session.user.email, change))
    return { notice: "Change saved, but the notification email could not be sent." };
  return {};
}
