"use client";
import { SheetEditor } from "@/components/sheet/sheet-editor";
import type { Sheet } from "@/lib/sheet/data";
import { pollBlueprint, saveBlueprint, testEvent } from "./server";

export default function Client({ initial }: { initial: Sheet }) {
  return (
    <SheetEditor
      initial={initial}
      pollSheet={pollBlueprint}
      saveSheet={saveBlueprint}
      testEvent={testEvent}
    />
  );
}
