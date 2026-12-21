"use client";

import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { validateSignup } from "./server";

export default function SignupClient() {
  return (
    <AuthForm
      title="Signup"
      validate={validateSignup}
      fields={[
        { name: "username", label: "Username", type: "text", autoComplete: "username" },
        { name: "email", label: "Email", type: "email", autoComplete: "email" },
        {
          name: "password",
          label: "Password",
          type: "password",
          autoComplete: "new-password",
          hint: "Use 8 or more characters with uppercase and lowercase letters, a number, and a symbol.",
        },
      ]}
    >
      Already have an account? Login{" "}
      <Link href="/login" className="text-primary hover:underline">here</Link>.
    </AuthForm>
  );
}
