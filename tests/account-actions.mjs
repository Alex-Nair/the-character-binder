import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

// Supply only the framework request boundary. Real actions, SQL, password
// hashing, sessions, rate limits and challenge redemption run in this process.
const require = createRequire(import.meta.url);
const { relations } = require("../src/db/schema.ts");
const { installAuthStorage } = require("../src/db/auth-storage.ts");
let db, session;
const request = new Headers({ "x-test-network": "192.0.2.21" });
for (const [module, exports] of [
  ["../src/db/index.ts", { getDb: async () => db }],
  ["../src/lib/account.ts", { getSession: async () => session }],
  ["next/headers", { headers: async () => request, cookies: async () => ({ set() {} }) }],
  ["next/cache", { revalidatePath() {} }],
]) {
  const id = require.resolve(module);
  require.cache[id] = { id, filename: id, loaded: true, exports };
}
const { changeAccount, finishEmail } = require("../src/app/account/server.ts");
const { validateLogin, finishLogin } = require("../src/app/login/server.ts");
const { forgot } = require("../src/app/login/reset/server.ts");
const { resetPassword } = require("../src/app/passwordreset/server.ts");
const { createAuth } = require("../src/lib/auth.ts");
const { factorEnabled } = require("../src/lib/factors.ts");
const password = "a synthetic test passphrase";
const email = "test@example.org";
function form(fields) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}
async function setup(t) {
  process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
  process.env.BETTER_AUTH_URL = "https://example.org";
  process.env.RESEND_API = "mock";
  process.env.AUTH_TRUSTED_IP_HEADER = "x-test-network";
  const client = createClient({ url: "file::memory:" });
  t.after(() => client.close());
  await client.executeMultiple(`
    CREATE TABLE users(id INTEGER PRIMARY KEY, username, email UNIQUE, email_verified, image, created_at, updated_at);
    CREATE TABLE accounts(id INTEGER PRIMARY KEY, user_id INTEGER, account_id, provider_id,
      password_hash, access_token, refresh_token, id_token, access_token_expires_at,
      refresh_token_expires_at, scope, created_at, updated_at);
    CREATE TABLE sessions(id INTEGER PRIMARY KEY, user_id INTEGER, token, expires_at,
      ip_address, user_agent, created_at, updated_at);
    CREATE TABLE email_challenges(id INTEGER PRIMARY KEY,user_id,token_hash UNIQUE,code_mac,expires_at,attempts DEFAULT 0);
    CREATE TABLE password_resets(id INTEGER PRIMARY KEY,user_id,token_hash UNIQUE,credential_binding,expires_at);
  `);
  await installAuthStorage(client);
  db = drizzle({ client, relations });
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (String(url).startsWith("https://api.pwnedpasswords.com/range/"))
      return new Response("0".repeat(35) + ":0");
    assert.equal(url, "https://api.resend.com/emails");
    sent.push(JSON.parse(options.body));
    return new Response("{}");
  });
  const { api } = await createAuth(db);
  const signup = await api.signUpEmail({ body: { name: "Owner", email, password }, returnHeaders: true });
  await client.execute("UPDATE users SET email_verified=1");
  request.set("cookie", signup.headers.getSetCookie()[0].split(";")[0]);
  session = await api.getSession({ headers: request });
  assert.ok(session);
  return { client, sent, api };
}

test("account actions redirect guests before looking up credentials", async () => {
  session = null;
  for (const operation of ["enable", "disable", "password", "email", "delete"])
    await assert.rejects(changeAccount(operation, form({})), e => e.digest?.includes(";/login;"));
});

