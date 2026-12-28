import { z } from "zod";
import { backupChunks } from "./backup-stream";
import { createHash } from "node:crypto";
import { colours, icons, states } from "./options";
import { createSheet, type Source, type Content } from "./create-character";
import { sheetTransaction } from "./sync";
import type { getDb } from "@/db";
import { Validation } from "./mutate";
import { installStorage } from "@/db/storage";
import { admit } from "../storage";
import { backupLimit, sizeError } from "./backup-limit";

const text = z
  .string()
  .refine((s) => !s.includes("\0") && !/[\uD800-\uDFFF]/u.test(s));
const name = text.refine((s) => !!s.trim() && s === s.trim());
const id = z.int().positive();
const base = { id, name, icon: z.enum(["", ...icons]), sortOrder: z.int() };
const coloured = { ...base, colour: z.enum(Object.keys(colours)) };
const element = { ...coloured, sectionId: id };
const attribute = {
  ...element,
  identifier: z.string().regex(/^[a-z_][a-z0-9_]*$/),
  hasMaximum: z.boolean(),
  type: z.enum(["STANDARD", "PERCENTAGE"]),
  bar: z.boolean(),
};
const script = {
  ...element,
  hidden: z.boolean(),
  subtitle: text,
  description: text,
  functionCode: text,
  hideDescription: z.boolean(),
};
const schemas = {
  cats: z.strictObject(base),
  groups: z.strictObject({ ...coloured, categoryId: id }),
  stats: z.strictObject({ ...attribute, value: z.number() }),
  vars: z.strictObject({ ...attribute, hidden: z.boolean() }),
  feats: z.strictObject({
    ...script,
    activationState: z.enum(states),
    executionOrder: z.int(),
  }),
  actions: z.strictObject(script),
};
// Parse each row separately to stop at the first malformed record.
const records = z.array(z.unknown());
const documentSchema = z.strictObject({
  format: z.literal("the-character-binder"),
  version: z.literal(1),
  type: z.enum(["character", "blueprint"]),
  name,
  image: text,
  system: name.nullable(),
  cats: records,
  groups: records,
  stats: records,
  vars: records,
  feats: records,
  actions: records,
});
function invalid(): never {
  throw new Validation("Invalid or damaged sheet backup.");
}
function checksum(json: string) {
  return createHash("sha256").update(json).digest("hex");
}
function checkSize(size: number) {
  if (!size || size > backupLimit)
    throw new Validation(sizeError);
}
// In-memory convenience for fixtures and measurement. HTTP uses backupStream.
export function encodeBackup(source: Source) {
  return Array.from(backupChunks(source)).join("");
}

export function decodeBackup(json: string, blueprint: boolean) {
  checkSize(Buffer.byteLength(json));
  try {
    const envelope = z
      .strictObject({ sheet: documentSchema, checksum: z.string().length(64) })
      .parse(JSON.parse(json));
    const doc = envelope.sheet;
    if (doc.type !== (blueprint ? "blueprint" : "character"))
      throw new Validation(
        "Load this file in the " +
          (blueprint ? "Characters" : "Blueprints") +
          " library.",
      );
    if ((doc.system === null) !== blueprint) invalid();
    const catIds = new Set<number>(),
      sectionIds = new Set<number>(),
      names = new Set<string>(),
      identifiers = new Set<string>();
    function reserve<T>(set: Set<T>, key: T) {
      if (set.has(key)) invalid();
      set.add(key);
    }
    function parse<T extends { id: number }>(
      rows: unknown[],
      schema: z.ZodType<T>,
    ) {
      const ids = new Set<number>();
      return rows.map((raw) => {
        const row = schema.parse(raw);
        reserve(ids, row.id);
        if ("sectionId" in row && !sectionIds.has(Number(row.sectionId)))
          invalid();
        return row;
      });
    }
    const content: Content = {
      cats: parse(doc.cats, schemas.cats).map((row) => {
        catIds.add(row.id);
        if (row.name.toLowerCase() === "metadata") invalid();
        reserve(names, "c:" + row.name.toLowerCase());
        return { ...row, sheetId: 0 };
      }),
      groups: parse(doc.groups, schemas.groups).map((row) => {
        if (!catIds.has(row.categoryId)) invalid();
        sectionIds.add(row.id);
        reserve(names, row.categoryId + ":" + row.name.toLowerCase());
        return row;
      }),
      stats: parse(doc.stats, schemas.stats),
      vars: parse(doc.vars, schemas.vars),
      feats: parse(doc.feats, schemas.feats),
      actions: parse(doc.actions, schemas.actions),
    };
    for (const attr of [...content.stats, ...content.vars]) {
      reserve(identifiers, attr.identifier);
      if (!attr.hasMaximum && (attr.bar || attr.type === "PERCENTAGE"))
        invalid();
    }
    // Detect accidental changes. The checksum is not an authorization mechanism.
    if (checksum(JSON.stringify(doc)) !== envelope.checksum) invalid();
    return {
      content,
      fields: {
        name: doc.name,
        system: doc.system,
        image: doc.image,
        isBlueprint: blueprint,
      },
    };
  } catch (e) {
    if (e instanceof Validation) throw e;
    invalid();
  }
}

export async function restoreBackup(
  db: Awaited<ReturnType<typeof getDb>>,
  ownerId: number,
  json: string,
  blueprint: boolean,
) {
  const wireBytes = Buffer.byteLength(json);
  checkSize(wireBytes);
  await installStorage(db.$client);
  await admit(db, ownerId, null, wireBytes);
  const { content, fields } = decodeBackup(json, blueprint);
  // Count a conservative lower bound from validated rows before SQL insertion.
  let bytes = 24;
  for (const rows of Object.values(content)) {
    for (const row of rows) {
      bytes += 24;
      for (const value of Object.values(row))
        if (typeof value === "string") bytes += Buffer.byteLength(value);
    }
  }
  await admit(db, ownerId, ownerId, bytes);
  return sheetTransaction(db, (tx) =>
    createSheet(tx, { ...fields, ownerId }, content),
    true, ownerId, wireBytes,
  );
}
