"use server";
import { messages } from "@/lib/messages";
import { authPolicy } from "@/lib/server-policy";

import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { requestCode, deliveryError } from "@/lib/mail";
import { confirmCode } from "@/lib/recovery";
import { createAuth, publishSession } from "@/lib/auth";
import { allowAttempt, loginOutcome } from "@/lib/auth-limit";
import { breachError, newPasswordError } from "@/lib/password";
import { findUser } from "@/lib/users";

import { emailPattern } from "@/lib/email";

export async function validateSignup(data: FormData) {
  const name = data.get("username");
  const address = data.get("email");
  const username = typeof name === "string" ? name.trim() : "";
  const email = typeof address === "string" ? address.trim() : "";
  const password = data.get("password");
  const errors: { username?: string; email?: string; password?: string } = {};

  if (!username) {
    errors.username = "Enter a username.";
  } else if (Array.from(username).length < authPolicy.minUsername) {
    errors.username = `Use at least ${authPolicy.minUsername} characters.`;
  }

  if (username.includes("@")) errors.username = "Usernames cannot contain @.";
  if (Array.from(username).length > authPolicy.maxIdentity)
    errors.username = `Use at most ${authPolicy.maxIdentity} characters.`;

  if (!email) {
    errors.email = "Enter your email.";
  } else if (email.length > authPolicy.maxIdentity) {
    errors.email = `Use at most ${authPolicy.maxIdentity} characters.`;
  } else if (!emailPattern.test(email)) {
    errors.email = "Enter a valid email address.";
  }

  if (typeof password !== "string")
    return { ...errors, password: "Enter a password." };
  const passwordError = newPasswordError(password);
  if (passwordError) errors.password = passwordError;
  if (Object.keys(errors).length) return errors;

  const attempt = await allowAttempt("signup", email);
  if (typeof attempt !== "number") return { email: attempt.retry };
  if (await findUser("username", username))
    return { username: "That username is already taken." };
  const breach = await breachError(password);
  if (breach) return { password: breach };
  const challenge = await requestCode({ email: email.toLowerCase(), username, password });
  if (challenge && typeof challenge !== "string") return { email: challenge.retry };
  if (!challenge) return { email: deliveryError };
  return { challenge };
}

export async function finishSignup(data: FormData) {
  const read = (key: string) => String(data.get(key) ?? "");
  const input = {
    username: read("username").trim(),
    email: read("email").trim().toLowerCase(),
    password: read("password"),
  };
  const attempt = await allowAttempt("verify", input.email);
  if (typeof attempt !== "number") return { code: attempt.retry };
  const requestHeaders = await headers();
  const invalid = { code: "Invalid or expired code." };
  try {
    const ok = await confirmCode(
      await getDb(),
      input,
      read("challenge"),
      read("code"),
      async (tx) => {
        const auth = await createAuth(tx);
        const signup = await auth.api.signUpEmail({
          headers: requestHeaders, returnHeaders: true,
          body: {
            name: input.username,
            email: input.email,
            password: input.password,
          },
        });
        publishSession(tx, signup.headers);
        if (!signup.response.token) throw new Error("Signup failed");
        await tx
          .update(users)
          .set({ emailVerified: true })
          .where(eq(users.id, Number(signup.response.user.id)));
      },
    );
    if (!ok) return invalid;
  } catch (error) {
    unstable_rethrow(error);
    return { code: messages.account };
  }
  await loginOutcome(attempt, "success");
  redirect("/");
}
