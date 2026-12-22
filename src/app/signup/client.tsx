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
        { name: "username", label: "Username", type: "text", autoComplete: "username", hint: "3 to 100 characters." },
        { name: "email", label: "Email", type: "email", autoComplete: "email", hint: "Up to 100 characters." },
        {
          name: "password",
          label: "Password",
          type: "password",
          autoComplete: "new-password",
          hint: "Use 15 to 256 characters.",
        },
      ]}
    >
      Already have an account? Login{" "}
      <Link href="/login" className="text-primary hover:underline">here</Link>.
    </AuthForm>
  );
}
