import { Suspense } from "react";
import CharactersClient from "./client";
import { loadCharacters } from "./server";

export const metadata = { title: "Characters | The Character Binder" };

async function Characters() {
  const characters = await loadCharacters();
  return <CharactersClient {...characters} />;
}

export default function CharactersPage() {
  return (
    <Suspense fallback={<p role="status" className="m-auto">Loading characters…</p>}>
      <Characters />
    </Suspense>
  );
}
