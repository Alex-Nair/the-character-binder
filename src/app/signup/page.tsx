import { Suspense } from "react";
import { redirect } from "next/navigation";
import { get_account } from "@/lib/account";
import SignupClient from "./client";

export const metadata = { title: "Signup | The Character Binder" };

async function GuestPage() {
  if (await get_account()) redirect("/account");
  return <SignupClient />;
}

export default function SignupPage() {
  return (
    <Suspense fallback={<p role="status" className="m-auto">Loading…</p>}>
      <GuestPage />
    </Suspense>
  );
}

