import { validId } from "@/db/id";
import { executeEvent } from "./event";
import { and, eq, sql } from "drizzle-orm";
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
import type { Sheet, Tx } from "./data";
import { kinds, states, icons, colours, clamp } from "./options";

export class Validation extends Error {
  constructor(
    message: string,
    public field = "",
  ) {
    super(message);
  }
}
const tables = {
  Category: categories,
  Section: sections,
  Statistic: statistics,
  Variable: variables,
  Feature: features,
  Event: events,
};

export async function mutate(
  tx: Tx,
  data: Sheet,
  form: FormData,
  logs: string[] = [],
) {
  const { sheet, role } = data;
  function text(key: string) {
    const v = form.get(key);
    if (v !== null && typeof v !== "string")
      throw new Validation("Invalid field.", key);
    return v ?? "";
  }
  function required(key: string) {
    const value = text(key).trim();
    if (!value) throw new Validation("This field is required.", key);
    return value;
  }
  function number(key: string, integer = false) {
    const value = Number(required(key));
    if (key === "user" && !validId(value)) throw new Validation("Invalid user.");
    if (!Number.isFinite(value) || (integer && !Number.isSafeInteger(value)))
      throw new Validation(
        integer ? "Enter a whole number." : "Enter a number.",
        key,
      );
    return value;
  }
  function choice<T extends string>(key: string, list: readonly T[]) {
    const value = list.find((item) => item === text(key));
    if (value === undefined)
      throw new Validation("Choose a valid option.", key);
    return value;
  }
  function confirm(name: string) {
    if (text("confirm") !== name)
      throw new Validation("Enter the exact name to confirm.", "confirm");
  }
  const action = text("action");
  if (role === "READER") throw new Validation("Write access required.");
  if (sheet.isBlueprint && ["value", "toggle", "execute"].includes(action))
    throw new Validation("This action is unavailable on blueprints.");
  if (["destroy", "share", "remove"].includes(action)) {
    if (role !== "OWNER") throw new Validation("Owner access required.");
    if (action === "destroy") {
      confirm(sheet.name);
      await tx.delete(sheets).where(eq(sheets.id, sheet.id));
      return;
    }
    if (action === "remove") {
      await tx
        .delete(sheetAccess)
        .where(
          and(
            eq(sheetAccess.sheetId, sheet.id),
            eq(sheetAccess.userId, number("user", true)),
          ),
        );
      return;
    }
    const [user] = await tx
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.username} collate "pg_c_utf8") = lower(${required("username")} collate "pg_c_utf8")`);
    if (!user || user.id === sheet.ownerId)
      throw new Validation(
        "Choose an existing user other than yourself.",
        "username",
      );
    const writeAccess = form.has("writeAccess");
    await tx
      .insert(sheetAccess)
      .values({ sheetId: sheet.id, userId: user.id, writeAccess })
      .onConflictDoUpdate({
        target: [sheetAccess.userId, sheetAccess.sheetId],
        set: { writeAccess },
      });
    return;
  }
  if (action === "metadata") {
    const field = choice("field", ["name", "system", "image"] as const);
    if (sheet.isBlueprint && field === "system")
      throw new Validation("Blueprints have no system.");
    await tx
      .update(sheets)
      .set({
        [field]: field === "image" ? text(field).trim() : required(field),
      })
      .where(eq(sheets.id, sheet.id));
    return;
  }
  const kind = choice("kind", kinds);
  const id = form.has("id") ? number("id", true) : undefined;
  const row = data[kind].find((r) => r.id === id);
  if (id !== undefined && !row)
    throw new Validation("This entry no longer exists.");
  if (action === "relocate") {
    if (sheet.isBlueprint && kind === "Section" && row && "categoryId" in row) {
      const categoryId = number("categoryId", true);
      if (categoryId === row.categoryId || !data.Category.some(c => c.id === categoryId))
        throw new Validation("Choose another category in this blueprint.");
      if (data.Section.some(s => s.categoryId === categoryId && s.name.toLowerCase() === row.name.toLowerCase()))
        throw new Validation("That category already has a section with this name.");
      await tx.update(sections).set({ categoryId }).where(eq(sections.id, row.id));
      return;
    }
    if (kind === "Category" || kind === "Section" ||
        !row || !("sectionId" in row))
      throw new Validation("Only character elements can be dragged.");
    const source = data.Section.find(s => s.id === row.sectionId);
    const sectionId = number("sectionId", true);
    const destination = data.Section.find(s => s.id === sectionId);
    if (!source || !destination || source.id === sectionId)
      throw new Validation("Choose another section in the same category or blueprint.");
    if (!sheet.isBlueprint && (source.categoryId !== number("categoryId", true) ||
        destination.categoryId !== source.categoryId))
      throw new Validation("Choose another section in the same category.");
    const table = tables[kind];
    await tx.update(table).set({ sectionId }).where(eq(table.id, row.id));
    return;
  }
  if (action === "execute" && kind === "Event" && id) {
    const result = await executeEvent(tx, data, id, form, logs);
    if (result) throw new Validation(result);
    return;
  }
  if (action === "delete" && row) {
    if (kind === "Category" || kind === "Section") confirm(row.name);
    const table = tables[kind];
    await tx.delete(table).where(eq(table.id, row.id));
    return;
  }
  if (action === "value" && kind === "Statistic" && row && "value" in row) {
    const maximum = row.hasMaximum ? row.maximum : Infinity;
    const entered = number("value");
    if (
      row.type === "PERCENTAGE" &&
      (entered < 0 || entered > 100 || maximum <= 0)
    )
      throw new Validation(
        "Percentage must be between 0 and 100 with a positive maximum.",
        "value",
      );
    const input =
      row.type === "PERCENTAGE" ? (entered / 100) * maximum : entered;
    const mode = choice("mode", ["Set", "Add", "Subtract"] as const);
    if (row.hasMaximum && (input < 0 || (mode === "Set" && input > maximum)))
      throw new Validation("Enter a value within range.", "value");
    const value =
      mode === "Set" ? input : row.value + (mode === "Add" ? input : -input);
    if (!Number.isFinite(value)) throw new Validation("Enter a finite value.");
    await tx
      .update(statistics)
      .set({ value: row.hasMaximum ? clamp(value, maximum) : value })
      .where(eq(statistics.id, row.id));
    return;
  }
  if (
    action === "toggle" &&
    kind === "Feature" &&
    row &&
    "activationState" in row
  ) {
    if (!["ENABLED", "DISABLED"].includes(row.activationState))
      throw new Validation("This feature is locked.");
    await tx
      .update(features)
      .set({ activationState: form.has("enabled") ? "ENABLED" : "DISABLED" })
      .where(eq(features.id, row.id));
    return;
  }
  if (action !== "save") throw new Validation("Invalid action.");
  const name = required("name");
  const icon = choice("icon", ["", ...icons]);
  const duplicate = (r: { id: number; name: string }) =>
    r.id !== id && r.name.toLowerCase() === name.toLowerCase();
  if (kind === "Category") {
    if (name.toLowerCase() === "metadata" || data.Category.some(duplicate))
      throw new Validation("Choose a different category name.", "name");
    const fields = {
      sheetId: sheet.id,
      name,
      icon,
      sortOrder: number("sortOrder", true),
    };
    if (id)
      return void (await tx
        .update(categories)
        .set(fields)
        .where(eq(categories.id, id)));
    return (await tx.insert(categories).values(fields).returning())[0].id;
  }
  const colour = choice("colour", Object.keys(colours));
  const categoryId =
    sheet.isBlueprint && kind !== "Section"
      ? undefined
      : number("categoryId", true);
  if (
    categoryId !== undefined &&
    !data.Category.some((c) => c.id === categoryId)
  )
    throw new Validation("Invalid category.");
  if (kind === "Section" && categoryId !== undefined) {
    if (
      !sheet.isBlueprint &&
      row &&
      (!("categoryId" in row) || row.categoryId !== categoryId)
    )
      throw new Validation("Invalid section.");
    if (data.Section.some((s) => s.categoryId === categoryId && duplicate(s)))
      throw new Validation("Choose a different section name.", "name");
    const fields = {
      categoryId,
      name,
      icon,
      colour,
      sortOrder: number("sortOrder", true),
    };
    if (id) await tx.update(sections).set(fields).where(eq(sections.id, id));
    else await tx.insert(sections).values(fields);
    return;
  }
  const sectionId = number("sectionId", true);
  const validSection = (key: number) =>
    data.Section.some(
      (s) => s.id === key && (sheet.isBlueprint || s.categoryId === categoryId),
    );
  if (
    !validSection(sectionId) ||
    (row && (!("sectionId" in row) || !validSection(row.sectionId)))
  )
    throw new Validation("Choose a section in this category.", "sectionId");
  const base = {
    sectionId,
    name,
    icon,
    colour,
    sortOrder: number("sortOrder", true),
  };
  const hidden = form.has("hidden");
  if (kind === "Event") {
    const fields = {
      ...base,
      hidden,
      subtitle: text("subtitle"),
      description: text("description"),
      functionCode: text("functionCode"),
      hideDescription: form.has("hideDescription"),
    };
    if (id) await tx.update(events).set(fields).where(eq(events.id, id));
    else await tx.insert(events).values(fields);
    return;
  }
  if (kind === "Feature") {
    const fields = {
      ...base,
      hidden,
      subtitle: text("subtitle"),
      description: text("description"),
      functionCode: text("functionCode"),
      hideDescription: form.has("hideDescription"),
      activationState: choice("activationState", states),
      executionOrder: number("executionOrder", true),
    };
    if (id) await tx.update(features).set(fields).where(eq(features.id, id));
    else await tx.insert(features).values(fields);
    return;
  }
  const identifier = required("identifier");
  if (!/^[a-z_][a-z0-9_]*$/.test(identifier))
    throw new Validation(
      "Use lowercase letters, digits and underscores. Start with a letter or underscore.",
      "identifier",
    );
  for (const key of ["Statistic", "Variable"] as const) {
    if (
      data[key].some(
        (r) => r.identifier === identifier && (key !== kind || r.id !== id),
      )
    )
      throw new Validation(
        "This identifier is already used on this sheet.",
        "identifier",
      );
  }
  const hasMaximum = form.has("hasMaximum");
  const bar = form.has("bar");
  if (bar && !hasMaximum) throw new Validation("Bars require a maximum.");
  const fields = {
    ...base,
    identifier,
    hasMaximum,
    bar,
    type: hasMaximum ? choice("type", ["STANDARD", "PERCENTAGE"]) : "STANDARD",
  };
  if (kind === "Statistic") {
    if (id)
      await tx.update(statistics).set(fields).where(eq(statistics.id, id));
    else await tx.insert(statistics).values({ ...fields, value: 0 });
  } else {
    if (id)
      await tx
        .update(variables)
        .set({ ...fields, hidden })
        .where(eq(variables.id, id));
    else await tx.insert(variables).values({ ...fields, hidden });
  }
}
