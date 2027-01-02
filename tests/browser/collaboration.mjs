import { formLifecycle } from "./form-lifecycle.mjs";
import { workflows } from "./workflows.mjs";
import { temporaryPostgres } from "../fixtures/postgres.mjs";
// Run from the project root, with Playwright Core installed as described in STORAGE.md.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "../../.next/qa-browser/node_modules/playwright-core/index.mjs";

const dir = await mkdtemp(".next/qa-browser/run-");
const postgres = await temporaryPostgres();
const port = 31000 + Math.floor(Math.random()*20000);
const origin = "http://127.0.0.1:"+port;
Object.assign(process.env, {
  DATABASE_URL:postgres.url, BETTER_AUTH_URL:origin,
  BETTER_AUTH_SECRET:randomBytes(32).toString("hex"), RESEND_API:"",
  NEXT_TELEMETRY_DISABLED:"1",
});
let server, browser, db;
const button = (page,name)=>page.getByRole("button",{name,exact:true});
const visible = locator=>locator.waitFor({state:"visible"});
const hidden = locator=>locator.waitFor({state:"hidden"});
const input = page=>page.locator('[role="dialog"] input[name="name"]');
const click = async(page,name)=>button(page,name).click();
try {
  execFileSync(process.execPath,["node_modules/drizzle-kit/bin.js","migrate"],{stdio:"pipe"});
  const {getDb}=await import("../../src/db/index.ts");
  const {createAuth}=await import("../../src/lib/auth.ts");
  const {meteredWrite}=await import("../../src/lib/storage.ts");
  const {sql}=await import("drizzle-orm");
  db=await getDb();
  const {api}=await createAuth(db);
  browser=await chromium.launch({channel:process.env.QA_BROWSER || "chrome",headless:true});
  async function player(name){
    const signup=await api.signUpEmail({body:{name,email:name+"@example.org",password:randomBytes(32).toString("hex")},returnHeaders:true});
    const context=await browser.newContext({baseURL:origin});
    const cookie=signup.headers.getSetCookie()[0].split(";")[0];
    const split=cookie.indexOf("=");
    await context.addCookies([{name:cookie.slice(0,split),value:cookie.slice(split+1),url:origin,httpOnly:true}]);
    const page=await context.newPage();
    page.setDefaultTimeout(12000);
    page.on("pageerror",()=>console.error("Unexpected browser error"));
    return page;
  }
  const owner=await player("Owner"), peer=await player("Player");
  await db.execute(sql`update users set email_verified=true`);
  await meteredWrite(db,async tx=>{
    await tx.execute(sql`insert into sheets(owner_id,name,system) values(1,'Campaign','Example')`);
    await tx.execute(sql`insert into categories(sheet_id,name) values(1,'Equipment')`);
    await tx.execute(sql`insert into sheet_access(sheet_id,user_id,write_access) values(1,2,false)`);
  });
  server=spawn(process.execPath,["node_modules/next/dist/bin/next",process.argv.includes("--production")?"start":"dev","--hostname","127.0.0.1","--port",String(port)],{stdio:["ignore","ignore","inherit"],env:{
    ...process.env,RESEND_API:"mock",BINDER_TEST_MAIL:dir+"/mail.jsonl",
    NODE_OPTIONS:"--require=./tests/browser/mailbox.cjs"
  }});
  for(let i=0;i<120;i++){
    if(server.exitCode!==null) throw Error("Dev server stopped");
    try { await fetch(origin+"/characters",{redirect:"manual"});break; }
    catch {await delay(250);}
  }
  async function open(page){
    await page.goto("/characters/1",{timeout:90000,waitUntil:"domcontentloaded"});
    await visible(page.getByRole("heading",{name:"Campaign"}));
    // Wait for hydration before interacting with server-rendered controls.
    await page.waitForResponse(r=>r.request().method()==="POST" && r.url()===origin+"/characters/1" && r.ok(),{timeout:30000});
  }
  await formLifecycle(browser,origin);
  await workflows(browser,origin,db,dir);
  await open(owner);
  await open(peer);
  assert.equal(await button(peer,"Add to sheet").count(),0);
  async function grant(write){
    await click(owner,"Character settings");
    await visible(owner.getByRole("dialog"));
    await click(owner,"Manage access");
    await owner.locator('input[name="username"]').fill("Player");
    await owner.locator('input[name="writeAccess"]').setChecked(write);
    await click(owner,"Add or update");
    await visible(owner.getByRole("heading",{name:write?"Writers":"Readers"}).locator("..").getByText("Player",{exact:true}));
    await click(owner,"Cancel");
  }
  async function revoke(){
    await click(owner,"Character settings");
    await click(owner,"Manage access");
    await click(owner,"Remove");
    await hidden(button(owner,"Remove"));
    await click(owner,"Cancel");
    await peer.waitForURL(origin+"/characters",{timeout:15000});
    await hidden(peer.getByRole("dialog"));
  }
  await grant(true);
  await visible(button(peer,"Edit Equipment"));
  await click(peer,"Edit Equipment");
  await input(peer).fill("Unsaved");
  await grant(false);
  await hidden(peer.getByRole("dialog"));
  await hidden(button(peer,"Add to sheet"));
  assert.equal(peer.url(),origin+"/characters/1");
  await grant(true);
  await click(peer,"Edit Equipment");
  assert.equal(await input(peer).inputValue(),"Equipment");
  console.log("PASS reader upgrade, writer downgrade and draft removal");
  await input(peer).fill("Peer draft");
  await click(owner,"Edit Equipment");
  await input(owner).fill("Owner edit");
  const held=await db.$client.connect();
  try {
    await held.query("begin");
    await held.query("select id from sheets where id=1 for update");
    await click(owner,"Save");
    await visible(owner.getByText(/sheet is busy/i));
    assert.equal(await input(owner).inputValue(),"Owner edit");
    assert.equal((await held.query("select name from categories where id=1")).rows[0].name,"Equipment");
  } finally {
    await held.query("rollback");
    held.release();
  }
  await click(owner,"Save");
  await visible(button(owner,"Edit Owner edit"));
  const prompt=peer.waitForEvent("dialog").then(async dialog=>{
    const message=dialog.message();
    await dialog.dismiss();
    assert.match(message,/already changed/);
  });
  await Promise.all([prompt,click(peer,"Save")]);
  assert.equal(await input(peer).inputValue(),"Peer draft");
  assert.equal((await db.$client.query("select name from categories where id=1")).rows[0].name,"Owner edit");
  console.log("PASS concurrent edits, cancellation preserves draft and committed edit");
  await revoke();
  await grant(false);
  await open(peer);
  await revoke();
  console.log("PASS both writer and reader revocation redirect automatically");
  await click(owner,"Character settings");
  const download = owner.waitForEvent("download",{timeout:60000});
  await click(owner,"Download JSON");
  const file = await download;
  assert.equal(file.suggestedFilename(),"Campaign.character.json");
  const path=dir+"/character.json";
  await file.saveAs(path);
  const json=await readFile(path,"utf8");
  assert.equal(JSON.parse(json).sheet.cats[0].name,"Owner edit");
  await owner.goto("/characters");
  await click(owner,"New Character");
  await owner.locator('input[type="file"]').setInputFiles(path);
  await owner.waitForURL(url=>/^\/characters\/\d+$/.test(url.pathname) && url.pathname!=="/characters/1",{timeout:60000});
  const restoredId=Number(new URL(owner.url()).pathname.split("/").pop());
  await visible(button(owner,"Edit Owner edit"));
  console.log("PASS native streamed attachment, restore and navigation to the new sheet");

  const send=(context,source=origin,mime="application/json")=>context.request.post(
    origin+"/api/restore?type=character",{headers:{origin:source,"content-type":mime},data:json});
  assert.equal((await send(owner.context(),"https://other.example.org")).status(),403);
  assert.equal((await send(owner.context(),origin,"text/plain")).status(),403);
  const guest=await browser.newContext();
  assert.equal((await send(guest)).status(),401);
  await db.execute(sql`update sessions set expires_at=to_timestamp(0) where user_id=2`);
  assert.equal((await send(peer.context())).status(),401);
  assert.equal((await db.$client.query("select count(*)::int as n from sheets")).rows[0].n,2);
  console.log("PASS live HTTP session expiry, guest, media type and origin checks");
  // Grow the sheet after the editor loads. JSON escaping takes this field past
  // 50 MB even though it consumes only about 25 MB of logical storage.
  await click(owner,"Character settings");
  await meteredWrite(db,tx=>tx.execute(sql`update sheets set image=${'"'.repeat(25000001)} where id=${restoredId}`));
  await click(owner,"Download JSON");
  await visible(button(owner,"Download offline archive"));
  assert.match(await owner.getByRole("alert").last().innerText(),/offline use only/);
  const archive=owner.waitForEvent("download",{timeout:60000});
  await click(owner,"Download offline archive");
  const archived=await archive;
  assert.match(archived.suggestedFilename(),/offline-archive.json$/);
  assert.equal(await archived.failure(),null);
  console.log("PASS oversized JSON requires explicit offline archive selection");
} finally {
  await browser?.close();
  if(server && server.exitCode===null){
    const done=once(server,"exit");
    server.kill();
    await done;
  }
  await db?.$client.end();
  await postgres.close();
  await rm(dir,{recursive:true,force:true,maxRetries:5});
}
