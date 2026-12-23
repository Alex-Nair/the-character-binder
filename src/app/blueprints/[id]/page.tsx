import { Suspense } from "react";
import { loadBlueprint } from "./server";
import Client from "./client";

type Props = { params: Promise<{ id: string }> };
async function Blueprint({ params }: Props) {
  const { id } = await params;
  const initial = await loadBlueprint(/^\d+$/.test(id) ? Number(id) : 0);
  return <Client key={initial.sheet.id} initial={initial} />;
}
export default function Page(props: Props) {
  return (
    <Suspense
      fallback={
        <p role="status" className="m-auto">
          Loading blueprint…
        </p>
      }
    >
      <Blueprint {...props} />
    </Suspense>
  );
}
