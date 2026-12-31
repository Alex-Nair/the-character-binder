import test from "node:test";
import assert from "node:assert/strict";
import { database } from "./fixtures/database.mjs";
import { seed } from "./fixtures/sheets.mjs";
import { readSheet } from "../src/lib/sheet/data.ts";
import { original } from "../src/lib/sheet/version.ts";
import { writeSheet } from "../src/lib/sheet/sync.ts";

test("section drops enforce scope and recalculate the sheet", async t => {
  const {client,db} = await database(t);
  await seed(client);
  await client.query(`
    insert into sheets(id,owner_id,name,image,system,is_blueprint) values(3,1,'Other','','Game',false); select setval('sheets_id_seq',(select max(id) from sheets));
    insert into categories(id,sheet_id,name,icon,sort_order) values(3,3,'Other','',0); select setval('categories_id_seq',(select max(id) from categories));
    insert into sections(id,category_id,name,icon,sort_order,colour) values(3,3,'Other','',0,'White'); select setval('sections_id_seq',(select max(id) from sections));
    insert into sections(id,category_id,name,icon,sort_order,colour) values(4,1,'Equipped','',1,'White'); select setval('sections_id_seq',(select max(id) from sections));
    insert into variables(id,section_id,name,identifier,icon,colour,sort_order,has_maximum,type,bar,hidden) values(1,1,'Defence','defence','','White',0,false,'STANDARD',false,false); select setval('variables_id_seq',(select max(id) from variables));
    insert into events(id,section_id,name,icon,colour,sort_order,subtitle,description,function_code,hide_description,hidden) values(1,1,'Damage','','White',0,'','','',false,false); select setval('events_id_seq',(select max(id) from events));
    update features set hidden=false,function_code='hp = this.section.name == "Equipped" ? 150 : 100';
  `);
  async function move(kind,target,user=3,bp=false) {
    const data=await db.transaction(tx=>readSheet(tx,1,user,bp));
    const form=new FormData();
    for(const [key,v] of Object.entries({action:"relocate",kind,id:1,categoryId:1,sectionId:target})) form.set(key,v);
    form.set("original",original(data,form));
    return writeSheet(db,1,user,form,[],bp);
  }
  await client.query("update sheets set system='Game',is_blueprint=false where id=1");
  await assert.rejects(move("Feature",4,2),/Write access/);
  for(const target of [1,2,3,999]) await assert.rejects(move("Feature",target),/same category/);
  for(const kind of ["Section","Category"]) await assert.rejects(move(kind,4),/character elements/);
  for(const kind of ["Statistic","Variable","Event","Feature"]){
    const {data}=await move(kind,4);
    assert.equal(data[kind][0].sectionId,4);
    assert.equal(data.Statistic[0].maximum,kind==="Feature"?150:100);
    assert.equal(data.Statistic[0].value,80);
  }
  assert.equal((await client.query("select revision::int from sheets where id=1")).rows[0].revision,4);
});

test("blueprints move whole sections and individual elements across categories", async t => {
  const {client,db} = await database(t);
  await seed(client);
  await client.query(`
    insert into categories(id,sheet_id,name,icon,sort_order) values(3,2,'Other','',0); select setval('categories_id_seq',(select max(id) from categories));
    insert into sections(id,category_id,name,icon,sort_order,colour) values(3,3,'Foreign','',0,'Blue'); select setval('sections_id_seq',(select max(id) from sections));
    insert into variables(id,section_id,name,identifier,icon,colour,sort_order,has_maximum,type,bar,hidden) values(1,1,'Defence','defence','','White',0,false,'STANDARD',false,true); select setval('variables_id_seq',(select max(id) from variables));
    insert into events(id,section_id,name,icon,colour,sort_order,subtitle,description,function_code,hide_description,hidden) values(1,1,'Damage','','White',0,'','','',false,true); select setval('events_id_seq',(select max(id) from events));
    update features set function_code='hp = this.category.name == "Extra" ? 150 : 100';
  `);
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
  await client.query("update sections set name='Destination' where id=2");
  const {data}=await move("Section",2,1);
  assert.equal(data.Section.find(s=>s.id===1).categoryId,2);
  assert.equal(data.Feature[0].sectionId,1);
  assert.equal(data.Statistic[0].maximum,150);
  assert.equal(data.sheet.revision,9);
});
