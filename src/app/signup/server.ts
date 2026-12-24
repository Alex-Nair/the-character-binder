"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { requestCode } from "@/lib/mail";
import { confirmCode } from "@/lib/recovery";
import { createAuth } from "@/lib/auth";
import { allowAttempt, retryMessage } from "@/lib/auth-limit";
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
  } else if (Array.from(username).length < 3) {
    errors.username = "Use at least 3 characters.";
  }

  if (username.includes("@")) errors.username = "Usernames cannot contain @.";
  if (Array.from(username).length > 100)
    errors.username = "Use at most 100 characters.";

  if (!email) {
    errors.email = "Enter your email.";
  } else if (email.length > 100) {
    errors.email = "Use at most 100 characters.";
  } else if (!emailPattern.test(email)) {
    errors.email = "Enter a valid email address.";
  }

  if (typeof password !== "string")
    return { ...errors, password: "Enter a password." };
  const passwordError = newPasswordError(password);
  if (passwordError) errors.password = passwordError;
  if (Object.keys(errors).length) return errors;

  if (!allowAttempt("signup", email)) return { email: retryMessage };
  if (await findUser("username", username))
    return { username: "That username is already taken." };
  const breach = await breachError(password);
  if (breach) return { password: breach };
  return {
    challenge: requestCode({ email: email.toLowerCase(), username, password }),
  };
}

export async function finishSignup(data: FormData) {
  const read = (key: string) => String(data.get(key) ?? "");
  const input = {
    username: read("username").trim(),
    email: read("email").trim().toLowerCase(),
    password: read("password"),
  };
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
          headers: requestHeaders,
          body: {
            name: input.username,
            email: input.email,
            password: input.password,
          },
        });
        if (!signup.token) throw new Error("Signup failed");
        await tx
          .update(users)
          .set({ emailVerified: true })
          .where(eq(users.id, Number(signup.user.id)));
      },
    );
    if (!ok) return invalid;
  } catch {
    return invalid;
  }
  redirect("/");
}
