import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { relations } from "../../src/db/schema.ts";
import { readSheet } from "../../src/lib/sheet/data.ts";
import { mutate } from "../../src/lib/sheet/mutate.ts";

test("Events respect permissions, persist on demand, recalculate and roll back errors", async () => {
  const client = createClient({ url: "file::memory:" });
  try {
    const db = drizzle({ client, relations });
    await client.executeMultiple(`
PRAGMA foreign_keys=ON;
create table sheets(id,owner_id,name,image,system,is_blueprint,created_at,updated_at,revision);
create table users(id,username);
create table sheet_access(sheet_id,user_id,write_access);
create table categories(id,sheet_id,name,icon,sort_order);
create table sections(id integer primary key,category_id,name,icon,sort_order,colour);
create table statistics(id,section_id,name,identifier,icon,colour,sort_order,has_maximum,type,bar,value);
create table variables(id,section_id,name,identifier,icon,colour,sort_order,has_maximum,type,bar,hidden);
create table features(id,section_id,name,icon,colour,sort_order,activation_state,subtitle,description,function_code,execution_order,hidden,hide_description);
create table events(id integer primary key,section_id references sections(id) on delete cascade,name,icon,colour,sort_order,subtitle,description,function_code,hidden,hide_description);
insert into sheets values(1,1,'Test','','Test',0,0,0,0);
insert into sheet_access values(1,2,0),(1,3,1);
insert into categories values(1,1,'Main','',0);
insert into sections values(1,1,'Base','',0,'White');
insert into statistics values(1,1,'Life','hp','','White',0,1,'STANDARD',0,80);
insert into features values(1,1,'Core','','White',0,'ALWAYS ENABLED','','','hp=100',0,1,0);`);
    const apply = (user, fields = {}) =>
      db.transaction(async (tx) => {
        const data = await readSheet(tx, 1, user, false);
        const form = new FormData();
        for (const [k, v] of Object.entries({ kind: "Event", ...fields }))
          form.set(k, v);
        await mutate(tx, data, form);
        return readSheet(tx, 1, user, false, true);
      });
    const create = {
      action: "save",
      sectionId: 1,
      categoryId: 1,
      name: "Take Damage",
      colour: "Red",
      icon: "",
      sortOrder: -2,
      description: "HP {hp}",
      functionCode: "param amount: number\nhp-=amount",
    };
    const run = { action: "execute", id: 1, "param.amount": 12.5 };
    const initial = await apply(1, create);
    assert.equal(initial.Event[0].displayDescription, "HP 80");
    const reader = await db.transaction((tx) => readSheet(tx, 1, 2, false));
    assert.equal(reader.Event[0].functionCode, "");
    await assert.rejects(apply(2, run), /Write access/);
    await assert.rejects(apply(3, { ...run, id: 101 }), /no longer exists/);
    const updated = await apply(3, { ...run, functionCode: "hp=0" });
    assert.equal(updated.Statistic[0].value, 67.5);
    assert.equal(updated.Event[0].displayDescription, "HP 68");
    await apply(3, {
      ...create,
      id: 1,
      hidden: "on",
      functionCode: "hp=10; hp.max=1",
    });
    await assert.rejects(apply(3, run), /only change statistic/);
    const final = await db.transaction((tx) => readSheet(tx, 1, 2, false));
    assert.equal(final.Event.length, 1);
    assert.equal(final.Event[0].concealed, true);
    assert.equal(final.Event[0].functionCode, "");
    await assert.rejects(apply(2, run), /Write access required/);
    assert.equal(final.Statistic[0].value, 67.5);
    await client.execute("delete from sections");
    assert.equal((await client.execute("select * from events")).rows.length, 0);
  } finally {
    client.close();
  }
});
