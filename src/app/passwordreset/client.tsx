"use client";
import { useState } from "react";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { Card } from "@/components/ui/card";
import { resetPassword } from "./server";
export default function Client({ token }: { token: string }) {
  const [done, setDone] = useState(false);
  if (done)
    return (
      <div className="grid flex-1 place-items-center px-5">
        <Card className="max-w-md p-8">
          <h1 className="text-2xl font-bold">Password successfully changed</h1>
          <Link href="/login" className="text-primary hover:underline">
            Return to login
          </Link>
        </Card>
      </div>
    );
  return (
    <AuthForm
      title="Save new password"
      fields={[
        {
          name: "password",
          label: "New password",
          type: "password",
          autoComplete: "new-password",
          hint: "Use 15 to 256 characters.",
        },
        {
          name: "confirm",
          label: "Confirm new password",
          type: "password",
          autoComplete: "new-password",
        },
      ]}
      validate={async (data) => {
        const result = await resetPassword(token, data);
        if (!Object.keys(result).length) setDone(true);
        return result;
      }}
    >
      Changing your password signs you out on all devices.
    </AuthForm>
  );
}
