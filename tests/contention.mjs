import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { sql } from "drizzle-orm";
import { database } from "./fixtures/database.mjs";
import { afterCommit, authWrite } from "../src/db/auth-storage.ts";
import { sheetSaveError } from "../src/db/errors.ts";
import { createPool } from "../src/db/pool.ts";

test("interrupted transaction rolls back, skips publication and allows manual retry",async t=>{
  const {db,client}=await database(t);
  let published=0;
  const save=interrupt=>authWrite(db,async tx=>{
    afterCommit(tx,async()=>{published++;});
    await tx.execute(sql`insert into users(username,email) values('Player','player@example.org')`);
    if(interrupt){
      await tx.execute(sql`set local statement_timeout='100ms'`);
      await tx.execute(sql`select pg_sleep(2)`);
    }
  });
  await assert.rejects(save(true),error=>{
    assert.equal(error.cause.code,"57014");
    assert.match(sheetSaveError(error),/sheet is busy.*not saved/);
    return true;
  });
  assert.equal(published,0);
  assert.equal((await client.query("select * from users")).rowCount,0);
  await save(false);
  assert.equal(published,1);
  assert.equal((await client.query("select * from users")).rowCount,1);
});

test("unavailable database gives a cautious response without leaking driver details",async()=>{
  const server=createServer().listen(0,"127.0.0.1");
  await once(server,"listening");
  const pool=createPool("postgresql://test@127.0.0.1:"+server.address().port+"/test");
  await new Promise(resolve=>server.close(resolve));
  try {
    await assert.rejects(pool.query("select 1"),error=>{
      assert.equal(error.code,"ECONNREFUSED");
      assert.equal(sheetSaveError(error),"We couldn't confirm the save. Check the latest sheet before trying again.");
      return true;
    });
    assert.equal(sheetSaveError(new Error("unrelated")),undefined);
  } finally {await pool.end();}
});
