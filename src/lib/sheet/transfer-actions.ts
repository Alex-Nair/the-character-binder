"use server";
import { validId } from "@/db/id";
import { consistentRead } from "@/db/auth-storage";
import { contentError } from "./action-error";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/account";
import { getDb } from "@/db";
import { listSheets } from "./list";
import { duplicate, migrate, type Migration } from "./transfer";
import { snapshot } from "./data";

async function userId() {
  const session = await getSession();
  if (!session) redirect("/login");
  return Number(session.user.id);
}
export async function copySheet(
  id: number,
  action: "clone" | "convert",
  form: FormData,
) {
  try {
    const user = await userId();
    const result = await duplicate(await getDb(), user, id, action, form);
    const path = result.isBlueprint ? "/blueprints" : "/characters";
    revalidatePath(path);
    redirect(path + "/" + result.id);
  } catch (error) {
    return { form: contentError(error, "library") };
  }
}
export async function destinations() {
  const { owned, shared } = await listSheets(
    await getDb(),
    await userId(),
    "character",
  );
  return [
    ...owned.map(({ id, name }) => ({ id, name })),
    ...shared
      .filter((s) => s.writeAccess)
      .map(({ id, name, owner }) => ({
        id,
        name: name + " (made by: " + owner + ")",
      })),
  ];
}
export async function parents(id: number) {
  const user = await userId();
  if (!validId(id)) return null;
  const state = await consistentRead(await getDb(), tx => snapshot(tx,id,user,false));
  if (!state || state.role === "READER") return null;
  return {
    categories: state.cats.map(({ id, name }) => ({ id, name })),
    sections: state.cats.flatMap((c) =>
      state.groups
        .filter((g) => g.categoryId === c.id)
        .map((g) => ({ id: g.id, name: c.name + ": " + g.name })),
    ),
  };
}
export async function transfer(request: Migration) {
  try {
    const user = await userId();
    return { renamed: await migrate(await getDb(), user, request) };
  } catch (e) {
    return { error: contentError(e, "transfer") };
  }
}
