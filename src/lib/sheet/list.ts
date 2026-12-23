import { and, eq, isNotNull, or } from "drizzle-orm";
import type { getDb } from "@/db";
import { sheetAccess, sheets, users } from "@/db/schema";

export async function listSheets(db: Awaited<ReturnType<typeof getDb>>, userId: number, kind: "character" | "blueprint") {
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
      eq(sheets.isBlueprint, kind === "blueprint"),
      or(eq(sheets.ownerId, userId), isNotNull(sheetAccess.userId)),
    ));

  const alphabet = new Intl.Collator("en", { sensitivity: "base" });
  rows.sort((a, b) => alphabet.compare(a.name, b.name) || a.id - b.id);
  return {
    owned: rows.filter(row => row.ownerId === userId),
    shared: rows.filter(row => row.ownerId !== userId),
  };
}
