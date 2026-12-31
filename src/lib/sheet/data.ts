import { storagePolicy } from "../server-policy";
import { evaluate } from "./runtime";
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
  events,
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
  persist = false,
) {
  const state = await snapshot(tx, id, user, blueprint);
  if (!state) return null;
  return renderSheet(state, persist ? tx : undefined);
}

export async function snapshot(
  tx: Tx,
  id: number,
  user: number,
  blueprint: boolean,
) {
  if (!Number.isSafeInteger(user) || user < 1) return null;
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
    .where(eq(categories.sheetId, id)).orderBy(categories.id);
  const groups = await tx
    .select()
    .from(sections)
    .where(inArray(sections.categoryId, tx.select({id:categories.id}).from(categories).where(eq(categories.sheetId,id)))).orderBy(sections.id);
  const ids = tx.select({id:sections.id}).from(sections).innerJoin(categories,eq(categories.id,sections.categoryId)).where(eq(categories.sheetId,id));
  const stats = await tx
    .select()
    .from(statistics)
    .where(inArray(statistics.sectionId, ids)).orderBy(statistics.id);
  const vars = await tx
    .select()
    .from(variables)
    .where(inArray(variables.sectionId, ids)).orderBy(variables.id);
  const feats = await tx
    .select()
    .from(features)
    .where(inArray(features.sectionId, ids)).orderBy(features.id);
  const actions = tx.query.events
    ? await tx.select().from(events).where(inArray(events.sectionId, ids)).orderBy(events.id)
    : [];
  return { sheet, role, access, cats, groups, stats, vars, feats, actions };
}
export async function renderSheet(
  state: NonNullable<Awaited<ReturnType<typeof snapshot>>>,
  tx?: Tx,
) {
  const { sheet, role, access, cats, groups, stats, vars, feats, actions } =
    state;
  const result = await evaluate({
    events: actions,
    sheet: {
      name: sheet.name,
      system: sheet.system,
      isBlueprint: sheet.isBlueprint,
    },
    categories: cats,
    sections: groups,
    features: feats,
    attributes: [
      ...stats.map((a) => ({
        ...a,
        stat: true,
        hasMax: a.hasMaximum,
        hidden: false,
      })),
      ...vars.map((a) => ({
        ...a,
        stat: false,
        hasMax: a.hasMaximum,
        value: 0,
      })),
    ],
  });
  const attrs = new Map(result.attributes.map((a) => [a.identifier, a]));
  const rendered = new Map(result.features.map((f) => [f.id, f]));
  if (tx && !sheet.isBlueprint && role !== "READER" && !result.errors.length) {
    for (const stat of stats) {
      const { value, assignedMax } = attrs.get(stat.identifier)!;
      // A placeholder maximum must not erase saved resources during unrelated edits.
      if (assignedMax && value !== stat.value)
        await tx
          .update(statistics)
          .set({ value })
          .where(eq(statistics.id, stat.id));
    }
  }
  const renderedEvents = new Map(result.events.map((e) => [e.id, e]));
  // Concealment is a display preference. Continue redacting scripts and diagnostics.
  const reader = role === "READER";
  return {
    sheet,
    restoreLimit: storagePolicy.hardBytes,
    role,
    access: access.sort(order),
    Category: cats.sort(order),
    Section: groups.sort(order),
    errors: reader ? [] : result.errors,
    messages: reader
      ? []
      : "messages" in result
        ? result.messages
        : result.errors,
    Statistic: stats
      .map((s) => {
        const a = attrs.get(s.identifier)!;
        return {
          ...s,
          value: a.value,
          maximum: a.max,
          concealed: a.hidden,
          displayName: a.name,
        };
      })
      .sort(order),
    Variable: vars
      .map((v) => {
        const a = attrs.get(v.identifier)!;
        return {
          ...v,
          calculated: a.value,
          maximum: a.max,
          concealed: a.hidden,
          displayName: a.name,
        };
      })
      .sort(order),
    Event: actions
      .map((e) => {
        const view = renderedEvents.get(e.id)!;
        return {
          ...e,
          concealed: e.hidden,
          displaySubtitle: view.subtitle,
          displayDescription: view.description,
          ...(reader
            ? {
                functionCode: "",
                subtitle: view.subtitle,
                description: view.description,
              }
            : {}),
        };
      })
      .sort(order),
    Feature: feats
      .map((f) => {
        const view = rendered.get(f.id)!;
        return {
          ...f,
          concealed: view.hidden,
          displaySubtitle: view.subtitle,
          displayDescription: view.description,
          ...(reader
            ? {
                functionCode: "",
                subtitle: view.subtitle,
                description: view.description,
              }
            : {}),
        };
      })
      .sort(order),
  };
}
export type Sheet = NonNullable<Awaited<ReturnType<typeof readSheet>>>;
