"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { BCRYPT_MAX_BYTES, passwordFits } from "@/lib/password";
import { findUser } from "@/lib/users";

const emailPattern = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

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

  if (!email) {
    errors.email = "Enter your email.";
  } else if (!emailPattern.test(email)) {
    errors.email = "Enter a valid email address.";
  }

  if (typeof password !== "string" || !password.trim()) {
    errors.password = "Enter a password.";
  } else {
    const missing = [];
    if (Array.from(password).length < 8) missing.push("at least 8 characters");
    if (!/\p{Ll}/u.test(password)) missing.push("a lowercase letter");
    if (!/\p{Lu}/u.test(password)) missing.push("an uppercase letter");
    if (!/\p{Nd}/u.test(password)) missing.push("a number");
    if (!/[\p{P}\p{S}]/u.test(password)) missing.push("a symbol");
    if (missing.length) {
      errors.password = "Include " + new Intl.ListFormat("en").format(missing) + ".";
    }
  }

  if (typeof password !== "string") return errors;
  if (!passwordFits(password)) {
    errors.password = `Use at most ${BCRYPT_MAX_BYTES} bytes for your password.`;
  }
  if (Object.keys(errors).length) return errors;

  async function checkDuplicates() {
    if (await findUser("username", username)) errors.username = "That username is already taken.";
    if (await findUser("email", email)) errors.email = "That email is already registered.";
    return Object.keys(errors).length > 0;
  }

  if (await checkDuplicates()) return errors;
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
