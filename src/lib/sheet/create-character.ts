import { lockSheets } from "@/db/auth-storage";
import type { getDb } from "@/db";
import {
  categories,
  events,
  features,
  sections,
  sheets,
  statistics,
  variables,
} from "@/db/schema";
import { snapshot, type Tx } from "./data";
import { admitCopy, sheetTransaction } from "./sync";

export async function insertCharacter(
  db: Awaited<ReturnType<typeof getDb>>,
  fields: { ownerId: number; name: string; system: string; image: string },
  blueprintId: number | null,
) {
  await admitCopy(db, fields.ownerId, blueprintId ?? undefined);
  return sheetTransaction(db, async (tx) => {
    if (blueprintId !== null) await lockSheets(tx,blueprintId);
    // Recheck access and copy raw definitions, including scripts hidden from readers.
    const source =
      blueprintId === null
        ? null
        : await snapshot(tx, blueprintId, fields.ownerId, true);
    if (blueprintId !== null && !source) return null;
    return createSheet(tx, { ...fields, isBlueprint: false }, source);
  }, true);
}

export type Source = NonNullable<Awaited<ReturnType<typeof snapshot>>>;
export type Content = Pick<
  Source,
  "cats" | "groups" | "stats" | "vars" | "feats" | "actions"
>;
export async function createSheet(
  tx: Tx,
  fields: Pick<
    Source["sheet"],
    "name" | "system" | "image" | "isBlueprint" | "ownerId"
  >,
  source: Content | null,
) {
  const [sheet] = await tx
    .insert(sheets)
    .values(fields)
    .returning({ id: sheets.id });
  if (source) await copyContent(tx, sheet.id, source);
  return sheet;
}

export async function copyContent(
  tx: Tx,
  sheetId: number,
  source: Content,
  categoryIds = new Map<number, number>(),
  sectionIds = new Map<number, number>(),
) {
  for (const { id, ...category } of source.cats) {
    const [copy] = await tx
      .insert(categories)
      .values({ ...category, sheetId })
      .returning({ id: categories.id });
    categoryIds.set(id, copy.id);
  }

  for (const { id, ...section } of source.groups) {
    const [copy] = await tx
      .insert(sections)
      .values({
        ...section,
        categoryId: categoryIds.get(section.categoryId)!,
      })
      .returning({ id: sections.id });
    sectionIds.set(id, copy.id);
  }
  // Bound each multi-row insert to stay within the driver parameter limit.
  function* batches<T extends { id: number; sectionId: number }>(rows: T[]) {
    for (let i = 0; i < rows.length; i += 50) {
      yield rows.slice(i, i + 50).map(({ id, sectionId, ...fields }) => {
        const destination = sectionIds.get(sectionId);
        if (!destination) throw new Error(`Missing section for element ${id}`);
        return { ...fields, sectionId: destination };
      });
    }
  }
  for (const rows of batches(source.stats))
    await tx.insert(statistics).values(rows);
  for (const rows of batches(source.vars))
    await tx.insert(variables).values(rows);
  for (const rows of batches(source.feats))
    await tx.insert(features).values(rows);
  for (const rows of batches(source.actions))
    await tx.insert(events).values(rows);
}
