import { JSONParser, TokenType } from "@streamparser/json";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { appendFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";
import type { DB } from "@/db/auth-storage";
import { admit } from "../storage";
import { uploadChunks } from "./backup-limit";
import { documentSchema, invalid, schemas } from "./backup-schema";
import { createSheet, copyContent, type Content } from "./create-character";
import { Validation } from "./mutate";
import { sheetTransaction } from "./sync";

type Kind = keyof typeof schemas;
const kinds = Object.keys(schemas) as Kind[];
const envelope = z.strictObject({ sheet:documentSchema, checksum:z.string().length(64) });

async function* lines(file: string) {
  const stream = createReadStream(file);
  const reader = createInterface({input:stream, crlfDelay:Infinity});
  try { yield* reader; }
  finally { reader.close(); stream.destroy(); }
}

// Stage only validated rows in private, server-named files. A network client
// never holds the SQLite writer lock. Cross-row checks use IDs, not whole rows.
export async function restoreStream(db: DB, owner: number, request: Request, blueprint: boolean, stagingRoot = tmpdir()) {
  const dir = await mkdtemp(join(stagingRoot,"binder-import-"));
  try {
    const file = (kind: Kind) => join(dir,kind);
    const ids = new Map(kinds.map(k=>[k,new Set<number>()]));
    const names = new Set<string>(), identifiers = new Set<string>();
    const parents = new Set<number>(), sections = new Set<number>();
    const pending = new Map<Kind,string[]>();
    let wire = 0, minimum = 24, depth = 0;
    let root: unknown;
    const parser = new JSONParser({stringBufferSize:65536,numberBufferSize:128});
    parser.onError = invalid;
    parser.onToken = ({token}) => {
      if (token === TokenType.LEFT_BRACE || token === TokenType.LEFT_BRACKET) {
        if (++depth > 4) invalid();
      } else if (token === TokenType.RIGHT_BRACE || token === TokenType.RIGHT_BRACKET) depth--;
    };
    parser.onValue = ({stack, value, parent, key}) => {
      if (stack.length === 0) { root = value; return; }
      if (stack.length === 1 && key !== "sheet" && key !== "checksum") invalid();
      if (stack.length === 2 && (stack[1].key !== "sheet" || typeof key !== "string" ||
          !Object.hasOwn(documentSchema.shape,key))) invalid();
      if (stack.length === 4 && (typeof key !== "string" || !parent ||
          Array.isArray(parent) || Object.keys(parent).length > 16)) invalid();
      if (stack.length !== 3) return;
      const kind = stack[2].key;
      if (stack[1].key !== "sheet" || !Array.isArray(parent) ||
          typeof kind !== "string" || !Object.hasOwn(schemas,kind)) invalid();
      const group = kind as Kind;
      const row: z.infer<typeof schemas.cats> &
        Partial<z.infer<typeof schemas.groups> & z.infer<typeof schemas.stats>> = schemas[group].parse(value);
      const known = ids.get(group)!;
      if (known.has(row.id)) invalid();
      known.add(row.id);
      if (row.sectionId !== undefined) sections.add(row.sectionId);
      else {
        const name = row.name.toLowerCase();
        const qualified = ("categoryId" in row ? row.categoryId : "category") + ":" + name;
        if (names.has(qualified)) invalid();
        names.add(qualified);
        if (row.categoryId !== undefined) parents.add(row.categoryId);
        else if (name === "metadata") invalid();
      }
      if (row.identifier !== undefined) {
        if (identifiers.has(row.identifier) || (!row.hasMaximum && (row.bar || row.type === "PERCENTAGE"))) invalid();
        identifiers.add(row.identifier);
      }
      minimum += 24;
      for (const field of Object.values(row))
        if (typeof field === "string") minimum += Buffer.byteLength(field);
      const batch = pending.get(group) ?? [];
      // Preserve property order for the v1 checksum. Zod can reorder keys.
      batch.push(JSON.stringify(value)+"\n");
      pending.set(group,batch);
      parent.length = 0;
    };

    for await (const part of uploadChunks(request)) {
      wire += Buffer.byteLength(part);
      try { parser.write(part); } catch { invalid(); }
      for (const [kind,batch] of pending)
        await appendFile(file(kind), batch.join(""), {mode:0o600});
      pending.clear();
    }
    if (!parser.isEnded) invalid();
    const parsed = envelope.safeParse(root);
    if (!parsed.success) invalid();
    const {sheet,checksum} = parsed.data;
    if (sheet.type !== (blueprint ? "blueprint" : "character"))
      throw new Validation("Load this file in the " + (blueprint ? "Characters" : "Blueprints") + " library.");
    if ((sheet.system === null) !== blueprint) invalid();
    for (const id of parents) if (!ids.get("cats")!.has(id)) invalid();
    for (const id of sections) if (!ids.get("groups")!.has(id)) invalid();
    const {format,version,type,name,image,system} = sheet;
    const hash = createHash("sha256");
    hash.update(JSON.stringify({format,version,type,name,image,system}).slice(0,-1));
    for (const kind of kinds) {
      hash.update(',"'+kind+'":[');
      let count = 0;
      if (ids.get(kind)!.size) for await (const line of lines(file(kind))) {
        if (count++) hash.update(",");
        hash.update(line);
      }
      if (count !== ids.get(kind)!.size) invalid();
      hash.update("]");
    }
    if (hash.update("}").digest("hex") !== checksum) invalid();
    await admit(db,owner,null,wire);
    await admit(db,owner,owner,minimum);
    return await sheetTransaction(db,async tx=>{
      const result = await createSheet(tx,{name,image,system,ownerId:owner,isBlueprint:blueprint},null);
      const cats = new Map<number,number>(), groups = new Map<number,number>();
      for (const kind of kinds) {
        if (!ids.get(kind)!.size) continue;
        const batch: Content = { cats:[], groups:[], stats:[], vars:[], feats:[], actions:[] };
        const rows: unknown[] = batch[kind];
        let bytes = 0, count = 0;
        async function flush() {
          await copyContent(tx,result.id,batch,cats,groups);
          rows.length = bytes = 0;
        }
        for await (const line of lines(file(kind))) {
          rows.push(JSON.parse(line));
          bytes += Buffer.byteLength(line);
          count++;
          if (rows.length >= 50 || bytes >= 262144) await flush();
        }
        if (rows.length) await flush();
        if (count !== ids.get(kind)!.size) invalid();
      }
      return result;
    },true,owner,wire);
  } finally {
    await rm(dir,{recursive:true,force:true,maxRetries:3});
  }
}
