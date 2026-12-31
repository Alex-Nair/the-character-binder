import { lockSheets } from "@/db/auth-storage";
import { authWrite, type DB } from "@/db/auth-storage";
import { sheetBytes, lockBudget, saveBudget } from "@/db/storage";
import { spend } from "@/lib/storage";
import { exportPolicy } from "@/lib/server-policy";
import { snapshot } from "./data";
import { checkRevision } from "./sync";
import { backupChunks, backupStream } from "./backup-stream";
import { backupLimit } from "./backup-limit";
import { Validation } from "./mutate";

export class ArchiveOnly extends Validation {
  constructor() {
    super("This sheet exceeds the website's restore limit. You can download an archive for offline use only. Keep the original sheet.");
  }
}

// JSON escaping and field names can make a file larger than its logical charge.
// Count encoded bytes without joining the output or keeping a second copy.
export function fitsRestore(chunks: Iterable<string>, logical: number, limit = backupLimit) {
  if (logical > limit) return false;
  let bytes = 0;
  for (const part of chunks) {
    bytes += Buffer.byteLength(part);
    if (bytes > limit) return false;
  }
  return true;
}

export async function exportSheet(db: DB, actor: number, id: number, blueprint: boolean, archive = false) {
  const source = await authWrite(db, async tx => {
    await lockSheets(tx,id);
    if (!await checkRevision(tx, id, actor, blueprint))
      throw new Validation("Sheet unavailable.");
    const bytes = await sheetBytes(tx, id);
    if (!archive && bytes > backupLimit) throw new ArchiveOnly();
    const previous = await lockBudget(tx, actor, true);
    const now = Date.now();
    const next = spend(previous, bytes, now, exportPolicy, true);
    const sheet = await snapshot(tx, id, actor, blueprint);
    if (!sheet) throw new Validation("Sheet unavailable.");
    if (!archive && !fitsRestore(backupChunks(sheet), bytes)) {
      // Limit repeated size checks, but leave byte capacity for the archive.
      await saveBudget(tx, actor, spend(previous, 0, now, exportPolicy, true), true);
      return null;
    }
    await saveBudget(tx, actor, next, true);
    return sheet;
  });
  if (!source) throw new ArchiveOnly();
  return { name:source.sheet.name, stream:backupStream(source) };
}
