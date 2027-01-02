"use client";
import { useState } from "react";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { Card } from "@/components/ui/card";
import { forgot } from "./server";
export default function Client() {
  const [sent, setSent] = useState(false);
  const back = (
    <Link href="/login" className="text-primary hover:underline">
      Return to login
    </Link>
  );
  if (sent)
    return (
      <div className="grid flex-1 place-items-center px-5">
        <Card className="max-w-md p-8">
          <h1 className="text-2xl font-bold">Check your email</h1>
          <p role="status">
            If that email is registered, you’ll receive a link to reset your
            password. Use the link before it expires.
          </p>
          {back}
        </Card>
      </div>
    );
  return (
    <AuthForm
      title="Reset password"
      fields={[
        {
          name: "email",
          label: "Account email",
          type: "email",
          autoComplete: "email",
        },
      ]}
      validate={async (data, signal) => {
        const result = await forgot(data);
        if (!signal.aborted && !result.email) setSent(true);
        return result;
      }}
    >
      {back}
    </AuthForm>
  );
}
