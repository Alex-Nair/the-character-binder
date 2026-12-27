import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { relations } from "../src/db/schema.ts";
import { seed } from "./fixtures/sheets.mjs";
import { readSheet } from "../src/lib/sheet/data.ts";
import { original } from "../src/lib/sheet/version.ts";
import { writeSheet } from "../src/lib/sheet/sync.ts";

test("section drops enforce scope and recalculate the sheet", async t => {
  const client = createClient({url:"file::memory:"});
  t.after(()=>client.close());
  await seed(client);
  await client.executeMultiple(`
    insert into sheets values(3,1,'Other','','Game',0,0,0,0);
    insert into categories values(3,3,'Other','',0);
    insert into sections values(3,3,'Other','',0,'White');
    insert into sections values(4,1,'Equipped','',1,'White');
    insert into variables values(1,1,'Defence','defence','','White',0,0,'STANDARD',0,0);
    insert into events values(1,1,'Damage','','White',0,'','','',0,0);
    update features set hidden=0,function_code='hp = this.section.name == "Equipped" ? 150 : 100';
  `);
  const db=drizzle({client,relations});
  async function move(kind,target,user=3,bp=false) {
    const data=await db.transaction(tx=>readSheet(tx,1,user,bp));
    const form=new FormData();
    for(const [key,v] of Object.entries({action:"relocate",kind,id:1,categoryId:1,sectionId:target})) form.set(key,v);
    form.set("original",original(data,form));
    return writeSheet(db,1,user,form,[],bp);
  }
  await client.execute("update sheets set system='Game',is_blueprint=0 where id=1");
  await assert.rejects(move("Feature",4,2),/Write access/);
  for(const target of [1,2,3,999]) await assert.rejects(move("Feature",target),/same category/);
  for(const kind of ["Section","Category"]) await assert.rejects(move(kind,4),/character elements/);
  for(const kind of ["Statistic","Variable","Event","Feature"]){
    const {data}=await move(kind,4);
    assert.equal(data[kind][0].sectionId,4);
    assert.equal(data.Statistic[0].maximum,kind==="Feature"?150:100);
    assert.equal(data.Statistic[0].value,80);
  }
  assert.equal((await client.execute("select revision from sheets where id=1")).rows[0].revision,4);
});

test("blueprints move whole sections and individual elements across categories", async t => {
  const client = createClient({url:"file::memory:"});
  t.after(()=>client.close());
  await seed(client);
  await client.executeMultiple(`
    insert into categories values(3,2,'Other','',0);
    insert into sections values(3,3,'Foreign','',0,'Blue');
    insert into variables values(1,1,'Defence','defence','','White',0,0,'STANDARD',0,1);
    insert into events values(1,1,'Damage','','White',0,'','','',0,1);
    update features set function_code='hp = this.category.name == "Extra" ? 150 : 100';
  `);
  const db=drizzle({client,relations});
  async function move(kind,target,user=3) {
    const data=await db.transaction(tx=>readSheet(tx,1,user,true));
    const form=new FormData();
    form.set("action","relocate");
    form.set("kind",kind);
    form.set("id","1");
    form.set(kind==="Section"?"categoryId":"sectionId",String(target));
    form.set("original",original(data,form));
    return writeSheet(db,1,user,form,[],true);
  }
  await assert.rejects(move("Section",2,2),/Write access/);
  await assert.rejects(move("Feature",2,2),/Write access/);
  await assert.rejects(move("Category",2),/character elements/);
  await assert.rejects(move("Section",2),/already has/);
  await assert.rejects(move("Section",3),/another category/);
  await assert.rejects(move("Feature",3),/another section/);
  for(const kind of ["Statistic","Variable","Event","Feature"]){
    const {data}=await move(kind,2);
    assert.equal(data[kind][0].sectionId,2);
    assert.equal(data.Statistic[0].maximum,kind==="Feature"?150:100);
    await move(kind,1);
  }
  await client.execute("update sections set name='Destination' where id=2");
  const {data}=await move("Section",2,1);
  assert.equal(data.Section.find(s=>s.id===1).categoryId,2);
  assert.equal(data.Feature[0].sectionId,1);
  assert.equal(data.Statistic[0].maximum,150);
  assert.equal(data.sheet.revision,9);
});
