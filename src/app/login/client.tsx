"use client";

import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { useLayoutEffect, useState } from "react";
import { Verification } from "@/components/verification";
import { Card } from "@/components/ui/card";
import { validateLogin, finishLogin } from "./server";

export default function LoginClient() {
  const [challenge, setChallenge] = useState<FormData | null>(null);
  useLayoutEffect(() => {
    const clear = () => setChallenge(null);
    window.addEventListener("pagehide", clear);
    return () => {
      window.removeEventListener("pagehide", clear);
      clear();
    };
  }, []);
  if (challenge) return (
    <div className="grid flex-1 place-items-center px-5">
      <Card className="w-full max-w-md p-8">
        <h1 className="text-center text-2xl font-bold">Verify your login</h1>
        <Verification email={String(challenge.get("email"))} cancel={() => setChallenge(null)}
          verify={async code => {
            challenge.set("code", code);
            return finishLogin(challenge);
          }} />
      </Card>
    </div>
  );
  return (
    <AuthForm
      title="Login"
      beforeSubmit={
        <p className="text-muted-foreground">
          Forgot your password? Click{" "}
          <Link className="text-primary hover:underline" href="/login/reset">
            here
          </Link>{" "}
          to reset it.
        </p>
      }
      validate={async (data, signal) => {
        const result = await validateLogin(data);
        if (signal.aborted) return {};
        if ("challenge" in result && result.challenge) {
          data.set("challenge", result.challenge);
          data.set("email", result.email);
          setChallenge(data);
          return {};
        }
        return "username" in result ? { username: result.username } : { password: result.password };
      }}
      fields={[
        {
          name: "username",
          label: "Username or email",
          type: "text",
          autoComplete: "username",
        },
        {
          name: "password",
          label: "Password",
          type: "password",
          autoComplete: "current-password",
        },
      ]}
    >
      Don’t have an account? Signup{" "}
      <Link href="/signup" className="text-primary hover:underline">
        here
      </Link>
      .
    </AuthForm>
  );
}
