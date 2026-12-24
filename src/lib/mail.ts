import { after } from "next/server";
import { getDb } from "@/db";
import { issueCode, issueReset, newToken, type Challenge } from "./recovery";
import { allowAttempt } from "./auth-limit";

export async function sendMail(to: string, subject: string, text: string) {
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
    signal: AbortSignal.timeout(10000),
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
  url.searchParams.set("k", token);
  return url.href;
}
function schedule(email: string, work: () => Promise<void>) {
  if (!allowAttempt("mail", email) || !allowAttempt("outbound", "all")) return;
  after(async () => {
    try {
      await work();
    } catch {
      console.error(
        "Account email delivery failed. Check Resend and application configuration.",
      );
    }
  });
}
export function requestCode(input: Challenge) {
  const token = newToken();
  schedule(input.email, async () => {
    const code = await issueCode(await getDb(), input, token);
    if (code)
      await sendMail(
        input.email,
        "Verify your email for The Character Binder",
        `Your verification code is ${code}. It expires in 10 minutes. Do not share it with anyone. If you did not request this, ignore this email.`,
      );
  });
  return token;
}
export function requestReset(email: string) {
  schedule(email, async () => {
    const token = await issueReset(await getDb(), email);
    if (token)
      await sendMail(
        email,
        "Reset your Character Binder password",
        `Use this link within 10 minutes to reset your password:\n\n${resetLink(token)}\n\nIf you did not request a password reset, ignore this email.`,
      );
  });
}
