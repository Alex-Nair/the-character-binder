"use server";
import { sheetActions } from "@/lib/sheet/actions";

import { previewEvent } from "@/lib/sheet/event";

const actions = sheetActions(true);

export async function loadBlueprint(id: number) {
  return actions.loadSheet(id);
}
export async function pollBlueprint(
  id: number,
  revision: number,
  role: string,
) {
  return actions.pollSheet(id, revision, role);
}
export async function saveBlueprint(id: number, form: FormData) {
  return actions.saveSheet(id, form);
}

export async function testEvent(id: number, eventId: number, form: FormData) {
  const data = await actions.loadSheet(id);
  return previewEvent(data, eventId, form);
}
