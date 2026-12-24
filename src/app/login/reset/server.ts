"use server";
import { emailPattern } from "@/lib/email";
import { requestReset } from "@/lib/mail";
export async function forgot(data: FormData) {
  const email = String(data.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (email.length > 100 || !emailPattern.test(email))
    return { email: "Enter a valid email address." };
  requestReset(email);
  return {};
}
