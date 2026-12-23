import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { relations } from "../src/db/schema.ts";
import { readSheet } from "../src/lib/sheet/data.ts";
import { previewEvent } from "../src/lib/sheet/event.ts";
import { checkRevision, writeSheet } from "../src/lib/sheet/sync.ts";
import { original } from "../src/lib/sheet/version.ts";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BlueprintTree } from "../src/components/sheet/blueprint-tree.tsx";
import { Editor } from "../src/components/sheet/editor.tsx";

import { insertCharacter } from "../src/lib/sheet/create-character.ts";

async function seed(client) {
  await client.executeMultiple(`
PRAGMA foreign_keys=ON;
create table sheets(id integer primary key,owner_id,name,image,system,is_blueprint,created_at,updated_at,revision integer default 0);
create table users(id integer primary key,username);
create table sheet_access(sheet_id,user_id,write_access);
create table categories(id integer primary key,sheet_id,name,icon,sort_order);
create table sections(id integer primary key,category_id,name,icon,sort_order,colour);
create table statistics(id integer primary key,section_id,name,identifier,icon,colour,sort_order,has_maximum,type,bar,value);
create table variables(id integer primary key,section_id,name,identifier,icon,colour,sort_order,has_maximum,type,bar,hidden);
create table features(id integer primary key,section_id,name,icon,colour,sort_order,activation_state,subtitle,description,function_code,execution_order,hidden,hide_description);
create table events(id integer primary key,section_id references sections(id) on delete cascade,name,icon,colour,sort_order,subtitle,description,function_code,hidden,hide_description);
insert into sheets values(1,1,'Test','',NULL,1,0,0,0);
insert into sheet_access values(1,2,0),(1,3,1);
insert into sheets values(2,1,'Character','','Game',0,0,0,0);
insert into categories values(2,1,'Extra','',1);
insert into sections values(2,2,'Base','',0,'Blue');
insert into categories values(1,1,'Main','',0);
insert into sections values(1,1,'Base','',0,'White');
insert into statistics values(1,1,'Life','hp','','White',0,1,'STANDARD',0,80);
insert into features values(1,1,'Core','','White',0,'ALWAYS ENABLED','','','hp=100',0,1,0);`);
}

test("blueprint permissions, layout, placement, conflicts and isolated event previews", async () => {
  const client = createClient({ url: "file::memory:" });
  try {
    const db = drizzle({ client, relations });
    await seed(client);
    const read = (user) => db.transaction((tx) => readSheet(tx, 1, user, true));
    const owner = await read(1),
      reader = await read(2),
      writer = await read(3);
    assert.equal(await read(4), null);
    assert.equal(await checkRevision(db, 1, 1, false), null);
    assert.equal(await checkRevision(db, 2, 1, true), null);
    assert.equal(await db.transaction((tx) => readSheet(tx, 2, 1, true)), null);
    assert.equal(
      await db.transaction((tx) => readSheet(tx, 1, 1, false)),
      null,
    );
    const save = (user, data, fields) => {
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) form.set(key, value);
      form.set("original", original(data, form));
      return writeSheet(db, 1, user, form, [], true);
    };
    const event = {
      kind: "Event",
      action: "save",
      name: "Damage",
      sectionId: 1,
      sortOrder: 0,
      icon: "",
      colour: "Red",
      functionCode: "param amount: number\nhp-=amount;log(hp)",
    };
    await assert.rejects(save(2, reader, event), /Write access/);
    await assert.rejects(
      save(3, writer, { action: "destroy", confirm: "Test" }),
      /Owner/,
    );
    await assert.rejects(
      save(3, writer, { action: "metadata", field: "system", system: "Game" }),
      /system/,
    );
    await assert.rejects(
      save(3, writer, { ...event, sectionId: 99 }),
      /section/,
    );
    const created = (await save(3, writer, event)).data;
    assert.equal(created.errors.length, 0);
    const form = new FormData();
    form.set("param.amount", "5");
    assert.deepEqual(await previewEvent(created, 1, form), {
      error: "",
      logs: ["75"],
    });
    form.set("draft", 'log("before");hp-=5;1/0');
    const failed = await previewEvent(created, 1, form);
    assert.ok(failed.error);
    assert.deepEqual(failed.logs, ["before"]);
    assert.equal((await read(1)).Statistic[0].value, 80);
    assert.equal((await checkRevision(db, 1, 3, true)).revision, 1);
    await assert.rejects(
      save(3, created, { action: "execute", kind: "Event", id: 1 }),
      /unavailable/,
    );
    await assert.rejects(
      save(3, created, {
        action: "value",
        kind: "Statistic",
        id: 1,
        mode: "Set",
        value: 9,
      }),
      /unavailable/,
    );
    const guest = await read(2);
    assert.ok((await previewEvent(guest, 1, form)).error);
    const tree = (data) =>
      renderToStaticMarkup(
        React.createElement(BlueprintTree, { data, edit() {}, test() {} }),
      );
    assert.match(tree(guest), /Core/);
    assert.doesNotMatch(tree(guest), /Edit |Test<|hp=100/);
    assert.match(tree(created), />Test</);
    const editor = renderToStaticMarkup(
      React.createElement(Editor, {
        kind: "Event",
        categories: owner.Category,
        sections: owner.Section,
      }),
    );
    assert.match(editor, /Main: Base/);
    assert.match(editor, /Extra: Base/);
    const moved = await save(1, created, { ...event, id: 1, sectionId: 2 });
    assert.equal(moved.data.Event[0].sectionId, 2);
    assert.equal((await save(3, created, { ...event, id: 1 })).conflict, true);
    await assert.rejects(
      save(1, moved.data, {
        action: "delete",
        kind: "Section",
        id: 2,
        confirm: "wrong",
      }),
      /exact name/,
    );
    assert.equal(
      (
        await save(1, moved.data, {
          action: "delete",
          kind: "Section",
          id: 2,
          confirm: "Base",
        })
      ).data.Event.length,
      0,
    );
  } finally {
    client.close();
  }
});

