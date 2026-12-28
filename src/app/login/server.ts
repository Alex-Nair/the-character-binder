"use server";
import { authPolicy } from "@/lib/server-policy";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { allowAttempt, loginOutcome } from "@/lib/auth-limit";
import { deliveryError, requestCode } from "@/lib/mail";
import { completeLogin, loginState } from "@/lib/factors";
import { hashPassword, passwordFits, verifyPassword } from "@/lib/password";
import { findUser } from "@/lib/users";

export async function validateLogin(data: FormData) {
  const identifier = String(data.get("username") ?? "").trim();
  const password = data.get("password");
  if (!identifier) return { username: "Enter your username or email." };
  if (typeof password !== "string" || !password.trim()) return { password: "Enter your password." };
  const user = identifier.length <= authPolicy.maxIdentity * 2
    ? await findUser(identifier.includes("@") ? "email" : "username", identifier) : null;
  const attempt = await allowAttempt("login", user?.email ?? identifier);
  if (typeof attempt !== "number") return { username: attempt.retry };
  const db = await getDb();
  const state = user && await loginState(db, user.email);
  const invalid = { username: "Invalid input credentials." };
  if (!state || !passwordFits(password)) {
    if (!state && passwordFits(password)) await hashPassword(password);
    await loginOutcome(attempt, "invalid");
    return invalid;
  }
  if (state.purpose) {
    if (!await verifyPassword({ password, hash: state.binding })) {
      await loginOutcome(attempt, "invalid");
      return invalid;
    }
    const challenge = await requestCode(state);
    if (challenge && typeof challenge !== "string") return { username: challenge.retry };
    await loginOutcome(attempt, challenge ? "challenge" : "delivery-error");
    return challenge ? { challenge, email: state.email } : { username: deliveryError };
  }
  try {
    await completeLogin(db, state, password, await headers());
  } catch {
    await loginOutcome(attempt, "invalid");
    return invalid;
  }
  await loginOutcome(attempt, "success");
  redirect("/");
}

export async function finishLogin(data: FormData) {
  const email = String(data.get("email") ?? "").toLowerCase();
  const attempt = await allowAttempt("verify", email);
  if (typeof attempt !== "number") return { code: attempt.retry };
  const db = await getDb();
  const state = await loginState(db, email);
  const password = String(data.get("password") ?? "");
  let ok = false;
  try {
    if (state?.purpose && passwordFits(password))
      ok = await completeLogin(db, state, password, await headers(), {
        token: String(data.get("challenge")), code: String(data.get("code")),
      });
  } catch {
    ok = false;
  }
  await loginOutcome(attempt, ok ? "success" : "invalid");
  if (!ok) return { code: "Invalid or expired code. Try again or restart login." };
  redirect("/");
}
