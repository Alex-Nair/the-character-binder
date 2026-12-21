"use client";

import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { validateLogin } from "./server";

export default function LoginClient() {
  return (
    <AuthForm
      title="Login"
      validate={validateLogin}
      fields={[
        { name: "username", label: "Username or email", type: "text", autoComplete: "username" },
        {
          name: "password",
          label: "Password",
          type: "password",
          autoComplete: "current-password",
        },
      ]}
    >
      Don’t have an account? Signup{" "}
      <Link href="/signup" className="text-primary hover:underline">here</Link>.
    </AuthForm>
  );
}
