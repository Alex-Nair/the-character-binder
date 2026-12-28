import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { installAuthStorage } from "../src/db/auth-storage.ts";
import { relations } from "../src/db/schema.ts";
import {
  newToken,
  issueCode,
  confirmCode,
  issueReset,
  changeEmail,
  resetTarget,
  redeem,
} from "../src/lib/recovery.ts";
import { sql } from "drizzle-orm";
import { resetLink, sendMail, notifyChange } from "../src/lib/mail.ts";
import { verifyPassword } from "../src/lib/password.ts";

process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
async function setup(t) {
  const client = createClient({ url: "file::memory:" });
  t.after(() => client.close());
  await client.executeMultiple(`
 create table users(id integer primary key,email,email_verified,updated_at);
 create table accounts(id integer primary key,user_id,provider_id,password_hash,updated_at);
 create table sessions(id integer primary key,user_id,expires_at);
 create table email_challenges(id integer primary key,user_id,token_hash unique,code_mac,expires_at,attempts default 0);
 create table password_resets(id integer primary key,user_id,token_hash unique,credential_binding,expires_at);
 insert into users values(1,'old@example.org',1,0);
 insert into accounts values(1,1,'credential','previous',0);
 insert into sessions values(1,1,unixepoch()+3600),(2,1,unixepoch()+3600);
 `);
  await installAuthStorage(client);
  return { client, db: drizzle({ client, relations }) };
}
const input = {
  username: "Test",
  email: "new@example.org",
  password: "a secure passphrase",
};
test("verification codes expire, lock after three failures and bind the submitted details", async (t) => {
  const { client, db } = await setup(t);
  const token = newToken(),
    code = await issueCode(db, input, token);
  assert.match(code, /^\d{6}$/);
  const commit = async () => {};
  const wrong = code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 3; i++)
    assert.equal(await confirmCode(db, input, token, wrong, commit), false);
  assert.equal(await confirmCode(db, input, token, code, commit), false);
  const second = newToken(),
    next = await issueCode(db, input, second);
  assert.equal(
    await confirmCode(
      db,
      { ...input, password: "different" },
      second,
      next,
      commit,
    ),
    false,
  );
  assert.equal(await confirmCode(db, input, second, next, commit), true);
  assert.equal(await confirmCode(db, input, second, next, commit), false);
  const third = newToken(),
    expired = await issueCode(db, input, third);
  await client.execute("update email_challenges set expires_at=0");
  assert.equal(await confirmCode(db, input, third, expired, commit), false);
  assert.equal(
    await issueCode(db, { ...input, email: "OLD@example.org" }, newToken()),
    undefined,
  );
});
test("email change is session-bound and revokes old reset links", async (t) => {
  const { db, client } = await setup(t);
  const change = {
    userId: 1,
    sessionId: "1",
    oldEmail: "old@example.org",
    email: input.email,
  };
  const reset = await issueReset(db, change.oldEmail);
  const token = newToken(),
    code = await issueCode(db, change, token);
  assert.equal(
    await changeEmail(db, { ...change, sessionId: "2" }, token, code),
    false,
  );
  assert.equal(await changeEmail(db, change, token, code), true);
  assert.equal(await resetTarget(db, reset), null);
  assert.equal(
    (await client.execute("select email from users")).rows[0].email,
    input.email,
  );
});
test("password reset validates expiry and revokes all sessions and outstanding links", async (t) => {
  const { db, client } = await setup(t);
  const email = "old@example.org";
  assert.equal(await issueReset(db, "unknown@example.org"), undefined);
  const expired = await issueReset(db, email);
  await client.execute("update password_resets set expires_at=0");
  assert.equal(await resetTarget(db, expired), null);
  const first = await issueReset(db, email),
    other = await issueReset(db, email);
  assert.equal(await resetTarget(db, first), null);
  assert.equal(await resetTarget(db, other), 1);
  assert.equal(await resetTarget(db, newToken()), null);
  assert.equal(await redeem(db, first, input.password), false);
  assert.equal(await redeem(db, other, input.password), true);
  assert.equal(await resetTarget(db, first), null);
  assert.equal(await resetTarget(db, other), null);
  assert.equal((await client.execute("select * from sessions")).rows.length, 0);
  const hash = (await client.execute("select password_hash from accounts"))
    .rows[0].password_hash;
  assert.equal(await verifyPassword({ password: input.password, hash }), true);
});
test("Resend receives the trusted application URL and a single recipient", async (t) => {
  process.env.BETTER_AUTH_URL = "https://test.example.org";
  process.env.RESEND_API = "fake";
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, "https://api.resend.com/emails");
    const payload = JSON.parse(opts.body);
    assert.deepEqual(payload.to, [input.email]);
    assert.equal(payload.text, "https://test.example.org/passwordreset#k=test");
    return new Response("{}");
  });
  await sendMail(input.email, "Reset", resetLink("test"));
});

