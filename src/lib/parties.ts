import { validId } from "@/db/id";
import { consistentRead, lockSheets } from "@/db/auth-storage";
import { and, eq } from "drizzle-orm";
import type { getDb } from "@/db";
import { parties, characterPartyLinks as links } from "@/db/schema";
import { listSheets } from "./sheet/list";
import { sheetTransaction, checkRevision } from "./sheet/sync";

type DB = Awaited<ReturnType<typeof getDb>>;
export async function partyList(db: DB, user: number) {
  const [rows, members, characters] = await consistentRead(db, async tx => [
    await tx
      .select({ id: parties.id, name: parties.name, image: parties.image })
      .from(parties)
      .where(eq(parties.ownerId, user)),
    await tx
      .select({ party: links.partyId, character: links.characterId })
      .from(links)
      .innerJoin(parties, eq(parties.id, links.partyId))
      .where(eq(parties.ownerId, user)),
    await listSheets(tx, user, "character"),
  ] as const);
  const ids = new Map<number, number[]>();
  for (const { party, character } of members) {
    const group = ids.get(party) ?? [];
    group.push(character);
    ids.set(party, group);
  }
  rows.sort(
    (a, b) =>
      a.name.localeCompare(b.name, "en", { sensitivity: "base" }) ||
      a.id - b.id,
  );
  return {
    characters,
    groups: rows.map((row) => ({ ...row, members: ids.get(row.id) ?? [] })),
  };
}

export function changeParty(db: DB, user: number, form: FormData) {
  const value = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
  const action = value("action"),
    partyId = Number(value("party")),
    characterId = Number(value("character"));
  const name = value("name").trim(),
    image = value("image").trim();
  return sheetTransaction(db, async (tx) => {
    if ((action === "create" || action === "edit") && !name)
      return "Enter a party name.";
    if (action === "create") {
      await tx
        .insert(parties)
        .values({ ownerId: user, name, image, colour: "White" });
      return;
    }
    if (!validId(partyId)) return "Party unavailable.";
    if ((action === "add" || action === "remove") && validId(characterId)) await lockSheets(tx,characterId);
    const own = and(eq(parties.id, partyId), eq(parties.ownerId, user));
    const [party] = await tx.select().from(parties).where(own).for("update");
    if (!party) return "Party unavailable.";
    if (action === "edit")
      await tx.update(parties).set({ name, image }).where(own);
    else if (action === "delete") {
      if (value("confirm") !== party.name) return "Enter the exact party name.";
      await tx.delete(parties).where(own);
    } else if (
      validId(characterId) &&
      (action === "add" || action === "remove")
    ) {
      if (action === "remove") {
        await tx
          .delete(links)
          .where(
            and(eq(links.partyId, partyId), eq(links.characterId, characterId)),
          );
        return;
      }
      const character = await checkRevision(tx, characterId, user);
      if (!character) return "Character unavailable.";
      await tx
        .insert(links)
        .values({ partyId, characterId })
        .onConflictDoNothing();
    } else return "Invalid action.";
  });
}
