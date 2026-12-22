import { and, eq, inArray } from "drizzle-orm";
import type { getDb } from "@/db";
import {
  sheets,
  users,
  sheetAccess,
  categories,
  sections,
  statistics,
  variables,
  features,
} from "@/db/schema";
export type Tx = Parameters<
  Parameters<Awaited<ReturnType<typeof getDb>>["transaction"]>[0]
>[0];
const alphabet = new Intl.Collator("en", { sensitivity: "base" });
function order(
  a: { name: string; sortOrder?: number; id: number },
  b: typeof a,
) {
  return (
    (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
    alphabet.compare(a.name, b.name) ||
    a.id - b.id
  );
}
export async function readSheet(
  tx: Tx,
  id: number,
  user: number,
  blueprint: boolean,
) {
  const [sheet] = await tx
    .select()
    .from(sheets)
    .where(and(eq(sheets.id, id), eq(sheets.isBlueprint, blueprint)));
  if (!sheet) return null;
  const [grant] = await tx
    .select()
    .from(sheetAccess)
    .where(and(eq(sheetAccess.sheetId, id), eq(sheetAccess.userId, user)));
  if (sheet.ownerId !== user && !grant) return null;
  const role =
    sheet.ownerId === user
      ? ("OWNER" as const)
      : grant.writeAccess
        ? ("WRITER" as const)
        : ("READER" as const);
  const access =
    role === "OWNER"
      ? await tx
          .select({
            id: users.id,
            name: users.username,
            write: sheetAccess.writeAccess,
          })
          .from(sheetAccess)
          .innerJoin(users, eq(users.id, sheetAccess.userId))
          .where(eq(sheetAccess.sheetId, id))
      : [];
  const cats = await tx
    .select()
    .from(categories)
    .where(eq(categories.sheetId, id));
  const groups = await tx
    .select()
    .from(sections)
    .where(
      inArray(
        sections.categoryId,
        cats.map((c) => c.id),
      ),
    );
  const ids = groups.map((g) => g.id);
  const stats = await tx
    .select()
    .from(statistics)
    .where(inArray(statistics.sectionId, ids));
  const vars = await tx
    .select()
    .from(variables)
    .where(inArray(variables.sectionId, ids));
  const feats = await tx
    .select()
    .from(features)
    .where(inArray(features.sectionId, ids));
  return {
    sheet,
    role,
    access: access.sort(order),
    Category: cats.sort(order),
    Section: groups.sort(order),
    Statistic: stats.sort(order),
    Variable: vars.filter((v) => role !== "READER" || !v.hidden).sort(order),
    Feature: feats
      .filter((f) => role !== "READER" || !f.hidden)
      .map((f) =>
        role === "READER"
          ? {
              ...f,
              functionCode: "",
            }
          : f,
      )
      .sort(order),
  };
}
export type Sheet = NonNullable<Awaited<ReturnType<typeof readSheet>>>;
