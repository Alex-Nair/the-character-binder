import { validId } from "@/db/id";
import { lockSheets } from "@/db/auth-storage";
import { eq, sql } from "drizzle-orm";
import type { getDb } from "@/db";
import {
  categories,
  sections,
  statistics,
  variables,
  features,
  events,
  sheets,
} from "@/db/schema";
import { snapshot, readSheet } from "./data";
import { admitCopy, sheetTransaction } from "./sync";
import { Validation } from "./mutate";
import { kinds, type Kind } from "./options";
import { copyContent, createSheet, type Content } from "./create-character";

type Database = Awaited<ReturnType<typeof getDb>>;
export async function duplicate(
  db: Database,
  user: number,
  id: number,
  action: "clone" | "convert",
  form: FormData,
) {
  if (!validId(id) || !["clone", "convert"].includes(action))
    throw new Validation("Invalid request.");
  const name = form.get("name"), image = form.get("image"), system = form.get("system");
  if (typeof name !== "string" || !name.trim() || typeof image !== "string")
    throw new Validation("Enter a name.");
  await admitCopy(db, user, id);
  return sheetTransaction(db, async (tx) => {
    await lockSheets(tx,id);
    const source =
      (await snapshot(tx, id, user, false)) ??
      (await snapshot(tx, id, user, true));
    if (!source || (source.sheet.isBlueprint && action === "convert"))
      throw new Validation("Sheet unavailable.");
    const isBlueprint = action === "convert" || source.sheet.isBlueprint;
    if (!isBlueprint && (typeof system !== "string" || !system.trim()))
      throw new Validation("Enter a system.");
    const sheet = await createSheet(
      tx,
      {
        ownerId: user,
        name: name.trim(),
        image: image.trim(),
        system: isBlueprint ? null : String(system).trim(),
        isBlueprint,
      },
      source,
    );
    return { ...sheet, isBlueprint };
  }, true, user);
}

export type Migration = {
  from: number;
  to: number;
  kind: Kind;
  id: number;
  parent: number;
  operation: "copy" | "move";
  revision: number;
};
const elements = {
  Statistic: statistics,
  Variable: variables,
  Feature: features,
  Event: events,
};
export async function migrate(db: Database, user: number, request: Migration) {
  const { from, to, kind, id, parent, operation, revision } = request;
  if (
    !kinds.includes(kind) ||
    !["move", "copy"].includes(operation) ||
    !validId(from) || !validId(to) || ![id, parent, revision].every(Number.isSafeInteger)
  )
    throw new Validation("Invalid migration.");
  const moving = operation === "move";
  if (!moving) await admitCopy(db, user, undefined, false);
  return sheetTransaction(db, async (tx) => {
    await lockSheets(tx,from,to);
    const source = await snapshot(tx, from, user, false);
    const target = from === to ? source : await snapshot(tx, to, user, false);
    if (
      !source ||
      !target ||
      source.role === "READER" ||
      target.role === "READER"
    )
      throw new Validation("Write access to both characters is required.");
    if (source.sheet.revision !== revision)
      throw new Validation(
        "The source has changed. Reopen the editor to migrate the latest version.",
      );
    const cats = source.cats.filter((c) => kind === "Category" && c.id === id);
    const groups = source.groups.filter((s) =>
      kind === "Section"
        ? s.id === id
        : cats.some((c) => c.id === s.categoryId),
    );
    const included = new Set(groups.map((s) => s.id));
    function rows<T extends { id: number; sectionId: number }>(
      items: T[],
      type: Kind,
    ) {
      return items.filter(
        (r) => included.has(r.sectionId) || (kind === type && r.id === id),
      );
    }
    const part: Content = {
      cats,
      groups,
      stats: rows(source.stats, "Statistic"),
      vars: rows(source.vars, "Variable"),
      feats: rows(source.feats, "Feature"),
      actions: rows(source.actions, "Event"),
    };
    const attrs = [...part.stats, ...part.vars];
    const item = attrs[0] ?? part.feats[0] ?? part.actions[0];
    const categoryIds = new Map<number, number>(),
      sectionIds = new Map<number, number>();
    function unique(name: string, names: string[]) {
      const taken = new Set(names.map((n) => n.toLowerCase()));
      if (!taken.has(name.toLowerCase())) return name;
      if (moving)
        throw new Validation("That name is already in use at the destination.");
      let candidate = name + " (Copy)",
        n = 2;
      while (taken.has(candidate.toLowerCase()))
        candidate = name + " (Copy " + n++ + ")";
      return candidate;
    }
    const unchanged = () => {
      throw new Validation("Choose a different destination or use Copy.");
    };
    if (kind === "Category") {
      if (!cats.length) throw new Validation("Category unavailable.");
      if (moving && from === to) unchanged();
      cats[0].name = unique(
        cats[0].name,
        target.cats.map((c) => c.name),
      );
    } else if (kind === "Section") {
      if (!groups.length || !target.cats.some((c) => c.id === parent))
        throw new Validation("Choose a valid category.");
      if (moving && groups[0].categoryId === parent) unchanged();
      groups[0].name = unique(
        groups[0].name,
        target.groups.filter((s) => s.categoryId === parent).map((s) => s.name),
      );
      categoryIds.set(groups[0].categoryId, parent);
    } else {
      if (!item || !target.groups.some((s) => s.id === parent))
        throw new Validation("Choose a valid section.");
      if (moving && item.sectionId === parent) unchanged();
      sectionIds.set(item.sectionId, parent);
    }
    const identifiers = new Set(
      [...target.stats, ...target.vars].map((r) => r.identifier),
    );
    const renamed: string[] = [];
    if (!moving || from !== to)
      for (const attr of attrs) {
        if (!identifiers.has(attr.identifier)) continue;
        if (moving)
          throw new Validation("Identifier already in use: " + attr.identifier);
        let next = attr.identifier + "_copy",
          n = 2;
        while (
          identifiers.has(next) ||
          attrs.some((a) => a.identifier === next)
        )
          next = attr.identifier + "_copy" + n++;
        renamed.push(attr.identifier + " → " + next);
        attr.identifier = next;
        identifiers.add(next);
      }
    if (!moving) await copyContent(tx, to, part, categoryIds, sectionIds);
    else if (kind === "Category")
      await tx
        .update(categories)
        .set({ sheetId: to })
        .where(eq(categories.id, id));
    else if (kind === "Section")
      await tx
        .update(sections)
        .set({ categoryId: parent })
        .where(eq(sections.id, id));
    else {
      const table = elements[kind];
      await tx.update(table).set({ sectionId: parent }).where(eq(table.id, id));
    }
    for (const sheetId of new Set(moving ? [from, to] : [to])) {
      await tx
        .update(sheets)
        .set({ revision: sql`${sheets.revision}+1`, updatedAt: new Date() })
        .where(eq(sheets.id, sheetId));
      await readSheet(tx, sheetId, user, false, true);
    }
    return renamed;
  }, !moving, user);
}
