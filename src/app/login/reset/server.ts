"use server";
import { authPolicy } from "@/lib/server-policy";
import { emailPattern } from "@/lib/email";
import { deliveryError, requestReset } from "@/lib/mail";
export async function forgot(data: FormData) {
  const email = String(data.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (email.length > authPolicy.maxIdentity || !emailPattern.test(email))
    return { email: "Enter a valid email address." };
  const sent = await requestReset(email);
  if (typeof sent === "object") return { email: sent.retry };
  if (!sent) return { email: deliveryError };
  return {};
}