test("password, confirmation code and login code are separate checks", async t => {
  const { sent, client } = await setup(t);
  assert.deepEqual(await changeAccount("enable", form({ current: "wrong" })), { current: "Incorrect password." });
  assert.equal(sent.length, 0);
  const { challenge } = await changeAccount("enable", form({ current: password, userId: 2 }));
  assert.equal(await factorEnabled(db, 1), false);
  const code = sent[0].text.match(/\d{6}/)[0];
  assert.deepEqual(await finishEmail(form({ challenge, code, purpose: "enable" })), {});
  assert.equal(await factorEnabled(db, 1), true);
  assert.equal(await factorEnabled(db, 2), false);
  request.delete("cookie");
  assert.deepEqual(await validateLogin(form({ username: email, password: "wrong" })), { username: "Invalid input credentials." });
  assert.equal(sent.length, 2);
  const login = await validateLogin(form({ username: "Owner", password }));
  const count = async () => (await client.execute("SELECT count(*) n FROM sessions")).rows[0].n;
  assert.equal(await count(), 1);
  const otp = sent[2].text.match(/\d{6}/)[0];
  const data = form({ ...login, password, code: otp });
  await assert.rejects(finishLogin(data), e => e.digest?.includes(";/;"));
  assert.equal(await count(), 2);
  assert.match((await finishLogin(data)).code, /Invalid or expired/);
  assert.equal(await count(), 2);
});

test("reset action sends a credential-free notice and rejects replay", async t => {
  const { sent, api } = await setup(t);
  assert.deepEqual(await forgot(form({ email })), {});
  const token = sent[0].text.match(/#k=([\w-]{43})/)[1];
  const next = "the replacement test passphrase";
  const data = form({ password: next, confirm: next });
  assert.deepEqual(await resetPassword(token, data), {});
  assert.equal(await api.getSession({ headers: request }), null);
  assert.match((await resetPassword(token, data)).password, /expired/);
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1].to, [email]);
  assert.match(sent[1].text, /password was changed/);
  for (const secret of [password, next, token]) assert.ok(!JSON.stringify(sent[1]).includes(secret));
});

test("failed mail leaves the setting disabled and returns a safe retry message", async t => {
  await setup(t);
  const log = t.mock.method(console, "error", () => {});
  globalThis.fetch.mock.mockImplementation(async () => new Response(email, { status: 503 }));
  const result = await changeAccount("enable", form({ current: password }));
  assert.match(result.form, /wait a little and try again/);
  assert.equal(result.challenge, undefined);
  assert.equal(await factorEnabled(db, 1), false);
  assert.equal(log.mock.calls.length, 1);
  assert.ok(!JSON.stringify(log.mock.calls[0].arguments).includes(email));
});

test("password change notifies the owner and invalidates a pending reset", async t => {
  const { sent, api } = await setup(t);
  await forgot(form({ email }));
  const token = sent[0].text.match(/#k=([\w-]{43})/)[1];
  const next = "this is another test passphrase";
  assert.deepEqual(await changeAccount("password", form({ current: password, password: next })), {});
  assert.equal(await api.getSession({ headers: request }), null);
  assert.match((await resetPassword(token, form({}))).password, /expired/);
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1].to, [email]);
  assert.match(sent[1].text, /password was changed/);
  for (const secret of [password, next, token]) assert.ok(!JSON.stringify(sent[1]).includes(secret));
});


