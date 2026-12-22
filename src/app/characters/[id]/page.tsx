import { Suspense } from "react";
import { loadCharacter } from "./server";
import Client from "./client";

type Props = { params: Promise<{ id: string }> };
async function Character({ params }: Props) {
  const { id } = await params;
  const initial = await loadCharacter(/^\d+$/.test(id) ? Number(id) : 0);
  return <Client key={initial.sheet.id} initial={initial} />;
}
export default function Page(props: Props) {
  return (
    <Suspense
      fallback={
        <p role="status" className="m-auto">
          Loading character…
        </p>
      }
    >
      <Character {...props} />
    </Suspense>
  );
}