test("new verification supersedes the previous token even with different casing", async t => {
  const { db } = await setup(t);
  const first = newToken(), last = newToken();
  const old = await issueCode(db, input, first);
  const replacement = { ...input, email: input.email.toUpperCase() };
  const code = await issueCode(db, replacement, last);
  assert.equal(await confirmCode(db, input, first, old, assert.fail), false);
  assert.equal(await confirmCode(db, replacement, last, code, async () => {}), true);
});

test("simultaneous signup redemptions commit exactly one account", async t => {
  const { db, client } = await setup(t);
  const token = newToken(), code = await issueCode(db, input, token);
  const submit = () => confirmCode(db, input, token, code, async tx => {
    await tx.run(sql`INSERT INTO users(email,email_verified) VALUES (${input.email},1)`);
  });
  assert.deepEqual((await Promise.all([submit(), submit()])).sort(), [false, true]);
  assert.equal((await client.execute("select count(*) as n from users where id>1")).rows[0].n, 1);
});

test("competing password submissions apply only the winning password", async t => {
  const { db, client } = await setup(t);
  const token = await issueReset(db, "old@example.org");
  const passwords = ["first long test phrase", "second long test phrase"];
  const results = await Promise.all(passwords.map(p => redeem(db, token, p)));
  assert.equal(results.filter(Boolean).length, 1);
  const hash = (await client.execute("select password_hash from accounts")).rows[0].password_hash;
  for (const [i, password] of passwords.entries())
    assert.equal(await verifyPassword({ password, hash }), results[i]);
});

test("expiry is exclusive for reset and code even at the exact millisecond", async t => {
  const { db, client } = await setup(t);
  t.mock.timers.enable({ apis: ["Date"], now: 1700000000000 });
  const token = newToken(), code = await issueCode(db, input, token);
  const reset = await issueReset(db, "old@example.org");
  t.mock.timers.tick(599999);
  assert.equal(await resetTarget(db, reset), 1);
  t.mock.timers.tick(1);
  assert.equal(await redeem(db, reset, input.password), false);
  assert.equal(await confirmCode(db, input, token, code, assert.fail), false);
  assert.equal((await client.execute("select password_hash from accounts")).rows[0].password_hash, "previous");
});

test("competing reset and email change cannot both succeed", async t => {
  const { db } = await setup(t);
  const change = { userId: 1, sessionId: "1", oldEmail: "old@example.org", email: input.email };
  const reset = await issueReset(db, change.oldEmail);
  const token = newToken(), code = await issueCode(db, change, token);
  const result = await Promise.all([redeem(db, reset, input.password), changeEmail(db, change, token, code)]);
  assert.equal(result.filter(Boolean).length, 1);
  assert.equal(await resetTarget(db, reset), null);
  assert.equal(await changeEmail(db, change, token, code), false);
});

