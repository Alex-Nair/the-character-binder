import { z } from "zod";
import { backupChunks } from "./backup-stream";
import { createHash } from "node:crypto";
import { schemas, documentSchema, invalid } from "./backup-schema";
import { restoreStream } from "./restore-stream";
import type { Source, Content } from "./create-character";
import type { getDb } from "@/db";
import { Validation } from "./mutate";
import { installStorage } from "@/db/storage";
import { admit } from "../storage";
import { backupLimit, sizeError } from "./backup-limit";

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
  json: string | Request,
  blueprint: boolean,
) {
  await installStorage(db.$client);
  if (typeof json !== "string") return restoreStream(db,ownerId,json,blueprint);
  const wireBytes = Buffer.byteLength(json);
  checkSize(wireBytes);
  await admit(db, ownerId, null, wireBytes);
  const request = new Request("http://localhost/api/restore",{method:"POST",body:json});
  return restoreStream(db,ownerId,request,blueprint);
}
