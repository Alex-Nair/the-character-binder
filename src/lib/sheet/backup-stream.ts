import { createHash } from "node:crypto";
import type { Source } from "./create-character";
import { storagePolicy } from "../server-policy";

const chunk = storagePolicy.streamChars;

// Match JSON.stringify for flat database rows without encoding a giant field
// at once. Never split a UTF-16 pair between independently escaped pieces.
function* valueParts(value: unknown): Generator<string> {
  if (typeof value !== "string" || value.length <= chunk) {
    yield JSON.stringify(value);
    return;
  }
  yield '"';
  for (let offset = 0; offset < value.length;) {
    let end = Math.min(offset + chunk, value.length);
    if (end < value.length && /[\uD800-\uDBFF]/.test(value[end-1])) end--;
    yield JSON.stringify(value.slice(offset,end)).slice(1,-1);
    offset = end;
  }
  yield '"';
}

function* fields(row: object) {
  let first = true;
  for (const [key,value] of Object.entries(row)) {
    if (value === undefined) continue;
    yield (first ? "" : ",") + JSON.stringify(key) + ":";
    yield* valueParts(value);
    first = false;
  }
}

function* documentParts(source: Source) {
  const { name, image, system, isBlueprint } = source.sheet;
  yield "{";
  yield* fields({ format:"the-character-binder", version:1,
    type:isBlueprint ? "blueprint" : "character", name, image, system });
  const cats = new Map(source.cats.map((c,i)=>[c.id,i+1]));
  const groups = new Map(source.groups.map((g,i)=>[g.id,i+1]));
  for (const key of ["cats","groups","stats","vars","feats","actions"] as const) {
    yield ',"' + key + '":[';
    let i = 0;
    for (const row of source[key]) {
      yield i ? ",{" : "{";
      const id = ++i;
      if ("sheetId" in row) {
        yield* fields({ id, name:row.name, icon:row.icon, sortOrder:row.sortOrder });
      } else if ("categoryId" in row) {
        yield* fields({ ...row, id, categoryId:cats.get(row.categoryId) });
      } else {
        yield* fields({ ...row, id, sectionId:groups.get(row.sectionId) });
      }
      yield "}";
    }
    yield "]";
  }
  yield "}";
}

// Hash just the sheet, in the same order as the original version 1 encoder.
export function* backupChunks(source: Source) {
  const hash = createHash("sha256");
  yield '{"sheet":';
  let pending = "";
  for (const part of documentParts(source)) {
    pending += part;
    if (pending.length >= chunk) {
      hash.update(pending);
      yield pending;
      pending = "";
    }
  }
  hash.update(pending);
  yield pending + ',"checksum":"' + hash.digest("hex") + '"}';
}

export function backupStream(source: Source) {
  return streamChunks(backupChunks(source));
}

export function streamChunks(parts: Generator<string, void>) {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const item = parts.next();
      if (item.done) controller.close();
      else controller.enqueue(encoder.encode(item.value));
    },
    cancel() { parts.return(); },
  });
}
