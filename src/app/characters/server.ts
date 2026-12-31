"use server";

import { validId } from "@/db/id";
import { listSheets } from "@/lib/sheet/list";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { Validation } from "@/lib/sheet/mutate";
import { insertCharacter } from "@/lib/sheet/create-character";
import { getSession } from "@/lib/account";

async function requireUserId() {
  const session = await getSession();
  if (!session) redirect("/login");
  return Number(session.user.id);
}

export async function loadCharacters() {
  const userId = await requireUserId();
  const db = await getDb();
  const [characters, templates] = await Promise.all([
    listSheets(db, userId, "character"),
    listSheets(db, userId, "blueprint"),
  ]);
  const blueprints = [
    ...templates.owned.map(({ id, name }) => ({ id, name, owner: null })),
    ...templates.shared.map(({ id, name, owner }) => ({ id, name, owner })),
  ];
  return { ...characters, blueprints };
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

  const selected = data.get("blueprintId") ?? "";
  const unavailable = {
    blueprintId: "This blueprint is unavailable. Choose another option.",
  };
  if (
    typeof selected !== "string" ||
    (selected && !/^[1-9]\d*$/.test(selected))
  )
    return unavailable;
  const blueprintId = selected ? Number(selected) : null;
  if (blueprintId !== null && !validId(blueprintId))
    return unavailable;
  let character;
  try {
    character = await insertCharacter(
    await getDb(),
    { ownerId, name, system, image },
    blueprintId,
  );
  } catch (error) {
    if (error instanceof Validation) return { name: error.message };
    throw error;
  }
  if (!character) return unavailable;
  revalidatePath("/characters");
  redirect(`/characters/${character.id}`);
}
