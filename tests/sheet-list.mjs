import test from "node:test";
import assert from "node:assert/strict";
import { database } from "./fixtures/database.mjs";
import { listSheets } from "../src/lib/sheet/list.ts";

test("libraries separate owned, shared and inaccessible sheets by kind", async t => {
  const {client,db} = await database(t);
  await client.query(`
    INSERT INTO users(username,email) VALUES ('Alex','a'),('Lee','b'),('Other','c');
    insert into sheets(id,owner_id,name,image,system,is_blueprint) values
      (1,1,'Zulu','',NULL,true), (2,1,'alpha','',NULL,true), (3,1,'alpha','',NULL,true),
      (4,2,'Zoo','',NULL,true), (5,2,'Arc','portrait',NULL,true), (6,2,'Private','',NULL,true),
      (7,1,'Knight','','Game',false), (8,2,'Rogue','','Game',false);
    insert into sheet_access(sheet_id,user_id,write_access) values (4,1,false),(5,1,true),(8,1,true),(6,3,true);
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
