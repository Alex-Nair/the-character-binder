"use client";
import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { Card } from "@/components/ui/card";
import { resetPassword } from "./server";
export default function Client() {
  const [token, setToken] = useState<string>();
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    let active = true;
    const clear = () => setToken("");
    function readLink() {
      if (!active || !location.hash) return;
      const value = new URLSearchParams(location.hash.slice(1)).get("k");
      // Preserve the router entry while removing the secret fragment.
      history.replaceState(history.state, "", location.pathname);
      setToken(value && /^[\w-]{43}$/.test(value) ? value : "");
    }
    window.addEventListener("hashchange", readLink);
    window.addEventListener("pagehide", clear);
    queueMicrotask(readLink);
    return () => {
      active = false;
      // A Strict Mode effect replay immediately reattaches after cleanup.
      // Only discard a consumed fragment when the page actually leaves.
      mounted.current = false;
      queueMicrotask(() => { if (!mounted.current) clear(); });
      window.removeEventListener("hashchange", readLink);
      window.removeEventListener("pagehide", clear);
    };
  }, []);
  if (token === undefined) return <p className="m-auto">Open the link from your reset email.</p>;
  if (!token) return <Link className="m-auto underline" href="/login/reset">Request a new reset link</Link>;
  return <ResetForm key={token} token={token} />;
}
function ResetForm({ token }: { token: string }) {
  const [warning, setWarning] = useState("");
  const [done, setDone] = useState(false);
  if (done)
    return (
      <div className="grid flex-1 place-items-center px-5">
        <Card className="max-w-md p-8">
          <h1 className="text-2xl font-bold">Password successfully changed</h1>
          {warning && <p role="alert">{warning}</p>}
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
        if (result.notice) setWarning(result.notice);
        if (!result.password && !result.confirm) setDone(true);
        return result;
      }}
    >
      Changing your password signs you out on all devices.
    </AuthForm>
  );
}
