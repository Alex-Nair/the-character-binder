import { Suspense } from "react";
import { redirect } from "next/navigation";
import { get_account } from "@/lib/account";
import LoginClient from "./client";

export const metadata = { title: "Login | The Character Binder" };

async function GuestPage() {
  if (await get_account()) redirect("/account");
  return <LoginClient />;
}

export default function LoginPage() {
  return (
    <Suspense fallback={<p role="status" className="m-auto">Loading…</p>}>
      <GuestPage />
    </Suspense>
  );
}

