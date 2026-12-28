import { authPolicy } from "./server-policy";
import { getDb } from "@/db";
import { discardChallenge, issueCode, issueReset, newToken, type Challenge } from "./recovery";
import { allowAttempt } from "./auth-limit";

export const deliveryError = "We couldn't send the email. Please wait a little and try again.";
export async function sendMail(to: string, subject: string, text: string) {
  try {
    await deliver(to, subject, text);
  } catch {
    console.error("Account email delivery failed. Check Resend availability and configuration.");
    throw new Error(deliveryError);
  }
}
async function deliver(to: string, subject: string, text: string) {
  const key = process.env.RESEND_API;
  if (!key) throw new Error("Resend is not configured");
  const result = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from:
        process.env.RESEND_FROM ||
        "The Character Binder <onboarding@resend.dev>",
      to: [to],
      subject,
      text,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(authPolicy.mailTimeout),
    cache: "no-store",
  });
  if (!result.ok) throw new Error("Delivery failed");
}
export function resetLink(token: string) {
  const url = new URL("/passwordreset", process.env.BETTER_AUTH_URL);
  if (
    url.protocol !== "https:" &&
    !(
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(url.hostname)
    )
  )
    throw new Error("Invalid reset origin");
  url.hash = "k=" + token;
  return url.href;
}
export async function notifyChange(to: string, change: "password" | "email address" | "email verification setting" | "username") {
  try {
    await sendMail(to, "Your Character Binder " + change + " changed",
      "Your account " + change + " was changed. If this was not you, reset your password immediately and contact support.");
    return true;
  } catch {
    return false;
  }
}

export async function requestCode(input: Challenge) {
  const decision = await allowAttempt(input.userId === undefined ? "public-mail" : "mail", input.email);
  if (typeof decision !== "number") return decision;
  const token = newToken();
  const code = await issueCode(await getDb(), input, token);
  if (!code) return token;
  const purpose = input.userId !== undefined && input.purpose;
  const action = purpose === "enable" ? "enable email two-step login"
    : purpose === "disable" ? "disable email two-step login"
    : purpose === "login" ? "sign in" : "verify your email";
  try {
    await sendMail(input.email, "Your Character Binder verification code",
      "Use " + code + " to " + action + ". This code expires in " + authPolicy.ttl / 60000 + " minutes. Never share it. If you did not request this, ignore this email.");
    return token;
  } catch {
    await discardChallenge(await getDb(), "code", token);
    return null;
  }
}
export async function requestReset(email: string) {
  const decision = await allowAttempt("public-mail", email);
  if (typeof decision !== "number") return decision;
  const token = await issueReset(await getDb(), email);
  if (!token) return true;
  try {
    await sendMail(email, "Reset your Character Binder password",
      "Use this link within " + authPolicy.ttl / 60000 + " minutes to reset your password:\n\n" + resetLink(token) +
      "\n\nIf you did not request a password reset, ignore this email.");
    return true;
  } catch {
    await discardChallenge(await getDb(), "reset", token);
    return false;
  }
}
