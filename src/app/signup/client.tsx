"use client";

import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { useState, useLayoutEffect } from "react";
import { Card } from "@/components/ui/card";
import { Verification } from "@/components/verification";
import { validateSignup, finishSignup } from "./server";

export default function SignupClient() {
  const [challenge, setChallenge] = useState<FormData | null>(null);
  useLayoutEffect(() => {
    const clear = () => setChallenge(null);
    window.addEventListener("pagehide", clear);
    return () => {
      window.removeEventListener("pagehide", clear);
      clear();
    };
  }, []);
  if (challenge)
    return (
      <div className="grid flex-1 place-items-center px-5">
        <Card className="w-full max-w-md p-8">
          <h1 className="text-center text-3xl font-bold">Verify your email</h1>
          <Verification
            email={String(challenge.get("email"))}
            verify={async (code) => {
              challenge.set("code", code);
              return finishSignup(challenge);
            }}
          />
        </Card>
      </div>
    );
  return (
    <AuthForm
      title="Signup"
      validate={async (data, signal) => {
        const result = await validateSignup(data);
        if (signal.aborted) return {};
        if ("challenge" in result) {
          data.set("challenge", result.challenge);
          setChallenge(data);
          return {};
        }
        return result;
      }}
      fields={[
        {
          name: "username",
          label: "Username",
          type: "text",
          autoComplete: "username",
          hint: "3 to 100 characters.",
        },
        {
          name: "email",
          label: "Email",
          type: "email",
          autoComplete: "email",
          hint: "Up to 100 characters.",
        },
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
      <Link href="/login" className="text-primary hover:underline">
        here
      </Link>
      .
    </AuthForm>
  );
}
