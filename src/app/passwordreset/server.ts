"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { resetTarget, redeem } from "@/lib/recovery";
import { newPasswordError, breachError } from "@/lib/password";
import { allowAttempt, retryMessage } from "@/lib/auth-limit";
export async function resetPassword(token: string, data: FormData) {
  const db = await getDb();
  const user = await resetTarget(db, token);
  if (!user) redirect("/");
  if (!allowAttempt("reset", String(user))) return { password: retryMessage };
  const password = String(data.get("password") ?? "");
  const error = newPasswordError(password);
  if (error) return { password: error };
  if (password !== data.get("confirm"))
    return { confirm: "Passwords must match." };
  const breach = await breachError(password);
  if (breach) return { password: breach };
  if (!(await redeem(db, token, password))) redirect("/");
  return {};
}
