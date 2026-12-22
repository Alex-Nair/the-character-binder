import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/account";
import AccountClient from "./client";

export const metadata = { title: "Account | The Character Binder" };

async function Account() {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id, name, email } = session.user;
  return <AccountClient key={id} username={name} email={email} />;
}

export default function AccountPage() {
  return (
    <Suspense fallback={<p role="status" className="m-auto">Loading…</p>}>
      <Account />
    </Suspense>
  );
}
