import { sheetSaveError } from "@/db/errors";
import { validId } from "@/db/id";
import "server-only";
import { consistentRead } from "@/db/auth-storage";
import { messages } from "@/lib/messages";
import { redirect, unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { getSession } from "@/lib/account";
import { snapshot, renderSheet } from "@/lib/sheet/data";
import { Validation } from "@/lib/sheet/mutate";
import { checkRevision, writeSheet } from "@/lib/sheet/sync";

export function sheetActions(blueprint: boolean) {
  const path = blueprint ? "/blueprints" : "/characters";
  async function userId(id: number) {
    const session = await getSession();
    if (!session) redirect("/login");
    if (!validId(id)) redirect(path);
    return Number(session.user.id);
  }
  async function load(id: number, user: number) {
    const db = await getDb();
    const state = await consistentRead(db, tx => snapshot(tx, id, user, blueprint));
    if (!state) redirect(path);
    return renderSheet(state);
  }
  async function loadSheet(id: number) {
    return load(id, await userId(id));
  }
  async function pollSheet(id: number, revision: number, role: string) {
    const user = await userId(id);
    const current = await checkRevision(await getDb(), id, user, blueprint);
    if (!current) redirect(path);
    if (current.revision === revision && current.role === role) return null;
    return load(id, user);
  }
  async function saveSheet(id: number, form: FormData) {
    const logs: string[] = [];
    try {
      const user = await userId(id);
      const result = await writeSheet(
        await getDb(),
        id,
        user,
        form,
        logs,
        blueprint,
      );
      if (!result) {
        revalidatePath(path);
        redirect(path);
      }
      if (result.conflict)
        return {
          error:
            "Another user changed this item. Your changes weren’t saved. Review the latest version before trying again.",
          field: "",
          data: result.data,
          logs,
        };
      revalidatePath(path);
      return { ...result, logs };
    } catch (e) {
      unstable_rethrow(e);
      if (e instanceof Validation)
        return { error: e.message, field: e.field, logs };
      return { error: sheetSaveError(e) ?? messages.sheet, field: "", logs: [] };
    }
  }

  return { loadSheet, pollSheet, saveSheet };
}
