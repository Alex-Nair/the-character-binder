import { Suspense } from "react";
import { redirect } from "next/navigation";
import { get_account } from "@/lib/account";
import AccountClient from "./client";

export const metadata = { title: "Account | The Character Binder" };

async function Account() {
  const account = await get_account();
  if (!account) redirect("/login");
  return <AccountClient {...account} />;
}

export default function AccountPage() {
  return (
    <Suspense fallback={<p role="status" className="m-auto">Loading…</p>}>
      <Account />
    </Suspense>
  );
}
