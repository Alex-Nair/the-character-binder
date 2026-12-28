import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/account";
import { getDb } from "@/db";
import { factorEnabled } from "@/lib/factors";
import { storagePolicy } from "@/lib/server-policy";
import { usage } from "@/db/storage";
import { activeSessions } from "@/lib/account-sessions";
import AccountClient, { EndSession } from "./client";

export const metadata = { title: "Account | The Character Binder" };

async function Account() {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id, name, email } = session.user;
  const db = await getDb();
  const used = await usage(db, Number(id));
  const allowance = storagePolicy.accountBytes;
  const devices = await activeSessions(db, Number(id));
  return <AccountClient key={id} username={name} email={email} mfa={await factorEnabled(db, Number(id))}>
    <section className="space-y-1 text-sm">
      <div className="flex justify-between gap-3">
        <label htmlFor="storage">Sheets and parties</label>
        <span className="text-muted-foreground">{used < 100000 ? Math.ceil(used / 1000) + " kB" : (used / 1000000).toFixed(2) + " MB"} of {allowance / 1000000} MB</span>
      </div>
      <progress id="storage" max={allowance} value={Math.min(used, allowance)}
        className="block h-2 w-full overflow-hidden rounded-full accent-emerald-500" />
      {used >= allowance && <p>Back up or remove content to free space.</p>}
    </section>
    <details>
      <summary className="cursor-pointer">Active sessions ({devices.length})</summary>
      {devices.map(device => (
        <div key={device.id} className="my-3 space-y-1 text-sm">
          <p className="wrap-anywhere">{device.agent || "Unknown device"}</p>
          <p className="text-muted-foreground">{device.created.toUTCString()}</p>
          {device.id === Number(session.session.id) ? "This session" : (
            <EndSession id={device.id} />
          )}
        </div>
      ))}
    </details>
  </AccountClient>;
}

export default function AccountPage() {
  return (
    <Suspense fallback={<p role="status" className="m-auto">Loading…</p>}>
      <Account />
    </Suspense>
  );
}
