"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { getSession } from "@/lib/account";
import { snapshot, renderSheet } from "@/lib/sheet/data";
import { Validation } from "@/lib/sheet/mutate";
import { checkRevision, writeCharacter } from "@/lib/sheet/sync";

async function userId(id: number) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!Number.isSafeInteger(id) || id < 1) redirect("/characters");
  return Number(session.user.id);
}
async function load(id: number, user: number) {
  const db = await getDb();
  const state = await db.transaction((tx) => snapshot(tx, id, user, false), {
    behavior: "deferred",
  });
  if (!state) redirect("/characters");
  return renderSheet(state);
}
export async function loadCharacter(id: number) {
  return load(id, await userId(id));
}
export async function pollCharacter(
  id: number,
  revision: number,
  role: string,
) {
  const user = await userId(id);
  const current = await checkRevision(await getDb(), id, user);
  if (!current) redirect("/characters");
  if (current.revision === revision && current.role === role) return null;
  return load(id, user);
}
export async function saveCharacter(id: number, form: FormData) {
  const user = await userId(id);
  const logs: string[] = [];
  try {
    const result = await writeCharacter(await getDb(), id, user, form, logs);
    if (!result) {
      revalidatePath("/characters");
      redirect("/characters");
    }
    if (result.conflict)
      return {
        error:
          "Another user changed this item. Your changes weren’t saved. Review the latest version before trying again.",
        field: "",
        data: result.data,
        logs,
      };
    revalidatePath("/characters");
    return { ...result, logs };
  } catch (e) {
    if (e instanceof Validation)
      return { error: e.message, field: e.field, logs };
    throw e;
  }
}
