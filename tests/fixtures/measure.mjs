import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { relations } from "../../src/db/schema.ts";
import { installStorage, refreshSheets, sheetBytes } from "../../src/db/storage.ts";
import { createSheet } from "../../src/lib/sheet/create-character.ts";
import { snapshot } from "../../src/lib/sheet/data.ts";
import { encodeBackup, decodeBackup } from "../../src/lib/sheet/backup.ts";
import { seed } from "./sheets.mjs";
import { barbarian, fields } from "./barbarian.mjs";

const client = createClient({ url:"file::memory:" });
try {
  await seed(client);
  await installStorage(client);
  const db = drizzle({ client, relations });
  for (const detail of [0,1,2]) {
    const {id} = await db.transaction(async tx => {
      const sheet = await createSheet(tx, fields, barbarian(detail));
      await refreshSheets(tx);
      return sheet;
    });
    const source = await db.transaction(tx=>snapshot(tx,id,1,false));
    const json = encodeBackup(source);
    decodeBackup(json,false);
    console.log({detail, logical:await sheetBytes(db,id), backup:Buffer.byteLength(json)});
  }
} finally { client.close(); }
