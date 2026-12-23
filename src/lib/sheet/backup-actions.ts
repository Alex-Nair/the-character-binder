"use server";
import { getDb } from "@/db";
import { getSession } from "@/lib/account";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { snapshot } from "./data";
import { encodeBackup, restoreBackup } from "./backup";
import { backupLimit } from "./backup-limit";
import { Validation } from "./mutate";

export async function downloadBackup(id: number, blueprint: boolean) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!Number.isSafeInteger(id) || typeof blueprint !== "boolean")
    return { error: "Invalid sheet." };
  const source = await (
    await getDb()
  ).transaction((tx) => snapshot(tx, id, Number(session.user.id), blueprint), {
    behavior: "deferred",
  });
  if (!source) return { error: "Sheet unavailable." };
  try {
    return { json: encodeBackup(source) };
  } catch (e) {
    return {
      error:
        e instanceof Validation ? e.message : "Could not export this sheet.",
    };
  }
}
export async function loadBackup(blueprint: boolean, form: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const file = form.get("backup");
  if (
    typeof blueprint !== "boolean" ||
    !(file instanceof File) ||
    file.size > backupLimit ||
    !file.size
  )
    return "Choose a non-empty JSON backup up to 960 KiB.";
  let sheet;
  try {
    const json = new TextDecoder("utf-8", { fatal: true }).decode(
      await file.arrayBuffer(),
    );
    sheet = await restoreBackup(
      await getDb(),
      Number(session.user.id),
      json,
      blueprint,
    );
  } catch (e) {
    return e instanceof Validation
      ? e.message
      : "Could not restore this backup. Check that the file is valid.";
  }
  const path = blueprint ? "/blueprints" : "/characters";
  revalidatePath(path);
  redirect(path + "/" + sheet.id);
}
