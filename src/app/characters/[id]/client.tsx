"use client";
import { SheetEditor } from "@/components/sheet/sheet-editor";
import type { Sheet } from "@/lib/sheet/data";
import { pollCharacter, saveCharacter } from "./server";

export default function Client({ initial }: { initial: Sheet }) {
  return (
    <SheetEditor
      initial={initial}
      pollSheet={pollCharacter}
      saveSheet={saveCharacter}
    />
  );
}