test("reader creates an independent character with working scripts and no inherited grants", async (t) => {
  const client = createClient({ url: "file::memory:" });
  t.after(() => client.close());
  const db = drizzle({ client, relations });
  await seed(client);
  await client.executeMultiple(`
    insert into variables values(1,2,'Armour','armour','Shield','Blue',2,0,'STANDARD',0,1);
    insert into events values(1,2,'Damage','Sword','Red',3,'Hit','Strike','hp-=5',0,1);
  `);
  const fields = {
    ownerId: 2,
    name: "Ada",
    image: "portrait",
    system: "Custom",
  };
  const create = (id) => insertCharacter(db, fields, id);
  const read = (id, user = 2) =>
    db.transaction((tx) => readSheet(tx, id, user, false));
  assert.equal(await create(2), null);
  assert.equal(await create(999), null);
  const blank = await create(null);
  assert.equal((await read(blank.id)).Category.length, 0);
  const { id } = await create(1);
  const copy = await read(id);
  assert.equal(copy.role, "OWNER");
  assert.equal(await read(id, 1), null);
  assert.equal(await read(id, 3), null);
  for (const [key, value] of Object.entries(fields))
    assert.equal(copy.sheet[key], value);
  assert.deepEqual(
    copy.Category.map((c) => c.name),
    ["Main", "Extra"],
  );
  const extra = copy.Section.find((s) => s.categoryId === copy.Category[1].id);
  assert.equal(copy.Variable[0].sectionId, extra.id);
  assert.equal(copy.Variable[0].hidden, true);
  assert.equal(copy.Event[0].sectionId, extra.id);
  assert.equal(copy.Feature[0].functionCode, "hp=100");
  assert.equal(copy.Statistic[0].maximum, 100);
  const form = new FormData();
  form.set("action", "execute");
  form.set("kind", "Event");
  form.set("id", String(copy.Event[0].id));
  form.set("original", original(copy, form));
  const result = await writeSheet(db, id, 2, form, []);
  assert.equal(result.data.Statistic[0].value, 75);
  assert.equal(
    (await db.transaction((tx) => readSheet(tx, 1, 1, true))).Statistic[0]
      .value,
    80,
  );
  await client.execute("delete from sheet_access where user_id=2");
  assert.equal(await create(1), null);
  assert.equal((await read(id)).Statistic[0].value, 75);
  await client.execute(
    "create trigger fail before insert on events begin select raise(abort,'copy failed'); end",
  );
  await assert.rejects(insertCharacter(db, { ...fields, ownerId: 1 }, 1));
  assert.equal(
    (await client.execute("select count(*) n from sheets")).rows[0].n,
    4,
  );
});
