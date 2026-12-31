import test from "node:test";
import assert from "node:assert/strict";
import { database } from "./fixtures/database.mjs";
import { readSheet } from "../src/lib/sheet/data.ts";
import { previewEvent } from "../src/lib/sheet/event.ts";
import { checkRevision, writeSheet } from "../src/lib/sheet/sync.ts";
import { original } from "../src/lib/sheet/version.ts";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BlueprintTree } from "../src/components/sheet/blueprint-tree.tsx";
import { Editor } from "../src/components/sheet/editor.tsx";

import { insertCharacter } from "../src/lib/sheet/create-character.ts";

import {seed} from "./fixtures/sheets.mjs";

test("blueprint permissions, layout, placement, conflicts and isolated event previews", async t => {
  const {client,db} = await database(t);
  {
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

  }
});

test("reader creates an independent character with working scripts and no inherited grants", async (t) => {
  const {client,db} = await database(t);
  await seed(client);
  await client.query(`
    insert into variables(id,section_id,name,identifier,icon,colour,sort_order,has_maximum,type,bar,hidden) values(1,2,'Armour','armour','Shield','Blue',2,false,'STANDARD',false,true); select setval('variables_id_seq',(select max(id) from variables));
    insert into events(id,section_id,name,icon,colour,sort_order,subtitle,description,function_code,hide_description,hidden) values(1,2,'Damage','Sword','Red',3,'Hit','Strike','hp-=5',false,true); select setval('events_id_seq',(select max(id) from events));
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
  await client.query("delete from sheet_access where user_id=2");
  assert.equal(await create(1), null);
  assert.equal((await read(id)).Statistic[0].value, 75);
  await client.query(
    "alter table events add constraint fail check(false) not valid",
  );
  await assert.rejects(insertCharacter(db, { ...fields, ownerId: 1 }, 1));
  assert.equal(
    (await client.query("select count(*)::int as n from sheets")).rows[0].n,
    4,
  );
});