test("an over-quota owner can authenticate, request recovery and retain access without storage charges",async t=>{
  const {client,sent}=await setup(t);
  const { installStorage,usage,loadBudget }=require("../src/db/storage.ts");
  const { storagePolicy }=require("../src/lib/server-policy.ts");
  await client.executeMultiple(`
    create table sheets(id integer primary key,owner_id,name);
    insert into sheets values(1,1,'Sheet');`);
  await installStorage(client);
  await client.execute({sql:"update storage_totals set bytes=? where owner=1",args:[storagePolicy.accountBytes+1]});
  request.delete("cookie");
  await assert.rejects(validateLogin(form({username:email,password})),e=>e.digest?.includes(";/;"));
  assert.deepEqual(await forgot(form({email})),{});
  assert.match(sent[0].text,/#k=/);
  assert.equal(await usage(db,1),storagePolicy.accountBytes+1);
  assert.equal(await loadBudget(db,1),undefined);
});

test("restore route checks origin and session, restores a large backup, then surfaces a real copy cooldown",async t=>{
  const {client}=await setup(t);
  const {seed}=await import("./fixtures/sheets.mjs");
  // Retain the Better Auth profiles and create the sheet tables from the fixture.
  await client.execute("alter table users rename to account_users");
  await seed(client);
  await client.executeMultiple("drop table users; alter table account_users rename to users;");
  const {installStorage,saveBudget}=require("../src/db/storage.ts");
  const {POST}=require("../src/app/api/restore/route.ts");
  const {POST:download}=require("../src/app/api/export/route.ts");
  async function downloadBackup(id){
    const response=await download(new Request("https://example.org/api/export?type=blueprint&id="+id,{
      method:"POST",headers:{origin:"https://example.org"}
    }));
    assert.equal(response.status,200);
    assert.match(response.headers.get("content-disposition"),/^attachment/);
    return {json:await response.text()};
  }
  const {copySheet}=require("../src/lib/sheet/transfer-actions.ts");
  await client.execute({sql:"update features set description=?",args:["W".repeat(17*1048576)]});
  await installStorage(client);
  const {json}=await downloadBackup(1,true);
  assert.ok(json.length>16*1048576);
  const restore=(origin="https://example.org",body=json)=>POST(new Request("https://example.org/api/restore?type=blueprint",{
    method:"POST",headers:{origin,"content-type":"application/json"},body,
  }));
  assert.equal((await restore("https://other.example.org")).status,403);
  const saved=session;
  session=null;
  assert.equal((await restore()).status,401);
  session=saved;
  assert.equal((await restore(undefined,"bad")).status,400);
  const {storagePolicy}=require("../src/lib/server-policy.ts");
  const {usage,loadBudget}=require("../src/db/storage.ts");
  const before=await usage(db,1);
  await client.execute({sql:"update storage_totals set bytes=? where owner=1",args:[storagePolicy.accountBytes]});
  const full=await restore();
  assert.equal(full.status,400);
  assert.match((await full.json()).error,/storage allowance/);
  assert.equal(await loadBudget(db,1),undefined);
  await client.execute({sql:"update storage_totals set bytes=? where owner=1",args:[before]});
  const result=await restore();
  assert.equal(result.status,200);
  const {id}=await result.json();
  assert.equal((await loadBudget(db,1)).debt,Math.max(Buffer.byteLength(json),await usage(db,1)-before));
  assert.equal((await downloadBackup(id,true)).json,json);
  const now=Date.now();
  t.mock.method(Date,"now",()=>now);
  await db.transaction(tx=>saveBudget(tx,1,{debt:30e6,tokens:0,touched:now}));
  const rejected=await copySheet(1,"clone",form({name:"Copy",image:""}));
  t.diagnostic("rejection sample: "+JSON.stringify(rejected));
  assert.deepEqual(rejected,{form:"Please wait 5 seconds before copying or creating more content."});
  assert.equal((await client.execute("select count(*) n from sheets")).rows[0].n,3);
});

test("restore rejects wrong media types and interrupted streams before insertion",async t=>{
  const {client}=await setup(t);
  const {POST}=require("../src/app/api/restore/route.ts");
  const {installStorage}=require("../src/db/storage.ts");
  await client.execute("create table sheets(id integer primary key,owner_id,name)");
  await installStorage(client);
  const send=(mime,body)=>POST(new Request("https://example.org/api/restore?type=character",{
    method:"POST",headers:{origin:"https://example.org","content-type":mime},duplex:"half",body
  }));
  assert.equal((await send("text/plain","{}")).status,403);
  let started=false;
  const response=await send("application/json",new ReadableStream({
    pull(controller){
      if(started)controller.error(Error("connection lost"));
      else controller.enqueue(new TextEncoder().encode('{"sheet":'));
      started=true;
    }
  }));
  assert.equal(response.status,400);
  assert.match((await response.json()).error,/Unable to read/);
  assert.equal((await client.execute("select count(*) n from sheets")).rows[0].n,0);
  assert.equal((await client.execute("select count(*) n from storage_budget")).rows[0].n,0);
});
