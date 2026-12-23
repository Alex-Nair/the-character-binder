"use server";

import { listSheets } from "@/lib/sheet/list";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { sheets } from "@/db/schema";
import { getSession } from "@/lib/account";

async function requireUserId() {
  const session = await getSession();
  if (!session) redirect("/login");
  return Number(session.user.id);
}

export async function loadBlueprints() {
  const userId = await requireUserId();
  const db = await getDb();
  return listSheets(db, userId, "blueprint");
}

export async function createBlueprint(data: FormData) {
  const ownerId = await requireUserId();
  function read(key: string) {
    const value = data.get(key);
    return typeof value === "string" ? value.trim() : "";
  }
  const name = read("name");
  const image = read("image");
  if (!name) return { name: "Enter a blueprint name." };

  const db = await getDb();
  const [blueprint] = await db.insert(sheets)
    .values({ ownerId, name, system: null, image, isBlueprint: true })
    .returning({ id: sheets.id });
  revalidatePath("/blueprints");
  redirect(`/blueprints/${blueprint.id}`);
}
