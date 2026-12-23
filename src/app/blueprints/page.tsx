import { Suspense } from "react";
import BlueprintsClient from "./client";
import { loadBlueprints } from "./server";

export const metadata = { title: "Blueprints | The Character Binder" };

async function Blueprints() {
  const blueprints = await loadBlueprints();
  return <BlueprintsClient {...blueprints} />;
}

export default function BlueprintsPage() {
  return (
    <Suspense fallback={<p role="status" className="m-auto">Loading blueprints…</p>}>
      <Blueprints />
    </Suspense>
  );
}
