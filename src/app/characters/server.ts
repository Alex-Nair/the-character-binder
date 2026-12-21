"use server";

import { and, eq, isNotNull, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { sheetAccess, sheets, users } from "@/db/schema";
import { getSession } from "@/lib/account";

async function requireUserId() {
  const session = await getSession();
  if (!session) redirect("/login");
  return Number(session.user.id);
}

export async function loadCharacters() {
  const userId = await requireUserId();
  const db = await getDb();
  const rows = await db.select({
    id: sheets.id,
    name: sheets.name,
    system: sheets.system,
    image: sheets.image,
    ownerId: sheets.ownerId,
    owner: users.username,
    writeAccess: sheetAccess.writeAccess,
  }).from(sheets)
    .innerJoin(users, eq(users.id, sheets.ownerId))
    .leftJoin(sheetAccess, and(eq(sheetAccess.sheetId, sheets.id), eq(sheetAccess.userId, userId)))
    .where(and(
      eq(sheets.isBlueprint, false),
      or(eq(sheets.ownerId, userId), isNotNull(sheetAccess.userId)),
    ));

  const alphabet = new Intl.Collator("en", { sensitivity: "base" });
  rows.sort((a, b) => alphabet.compare(a.name, b.name) || a.id - b.id);
  return {
    owned: rows.filter(row => row.ownerId === userId),
    shared: rows.filter(row => row.ownerId !== userId),
  };
}

export async function createCharacter(data: FormData) {
  const ownerId = await requireUserId();
  function read(key: string) {
    const value = data.get(key);
    return typeof value === "string" ? value.trim() : "";
  }
  const name = read("name");
  const system = read("system");
  const image = read("image");
  if (!name || !system) {
    return {
      name: name ? undefined : "Enter a character name.",
      system: system ? undefined : "Enter a system.",
    };
  }

  const db = await getDb();
  const [character] = await db.insert(sheets)
    .values({ ownerId, name, system, image, isBlueprint: false })
    .returning({ id: sheets.id });
  revalidatePath("/characters");
  redirect(`/characters/${character.id}`);
}