test("code redemption rolls back when its account update fails", async t => {
  const { db } = await setup(t);
  const token = newToken(), code = await issueCode(db, input, token);
  await assert.rejects(confirmCode(db, input, token, code, async () => {
    throw new Error("write failed");
  }), /write failed/);
  assert.equal(await confirmCode(db, input, token, code, async () => {}), true);
});

test("sensitive-change notification has no link or credentials and failures log no recipient", async t => {
  process.env.RESEND_API = "fake";
  const log = t.mock.method(console, "error", () => {});
  const mock = t.mock.method(globalThis, "fetch", async () => new Response("{}"));
  assert.equal(await notifyChange(input.email, "password"), true);
  const sent = JSON.parse(mock.mock.calls[0].arguments[1].body);
  assert.deepEqual(sent.to, [input.email]);
  assert.match(sent.text, /password was changed/);
  assert.doesNotMatch(sent.text, /https?:|\d{6}|secure passphrase/);
  mock.mock.mockImplementation(async () => { throw new Error(input.email); });
  assert.equal(await notifyChange(input.email, "password"), false);
  assert.equal(log.mock.calls.length, 1);
  assert.ok(!JSON.stringify(log.mock.calls[0].arguments).includes(input.email));
});

test("reset links keep tokens outside HTTP paths and reject insecure origins", () => {
  process.env.BETTER_AUTH_URL = "https://test.example.org";
  const token = newToken(), url = new URL(resetLink(token));
  assert.equal(url.pathname + url.search, "/passwordreset");
  assert.equal(url.hash, "#k=" + token);
  process.env.BETTER_AUTH_URL = "http://example.org";
  assert.throws(() => resetLink(token), /Invalid reset origin/);
});


test("two accounts requesting the same address cannot both claim it", async t => {
  const { db, client } = await setup(t);
  await client.executeMultiple(`
    INSERT INTO users VALUES(2,'other@example.org',1,0);
    INSERT INTO sessions VALUES(3,2,unixepoch()+3600);
    CREATE UNIQUE INDEX email_unique ON users(email COLLATE NOCASE);
  `);
  const first = { userId: 1, sessionId: "1", oldEmail: "old@example.org", email: input.email };
  const second = { userId: 2, sessionId: "3", oldEmail: "other@example.org", email: input.email };
  const a = newToken(), b = newToken();
  const codeA = await issueCode(db, first, a), codeB = await issueCode(db, second, b);
  const results = await Promise.all([changeEmail(db, first, a, codeA), changeEmail(db, second, b, codeB)]);
  assert.deepEqual(results, [false, true]);
  const owners = await client.execute({ sql: "SELECT id FROM users WHERE email=?", args: [input.email] });
  assert.deepEqual(owners.rows.map(r => r.id), [2]);
});


import { raceFixture } from "./fixtures/race.mjs";
for (const action of ["reset","email"]) test(action+" has one winner across two independent Node processes", {timeout:30000}, async t=>{
  const {db,client}=await setup(t);
  const change={userId:1,sessionId:"1",oldEmail:"old@example.org",email:input.email};
  const token=action==="reset" ? await issueReset(db,change.oldEmail) : newToken();
  const code=action==="email" ? await issueCode(db,change,token) : undefined;
  const {read,race}=await raceFixture(t,client);
  const results=await race({action,token,code,input:action==="reset"?input:change});
  assert.deepEqual(results.sort(),[false,true]);
  if(action==="email") assert.equal(read("select email from users").email,input.email);
  else assert.equal(read("select count(*) n from sessions").n,0);
});

import { discardChallenge } from "../src/lib/recovery.ts";
test("delayed delivery failure cannot invalidate a newer reset",async t=>{
  const {db}=await setup(t);
  const original=await issueReset(db,"old@example.org");
  const replacement=await issueReset(db,"old@example.org");
  await discardChallenge(db,"reset",original);
  assert.equal(await resetTarget(db,replacement),1);
  await discardChallenge(db,"reset",replacement);
  assert.equal(await resetTarget(db,replacement),null);
});
