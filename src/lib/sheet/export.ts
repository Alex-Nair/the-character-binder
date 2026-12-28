import { authWrite, type DB } from "@/db/auth-storage";
import { installStorage, sheetBytes } from "@/db/storage";
import { reserveExport } from "@/lib/storage";
import { snapshot } from "./data";
import { checkRevision } from "./sync";
import { backupStream } from "./backup-stream";
import { Validation } from "./mutate";

export async function exportSheet(db: DB, actor: number, id: number, blueprint: boolean) {
  await installStorage(db.$client);
  const source = await authWrite(db, async tx => {
    if (!await checkRevision(tx, id, actor, blueprint))
      throw new Validation("Sheet unavailable.");
    await reserveExport(tx, actor, await sheetBytes(tx, id));
    const sheet = await snapshot(tx, id, actor, blueprint);
    if (!sheet) throw new Validation("Sheet unavailable.");
    return sheet;
  });
  // Serialization and checksumming do not hold a writer lock.
  return { name:source.sheet.name, stream:backupStream(source) };
}
