import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

// This test file runs in its own process. Replace only dependencies in the
// test loader before loading the real route handlers and server actions.
const load = createRequire(import.meta.url);
process.env.BETTER_AUTH_URL = "http://localhost:3300";
let phase, reached;
function fail(stage) {
  reached=stage;
  throw Object.assign(new Error("SELECT * FROM users; postgresql://admin@db.internal/app /srv/private C:\\data\\pg DATABASE ERROR disk free 42 GB\n at pg.Client"),{code:"ECONNRESET"});
}
function stub(path, exports) {
  const id = load.resolve(path);
  load(id);
  load.cache[id].exports = {...load.cache[id].exports, ...exports};
}
stub("../src/lib/account.ts",{getSession:async()=>{
  if (phase==="session") fail("session");
  return phase==="guest" ? null : {user:{id:"1"}};
}});
stub("../src/db/index.ts",{getDb:async()=>phase==="database"?fail("database"):{}});
stub("../src/lib/storage.ts",{admit:async()=>{}});
stub("../src/lib/sheet/backup.ts",{restoreBackup:()=>fail("operation")});
stub("../src/lib/sheet/export.ts",{exportSheet:()=>fail("operation")});
stub("../src/lib/sheet/transfer.ts",{duplicate:()=>fail("operation"),migrate:()=>fail("operation")});
stub("../src/lib/sheet/create-character.ts",{insertCharacter:()=>fail("operation")});
stub("../src/lib/parties.ts",{changeParty:()=>fail("operation")});
const {createCharacter}=load("../src/app/characters/server.ts");
const {createBlueprint}=load("../src/app/blueprints/server.ts");
const {saveParty}=load("../src/app/parties/server.ts");
const restore=load("../src/app/api/restore/route.ts").POST;
const download=load("../src/app/api/export/route.ts").POST;
const {copySheet,transfer}=load("../src/lib/sheet/transfer-actions.ts");
const request=()=>new Request(process.env.BETTER_AUTH_URL+"/?type=character&id=1",{
  method:"POST",headers:{origin:process.env.BETTER_AUTH_URL,"content-type":"application/json"},body:"{}",
});
const library="We couldn't confirm this change. Check your characters or blueprints before trying again.";
for (const step of ["session","database","operation"]) {
  test("restore sanitizes "+step+" failures and warns about possible duplicates",async()=>{
    phase=step;
    reached=null;
    const response=await restore(request());
    assert.equal(response.status,500);
    assert.deepEqual(await response.json(),{error:library});
    assert.equal(reached,step);
  });
  test("export sanitizes "+step+" failures",async()=>{
    phase=step;
    reached=null;
    const response=await download(request());
    assert.equal(response.status,500);
    assert.equal(response.headers.get("cache-control"),"private, no-store");
    assert.equal(await response.text(),"Something went wrong. Please try again.");
    assert.equal(reached,step);
  });
  test("copy does not assume rollback after "+step+" failure",async()=>{
    phase=step;
    reached=null;
    assert.deepEqual(await copySheet(1,"clone",new FormData()),{form:library});
    assert.equal(reached,step);
  });
  test("transfer does not assume rollback after "+step+" failure",async()=>{
    phase=step;
    reached=null;
    assert.deepEqual(await transfer({}),{error:"We couldn't confirm this change. Check the source and destination sheets before trying again."});
    assert.equal(reached,step);
  });
}
test("guest transfers preserve Next login redirect",async()=>{
  phase="guest";
  await assert.rejects(transfer({}),e=>e.digest?.startsWith("NEXT_REDIRECT;replace;/login;"));
});

function characterForm() {
  const data=new FormData();
  data.set("name","Hero");
  data.set("system","Example");
  return data;
}
for (const step of ["session","database","operation"]) {
  test("character creation handles "+step+" failure",async()=>{
    phase=step;
    reached=null;
    assert.deepEqual(await createCharacter(characterForm()),{form:library});
    assert.equal(reached,step);
  });
  test("party save handles "+step+" failure",async()=>{
    phase=step;
    reached=null;
    assert.equal(await saveParty(new FormData()),"We couldn't confirm this change. Check your parties before trying again.");
    assert.equal(reached,step);
  });
}
test("blueprint creation handles connection failure",async()=>{
  phase="database";
  reached=null;
  assert.deepEqual(await createBlueprint(characterForm()),{form:library});
  assert.equal(reached,"database");
});
test("invalid blueprint name still gets actionable validation",async()=>{
  phase="database";
  reached=null;
  assert.deepEqual(await createBlueprint(new FormData()),{name:"Enter a blueprint name."});
  assert.equal(reached,null);
});
