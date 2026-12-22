"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { getSession } from "@/lib/account";
import { readSheet, type Tx } from "@/lib/sheet/data";
import { mutate, Validation } from "@/lib/sheet/mutate";

async function userId() {
  const session = await getSession();
  if (!session) redirect("/login");
  return Number(session.user.id);
}
async function requireCharacter(
  tx: Tx,
  id: number,
  user: number,
  persist = false,
) {
  if (!Number.isSafeInteger(id) || id < 1) redirect("/characters");
  const data = await readSheet(tx, id, user, false, persist);
  if (!data) redirect("/characters");
  return data;
}
export async function loadCharacter(id: number) {
  const user = await userId();
  return (await getDb()).transaction((tx) => requireCharacter(tx, id, user));
}
export async function saveCharacter(id: number, form: FormData) {
  const user = await userId();
  try {
    const result = await (
      await getDb()
    ).transaction(async (tx) => {
      const data = await requireCharacter(tx, id, user);
      const created = await mutate(tx, data, form);
      if (form.get("action") === "destroy") return null;
      return { data: await requireCharacter(tx, id, user, true), created };
    });
    revalidatePath("/characters");
    if (!result) redirect("/characters");
    return result;
  } catch (e) {
    if (e instanceof Validation) return { error: e.message, field: e.field };
    throw e;
  }
}
