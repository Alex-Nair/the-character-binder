"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { getAuth } from "@/lib/auth";
import { allowAttempt, retryMessage } from "@/lib/auth-limit";
import { hashPassword, passwordFits } from "@/lib/password";
import { findUser } from "@/lib/users";

export async function validateLogin(data: FormData) {
  const input = data.get("username");
  const identifier = typeof input === "string" ? input.trim() : "";
  const password = data.get("password");
  const errors: { username?: string; password?: string } = {};
  if (!identifier) errors.username = "Enter your username or email.";
  if (typeof password !== "string" || !password.trim()) {
    errors.password = "Enter your password.";
    return errors;
  }
  if (!identifier) return errors;

  const invalid = { username: "Invalid input credentials." };
  if (!passwordFits(password)) return invalid;
  const user = await findUser(identifier.includes("@") ? "email" : "username", identifier);
  if (!allowAttempt("login", user?.email ?? identifier)) return { username: retryMessage };
  // Run the same bcrypt work for unknown users without selecting a fallback account.
  if (!user) {
    await hashPassword(password);
    return invalid;
  }
  const auth = await getAuth();
  try {
    await auth.api.signInEmail({
      headers: await headers(),
      body: { email: user.email, password },
    });
  } catch (error) {
    if (error instanceof APIError && error.statusCode === 401) return invalid;
    throw error;
  }
  redirect("/");
}
