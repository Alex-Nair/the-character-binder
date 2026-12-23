import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { relations } from "../src/db/schema.ts";
import { listSheets } from "../src/lib/sheet/list.ts";

test("libraries separate owned, shared and inaccessible sheets by kind", async t => {
  const client = createClient({ url: ":memory:" });
  t.after(() => client.close());
  const db = drizzle({ client, relations });
  await client.executeMultiple(`
    CREATE TABLE users(id, username);
    CREATE TABLE sheets(id, owner_id, name, image, system, is_blueprint);
    CREATE TABLE sheet_access(sheet_id, user_id, write_access);
    INSERT INTO users VALUES (1,'Alex'), (2,'Lee');
    INSERT INTO sheets VALUES
      (1,1,'Zulu','',NULL,1), (2,1,'alpha','',NULL,1), (3,1,'alpha','',NULL,1),
      (4,2,'Zoo','',NULL,1), (5,2,'Arc','portrait',NULL,1), (6,2,'Private','',NULL,1),
      (7,1,'Knight','','Game',0), (8,2,'Rogue','','Game',0);
    INSERT INTO sheet_access VALUES (4,1,0),(5,1,1),(8,1,1),(6,3,1);
  `);
  const blueprints = await listSheets(db, 1, "blueprint");
  assert.deepEqual(blueprints.owned.map(row => row.id), [2,3,1]);
  assert.deepEqual(blueprints.shared.map(row => [row.id, row.owner, row.writeAccess]),
    [[5,"Lee",true],[4,"Lee",false]]);
  assert.equal(blueprints.shared[0].image, "portrait");
  const characters = await listSheets(db, 1, "character");
  assert.deepEqual(characters.owned.map(row => row.id), [7]);
  assert.deepEqual(characters.shared.map(row => row.id), [8]);
});
