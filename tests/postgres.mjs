import { test } from "node:test";
import assert from "node:assert/strict";
import { database } from "./fixtures/database.mjs";

test("independent attribute inserts, category moves and access revocation", async t => {
  const {client} = await database(t);
  const run = sql => client.query(sql);
  await run(`insert into users(username,email) values ('A','a'),('B','b');
    insert into sheets(owner_id,name,system) values(1,'A','Game'),(1,'B','Game');
    insert into categories(sheet_id,name) values(1,'Category'),(2,'Category');
    insert into sections(category_id,name,colour) values(1,'Main','White'),(2,'Other','White');`);
  const add = (kind,id) => run(`insert into ${kind}(section_id,name,identifier,colour) values(${id},'HP','hp','White')`);
  const races = await Promise.allSettled([add("statistics",1),add("variables",1)]);
  assert.equal(races.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(races.find(x=>x.status==="rejected").reason.code,"23505");
  await add("statistics",2);
  await assert.rejects(run("update categories set sheet_id=2 where id=1"), {code:"23505"});
  await run("insert into parties(owner_id,name,colour) values(2,'Team','White')");
  await assert.rejects(run("insert into character_party_links values(1,1)"),{code:"23514"});
  await run("insert into sheet_access(user_id,sheet_id) values(2,1); insert into character_party_links values(1,1); delete from sheet_access");
  assert.equal((await run("select * from character_party_links")).rowCount,0);
});

import { consistentRead, lockSheets, authWrite, afterCommit } from "../src/db/auth-storage.ts";
import { sql } from "drizzle-orm";

test("stable snapshot and ordered opposing sheet writes", async t => {
  const {db,client} = await database(t);
  await client.query("insert into users(username,email) values('A','a'); insert into sheets(owner_id,name,system) values(1,'A','D'),(1,'B','D')");
  await consistentRead(db, async tx => {
    const read = async () => (await tx.execute(sql.raw("select name from sheets where id=1"))).rows[0].name;
    assert.equal(await read(),"A");
    await client.query("update sheets set name='New' where id=1");
    assert.equal(await read(),"A");
  });
  await Promise.all([[1,2],[2,1]].map(ids => db.transaction(async tx=>{
    await lockSheets(tx,...ids);
    await tx.execute(sql.raw("update sheets set revision=revision+1"));
  })));
  assert.equal((await client.query("select * from sheets where revision=2")).rowCount,2);
});

test("UTF-8, high precision, time units and deletion cascades", async t => {
  const {client} = await database(t);
  const text = "Astral \u{1F30C} \u4E16\u754C";
  await client.query("insert into users(username,email) values('Owner','owner@example.org')");
  await assert.rejects(client.query("insert into users(username,email) values('OWNER','other@example.org')"),{code:"23505"});
  await assert.rejects(client.query("insert into users(username,email) values('Other','OWNER@example.org')"),{code:"23505"});
  await client.query("insert into sheets(owner_id,name,system) values (1,$1,'Game')",[text]);
  await client.query("insert into users(username,email) values(chr(196),'accent@example.org')");
  await assert.rejects(client.query("insert into users(username,email) values(chr(228),'case@example.org')"),{code:"23505"});
  const stamp = 1888888888123;
  await client.query("insert into sessions(user_id,token,expires_at) values(1,'test',$1)", [new Date(stamp)]);
  await client.query("insert into password_resets(user_id,token_hash,credential_binding,expires_at) values(1,'test','bind',$1)",[stamp]);
  await client.query("insert into categories(sheet_id,name) values(1,'Main'); insert into sections(category_id,name,colour) values(1,'Health','White')");
  await client.query("insert into statistics(section_id,name,colour,identifier,value) values(1,'HP','White','hp',$1)", [Math.PI]);
  const row=(await client.query("select name,value,sessions.expires_at as dt,password_resets.expires_at as ms from sheets cross join (select value from statistics) a cross join sessions cross join password_resets")).rows[0];
  assert.equal(row.value,Math.PI);
  assert.equal(row.name,text);
  assert.equal(row.dt.getTime(),stamp);
  assert.equal(Number(row.ms),stamp);
  await client.query("delete from users where id=1");
  for(const table of ["statistics","sheet_identifiers","sessions","password_resets","storage_items","storage_changes"])
    assert.equal((await client.query("select * from "+table)).rowCount,0,table);
  assert.equal((await client.query("select * from storage_totals where bytes<>0")).rowCount,0);
});

test("failed transactions discard pending cookie publication", async t => {
  const { db } = await database(t);
  let count = 0;
  await assert.rejects(authWrite(db, async tx => {
    afterCommit(tx, async () => { count++; });
    throw new Error("rollback");
  }), /rollback/);
  assert.equal(count, 0);
  await authWrite(db, async tx => {
    afterCommit(tx, async () => { count++; });
    assert.equal(count, 0);
  });
  assert.equal(count, 1);
});

test("revocation commits before a waiting writer can authorize", async t => {
  const { db, client } = await database(t);
  const { seed } = await import("./fixtures/sheets.mjs");
  const { writeSheet } = await import("../src/lib/sheet/sync.ts");
  await seed(client);
  const form = new FormData();
  form.set("action","metadata");
  form.set("field","name");
  form.set("name","Stale");
  form.set("original","Test");
  let write;
  await db.transaction(async tx => {
    await lockSheets(tx,1);
    await tx.execute(sql.raw("delete from sheet_access where user_id=3"));
    write = writeSheet(db,1,3,form,[],true);
    // Observe the second connection waiting before releasing the lock.
    for (let i=0; i<100; i++) {
      if ((await client.query("select 1 from pg_stat_activity where wait_event_type='Lock' and query like '%for no key update%'")).rowCount) return;
      await new Promise(resolve => setTimeout(resolve,10));
    }
    assert.fail("Writer never waited for revocation");
  });
  assert.equal(await write,null);
  assert.equal((await client.query("select name from sheets where id=1")).rows[0].name,"Test");
});
