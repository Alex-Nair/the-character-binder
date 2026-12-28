"use server";
import { notifyChange } from "@/lib/mail";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { authWrite } from "@/db/auth-storage";
import { resetTarget, redeem, cleanChallenges } from "@/lib/recovery";
import { newPasswordError, breachError } from "@/lib/password";
import { allowAttempt, loginOutcome } from "@/lib/auth-limit";
export async function resetPassword(token: string, data: FormData): Promise<{ password?: string; confirm?: string; notice?: string }> {
  const db = await getDb();
  const invalid = { password: "Invalid or expired link. Request a new password reset." };
  const attempt = await allowAttempt("reset", typeof token === "string" ? token : "");
  if (typeof attempt !== "number") return { password: attempt.retry };
  await authWrite(db, cleanChallenges);
  const user = await resetTarget(db, token);
  if (!user) return invalid;
  const password = String(data.get("password") ?? "");
  const error = newPasswordError(password);
  if (error) return { password: error };
  if (password !== data.get("confirm"))
    return { confirm: "Passwords must match." };
  const breach = await breachError(password);
  if (breach) return { password: breach };
  const [owner] = await db.select({ email: users.email }).from(users).where(eq(users.id, user));
  if (!owner || !await redeem(db, token, password)) return invalid;
  await loginOutcome(attempt, "success");
  if (!await notifyChange(owner.email, "password"))
    return { notice: "Your password changed, but we could not send the notification email." };
  return {};
}
