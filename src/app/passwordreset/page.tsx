import { Suspense } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { resetTarget } from "@/lib/recovery";
import { getDb } from "@/db";
import Client from "./client";
export const metadata = {
  title: "Reset password | The Character Binder",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};
type Props = { searchParams: Promise<{ k?: string | string[] }> };
async function Reset({ searchParams }: Props) {
  await io();
  const token = (await searchParams).k;
  if (typeof token !== "string" || !(await resetTarget(await getDb(), token)))
    redirect("/");
  return <Client key={token} token={token} />;
}
export default function Page(props: Props) {
  return (
    <Suspense
      fallback={
        <p role="status" className="m-auto">
          Checking link…
        </p>
      }
    >
      <Reset {...props} />
    </Suspense>
  );
}
