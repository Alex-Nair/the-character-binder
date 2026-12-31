import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { database } from "./fixtures/database.mjs";
import { snapshot } from "../src/lib/sheet/data.ts";
import { duplicate, migrate } from "../src/lib/sheet/transfer.ts";
import {
  encodeBackup,
  restoreBackup,
  decodeBackup,
} from "../src/lib/sheet/backup.ts";
import { seed } from "./fixtures/sheets.mjs";

async function setup(t) {
  const {client,db} = await database(t);
  await seed(client);
  await client.query(`
 insert into variables(id,section_id,name,identifier,icon,colour,sort_order,has_maximum,type,bar,hidden) values(1,2,'Armour','armour','Shield','Blue',2,false,'STANDARD',false,true); select setval('variables_id_seq',(select max(id) from variables));
 insert into events(id,section_id,name,icon,colour,sort_order,subtitle,description,function_code,hide_description,hidden) values(1,2,'Strike','Sword','Red',3,'Hit','Attack','hp-=5',false,true); select setval('events_id_seq',(select max(id) from events));
 insert into sheet_access(sheet_id,user_id,write_access) values(2,2,false),(2,3,true);
 insert into categories(id,sheet_id,name,icon,sort_order) values(3,2,'Other','',0); select setval('categories_id_seq',(select max(id) from categories));
 insert into sections(id,category_id,name,icon,sort_order,colour) values(3,3,'Head','',0,'Blue'); select setval('sections_id_seq',(select max(id) from sections));
 insert into sections(id,category_id,name,icon,sort_order,colour) values(4,3,'Feet','',0,'White'); select setval('sections_id_seq',(select max(id) from sections));
 insert into statistics(id,section_id,name,identifier,icon,colour,sort_order,has_maximum,type,bar,value) values(2,3,'Mana','mana','','Red',0,true,'STANDARD',false,18.5); select setval('statistics_id_seq',(select max(id) from statistics));
 insert into sheets(id,owner_id,name,image,system,is_blueprint) values(3,3,'Target','','Game',false); select setval('sheets_id_seq',(select max(id) from sheets));
 insert into categories(id,sheet_id,name,icon,sort_order) values(4,3,'Magic','',0); select setval('categories_id_seq',(select max(id) from categories));
 insert into sections(id,category_id,name,icon,sort_order,colour) values(5,4,'Resources','',0,'White'); select setval('sections_id_seq',(select max(id) from sections));`);
  const read = (id, user = 1, bp = false) =>
    db.transaction((tx) => snapshot(tx, id, user, bp));
  return { db, read, client };
}
test("readers clone either type and convert characters without copying access", async (t) => {
  const { db, read } = await setup(t);
  const form = new FormData();
  for (const [key, value] of Object.entries({
    name: "Duplicate",
    image: "picture",
    system: "New system",
  }))
    form.set(key, value);
  for (const [id, mode, bp] of [
    [1, "clone", true],
    [2, "clone", false],
    [2, "convert", true],
  ]) {
    const result = await duplicate(db, 2, id, mode, form);
    const copy = await read(result.id, 2, bp);
    assert.equal(copy.sheet.system, bp ? null : "New system");
    assert.equal(copy.sheet.ownerId, 2);
    assert.equal(copy.stats[0].value, id === 1 ? 80 : 18.5);
    assert.equal(copy.access.length, 0);
    assert.equal(await read(result.id, 1, bp), null);
  }
  assert.equal((await read(2)).sheet.name, "Character");
  await assert.rejects(duplicate(db, 4, 2, "clone", form));
  await assert.rejects(duplicate(db, 2, 1, "convert", form));
});
test("migration checks both grants, parent scope, revisions and copy collisions", async (t) => {
  const { db, read, client } = await setup(t);
  const request = {
    from: 2,
    to: 3,
    kind: "Statistic",
    id: 2,
    parent: 5,
    revision: 0,
    operation: "move",
  };
  await assert.rejects(migrate(db, 2, request));
  await assert.rejects(migrate(db, 1, request));
  await assert.rejects(migrate(db, 3, { ...request, parent: 1 }));
  await assert.rejects(migrate(db, 3, { ...request, to: 1 }));
  await assert.rejects(migrate(db, 3, { ...request, revision: 1 }));
  await migrate(db, 3, { ...request, to: 2, parent: 4 });
  assert.equal((await read(2)).stats[0].sectionId, 4);
  const category = {
    ...request,
    revision: 1,
    kind: "Category",
    id: 3,
    operation: "copy",
  };
  await migrate(db, 3, category);
  const target = await read(3, 3);
  assert.equal(target.stats[0].value, 18.5);
  assert.equal(
    target.groups.find((g) => g.id === target.stats[0].sectionId).name,
    "Feet",
  );
  assert.equal(target.sheet.revision, 1);
  const renamed = await migrate(db, 3, { ...category, to: 2 });
  assert.equal(renamed.length, 1);
  assert.equal((await read(2)).cats.length, 2);
  await assert.rejects(
    migrate(db, 3, { ...request, revision: 2 }),
    /Identifier/,
  );
  await client.query(
    "delete from sheet_access where sheet_id=2 and user_id=3",
  );
  await assert.rejects(migrate(db, 3, { ...request, revision: 2 }));
});
test("moving a section transfers its children once and updates both revisions", async (t) => {
  const { db, read } = await setup(t);
  await migrate(db, 3, {
    from: 2,
    to: 3,
    kind: "Section",
    id: 3,
    parent: 4,
    revision: 0,
    operation: "move",
  });
  const source = await read(2),
    target = await read(3, 3);
  assert.equal(source.stats.length, 0);
  assert.equal(target.stats.length, 1);
  assert.equal(source.sheet.revision, 1);
  assert.equal(target.sheet.revision, 1);
});
test("backup round trips preserve contents with fresh ownership and no sharing", async (t) => {
  const { db, read } = await setup(t);
  for (const [id, bp] of [
    [1, true],
    [2, false],
  ]) {
    const json = encodeBackup(await read(id, 2, bp));
    assert.doesNotMatch(json, /ownerId|sheetId|writeAccess|revision|createdAt/);
    await assert.rejects(
      async () => restoreBackup(db, 2, json, !bp),
      /library/,
    );
    const restored = await restoreBackup(db, 2, json, bp);
    const state = await read(restored.id, 2, bp);
    assert.equal(state.access.length, 0);
    assert.equal(state.role, "OWNER");
    assert.equal(encodeBackup(state), json);
  }
});
test("edited, malformed and mismatched backups fail even with recomputed checksums", async (t) => {
  const { read, db, client } = await setup(t);
  const good = encodeBackup(await read(1, 1, true));
  for (const change of [
    (s) => (s.ownerId = 1),
    (s) => (s.access = []),
    (s) => (s.version = 2),
    (s) => (s.system = "game"),
    (s) => (s.cats[0].sheetId = 1),
    (s) => (s.groups[0].categoryId = 99),
    (s) => (s.actions[0].sectionId = 55),
    (s) => (s.stats[0].identifier = s.vars[0].identifier),
    (s) => (s.feats[0].hidden = "false"),
    (s) => (s.feats[0].activationState = "other"),
    (s) => (s.stats[0].value = null),
    (s) => (s.vars[0].bar = true),
    (s) => (s.cats[0].name = "Metadata"),
    (s) => s.cats.push(s.cats[0]),
    (s) => (s.groups[0].colour = "url(foo)"),
    (s) => (s.actions[0].functionCode = {}),
    (s) => (s.actions[0].icon = "invalid"),
    (s) =>
      Object.defineProperty(s, "__proto__", { value: {}, enumerable: true }),
  ]) {
    const { sheet } = JSON.parse(good);
    change(sheet);
    const checksum = createHash("sha256")
      .update(JSON.stringify(sheet))
      .digest("hex");
    assert.throws(() =>
      decodeBackup(JSON.stringify({ sheet, checksum }), true),
    );
  }
  for (const bad of [
    "{",
    "null",
    "[]",
    good.replace("Life", "HP"),
    "x".repeat(1024 * 1024),
  ]) {
    await assert.rejects(async () => restoreBackup(db, 2, bad, true));
  }
  assert.equal(
    (await client.query("select count(*)::int as n from sheets")).rows[0].n,
    3,
  );
});
