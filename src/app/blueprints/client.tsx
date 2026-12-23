"use client";

import { SheetLibrary, type Lists } from "@/components/sheet/library";
import { createBlueprint } from "./server";

export default function BlueprintsClient(lists: Lists) {
  return <SheetLibrary {...lists} kind="Blueprint" create={createBlueprint} />;
}
