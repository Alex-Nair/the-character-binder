"use client";

import { SheetLibrary } from "@/components/sheet/library";
import { createCharacter, type loadCharacters } from "./server";

export default function CharactersClient(
  lists: Awaited<ReturnType<typeof loadCharacters>>,
) {
  return <SheetLibrary {...lists} kind="Character" create={createCharacter} />;
}
