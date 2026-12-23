"use server";
import { sheetActions } from "@/lib/sheet/actions";

const actions = sheetActions(false);

export async function loadCharacter(id: number) {
  return actions.loadSheet(id);
}
export async function pollCharacter(
  id: number,
  revision: number,
  role: string,
) {
  return actions.pollSheet(id, revision, role);
}
export async function saveCharacter(id: number, form: FormData) {
  return actions.saveSheet(id, form);
}
