"use server";
import { APIError } from "better-auth/api";
import { authPolicy } from "@/lib/server-policy";
import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { getDb } from "@/db";
import { allowAttempt, loginOutcome, type LoginOutcome } from "@/lib/auth-limit";
import { deliveryError, requestCode } from "@/lib/mail";
import { completeLogin, loginState } from "@/lib/factors";
import { hashPassword, passwordFits, verifyPassword } from "@/lib/password";
import { findUser } from "@/lib/users";

const unavailable = "We couldn't confirm your login. Check whether you're signed in before trying again.";
const invalid = { username: "Invalid input credentials." };

// Admission already charged the attempt. A failed audit update must neither
// issue another session nor turn a committed sign-in into a rejected login.
async function record(id: number, outcome: LoginOutcome) {
  try {
    await loginOutcome(id, outcome);
  } catch (error) {
    unstable_rethrow(error);
    console.error("Login audit update unavailable.");
  }
}

export async function validateLogin(data: FormData) {
  const identifier = String(data.get("username") ?? "").trim();
  const password = data.get("password");
  if (!identifier) return { username: "Enter your username or email." };
  if (typeof password !== "string" || !password.trim()) return { password: "Enter your password." };
  let id: number | undefined;
  try {
    const user = identifier.length <= authPolicy.maxIdentity * 2
      ? await findUser(identifier.includes("@") ? "email" : "username", identifier) : null;
    const attempt = await allowAttempt("login", user?.email ?? identifier);
    if (typeof attempt !== "number") return { username: attempt.retry };
    id = attempt;
    const db = await getDb();
    const state = user && await loginState(db, user.email);
    if (!state || !passwordFits(password)) {
      if (!state && passwordFits(password)) await hashPassword(password);
      await record(id, "invalid");
      return invalid;
    }
    if (state.purpose) {
      if (!await verifyPassword({ password, hash: state.binding })) {
        await record(id, "invalid");
        return invalid;
      }
      const challenge = await requestCode(state);
      if (challenge && typeof challenge !== "string") return { username: challenge.retry };
      await record(id, challenge ? "challenge" : "delivery-error");
      return challenge ? { challenge, email: state.email } : { username: deliveryError };
    }
    if (!await completeLogin(db, state, password, await headers())) {
      await record(id, "invalid");
      return invalid;
    }
  } catch (error) {
    unstable_rethrow(error);
    if (id !== undefined && error instanceof APIError && error.statusCode === 401 &&
        error.body?.code === "INVALID_EMAIL_OR_PASSWORD") {
      await record(id, "invalid");
      return invalid;
    }
    if (id !== undefined) await record(id, "service-error");
    return { username: unavailable };
  }
  await record(id, "success");
  redirect("/");
}

export async function finishLogin(data: FormData) {
  const email = String(data.get("email") ?? "").toLowerCase();
  let id: number | undefined;
  try {
    const attempt = await allowAttempt("verify", email);
    if (typeof attempt !== "number") return { code: attempt.retry };
    id = attempt;
    const db = await getDb();
    const state = await loginState(db, email);
    const password = String(data.get("password") ?? "");
    const ok = state?.purpose && passwordFits(password) &&
      await completeLogin(db, state, password, await headers(), {
        token: String(data.get("challenge")), code: String(data.get("code")),
      });
    if (!ok) {
      await record(id, "invalid");
      return { code: "Invalid or expired code. Try again or restart login." };
    }
  } catch (error) {
    unstable_rethrow(error);
    if (id !== undefined) await record(id, "service-error");
    return { code: unavailable };
  }
  await record(id, "success");
  redirect("/");
}
