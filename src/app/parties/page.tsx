import { Suspense } from "react";
import Client from "./client";
import { loadParties } from "./server";
export const metadata = { title: "Parties | The Character Binder" };
async function Parties() {
  return <Client {...await loadParties()} />;
}
export default function Page() {
  return (
    <Suspense
      fallback={
        <p role="status" className="m-auto">
          Loading parties…
        </p>
      }
    >
      <Parties />
    </Suspense>
  );
}
