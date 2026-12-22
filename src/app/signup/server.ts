"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";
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
  if (Array.from(username).length > 100) errors.username = "Use at most 100 characters.";

  if (!email) {
    errors.email = "Enter your email.";
  } else if (email.length > 100) {
    errors.email = "Use at most 100 characters.";
  } else if (!emailPattern.test(email)) {
    errors.email = "Enter a valid email address.";
  }

  if (typeof password !== "string") return { ...errors, password: "Enter a password." };
  const passwordError = newPasswordError(password);
  if (passwordError) errors.password = passwordError;
  if (Object.keys(errors).length) return errors;

  async function checkDuplicates() {
    if (await findUser("username", username)) errors.username = "That username is already taken.";
    if (await findUser("email", email)) errors.email = "That email is already registered.";
    return Object.keys(errors).length > 0;
  }

  if (!allowAttempt("signup", email)) return { email: retryMessage };
  if (await checkDuplicates()) return errors;
  const breach = await breachError(password);
  if (breach) return { password: breach };
  const auth = await getAuth();
  try {
    await auth.api.signUpEmail({
      headers: await headers(),
      body: { name: username, email: email.toLowerCase(), password },
    });
  } catch (error) {
    // A concurrent signup can win between the availability check and insert.
    if (await checkDuplicates()) return errors;
    throw error;
  }
  redirect("/");
}

