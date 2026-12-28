import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { readSheet } from "../../src/lib/sheet/data.ts";
test("hidden calculations run for readers, no reader writes, no persisted failure clamps", async () => {
  const client = createClient({ url: "file::memory:" });
  try {
    const db = drizzle({ client });
    await client.executeMultiple(`
create table sheets(id,owner_id,name,image,system,is_blueprint,created_at,updated_at,revision);
create table users(id,username);
create table sheet_access(sheet_id,user_id,write_access);
create table categories(id,sheet_id,name,icon,sort_order);
create table sections(id,category_id,name,icon,sort_order,colour);
create table statistics(id,section_id,name,identifier,icon,colour,sort_order,has_maximum,type,bar,value);
create table variables(id,section_id,name,identifier,icon,colour,sort_order,has_maximum,type,bar,hidden);
create table features(id,section_id,name,icon,colour,sort_order,activation_state,subtitle,description,function_code,execution_order,hidden,hide_description);
insert into sheets values(1,1,'Test','','Test',0,0,0,0);
insert into sheet_access values(1,2,0);
insert into categories values(1,1,'Main','',0);
insert into sections values(1,1,'Base','',0,'White');
insert into statistics values(1,1,'Life','hp','','White',0,1,'STANDARD',0,80);
insert into features values(1,1,'Core','','White',0,'ALWAYS ENABLED','','','hp=42',0,1,0);`);
    const read = (user) =>
      db.transaction((tx) => readSheet(tx, 1, user, false, true));
    const value = async () =>
      (await client.execute("select value from statistics")).rows[0].value;
    const reader = await read(2);
    assert.equal(reader.Statistic[0].value, 42);
    assert.equal(reader.Feature.length, 1);
    assert.equal(reader.Feature[0].concealed, true);
    assert.equal(reader.Feature[0].functionCode, "");
    assert.equal(await value(), 80);
    await client.execute("update features set function_code='hp=5;bad++'");
    assert.deepEqual((await read(1)).errors.map(e => e.message), ["Unknown reference: bad"]);
    assert.equal(await value(), 80);
    await client.execute("update features set function_code=''");
    await read(1);
    assert.equal(await value(), 80);
    await client.execute("update features set function_code='hp=40'");
    await read(1);
    assert.equal(await value(), 40);
  } finally {
    client.close();
  }
});
