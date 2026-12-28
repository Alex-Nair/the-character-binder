import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import { breachError, newPasswordError, hashPassword, verifyPassword } from "../src/lib/password.ts";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { relations } from "../src/db/schema.ts";
import { createAuth, rotatePassword, verifiedCredential } from "../src/lib/auth.ts";
import { validateSignup } from "../src/app/signup/server.ts";
import { installAuthStorage } from "../src/db/auth-storage.ts";
import { loginState, completeLogin, changeFactor, factorEnabled } from "../src/lib/factors.ts";
import { activeSessions, revokeSession } from "../src/lib/account-sessions.ts";
import { newToken, issueCode } from "../src/lib/recovery.ts";
import { recordAttempt, settleAttempt, networkOf } from "../src/lib/auth-limit.ts";

test("auth attempts share a case-insensitive window per action", async t => {
  process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
  const client = createClient({ url: "file::memory:" });
  t.after(() => client.close());
  await installAuthStorage(client);
  const db = drizzle({ client, relations });
  const allowAttempt = (action, identity) => recordAttempt(db, action, identity, "unknown");
  t.mock.timers.enable({ apis: ["Date"], now: 100000 });
  for (let i = 0; i < 3; i++) assert.ok(await allowAttempt("login", "A@example.com"));
  assert.equal(await allowAttempt("login", " a@example.com "), null);
  assert.ok(await allowAttempt("signup", "a@example.com"));
  assert.ok(await allowAttempt("login", "b@example.com"));
  t.mock.timers.tick(10000);
  assert.ok(await allowAttempt("login", "a@example.com"));
});

async function authFixture(t) {
  process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
  process.env.BETTER_AUTH_URL = "http://localhost:3000";
  const client = createClient({ url: "file::memory:" });
  t.after(() => client.close());
  await client.executeMultiple(`
    CREATE TABLE email_challenges(id integer primary key,user_id,token_hash unique,code_mac,expires_at,attempts default 0);
    CREATE TABLE password_resets(id integer primary key,user_id,token_hash unique,credential_binding,expires_at);
    CREATE TABLE users(id INTEGER PRIMARY KEY, username, email, email_verified, image, created_at, updated_at);
    CREATE TABLE accounts(id INTEGER PRIMARY KEY, user_id INTEGER, account_id, provider_id,
      password_hash, access_token, refresh_token, id_token, access_token_expires_at,
      refresh_token_expires_at, scope, created_at, updated_at);
    CREATE TABLE sessions(id INTEGER PRIMARY KEY, user_id INTEGER, token, expires_at,
      ip_address, user_agent, created_at, updated_at);
  `);
  await installAuthStorage(client);
  const db = drizzle({ client, relations });
  const { api } = await createAuth(db);
  const body = { email: "test@example.com", password: "the orchard at twilight" };
  const signup = await api.signUpEmail({
    body: { ...body, name: "Tester" }, returnHeaders: true,
  });
  await client.execute("UPDATE users SET email_verified=1");
  return { client, db, api, body, signup };
}
test("Better Auth signup, database session, revocation and password login", async t => {
  const { client, db, api, body, signup } = await authFixture(t);
  const cookies = signup.headers.getSetCookie();
  assert.equal(cookies.length, 1);
  const headers = new Headers({ cookie: cookies[0].split(";")[0] });
  assert.equal((await api.getSession({ headers })).user.name, "Tester");
  await api.signOut({ headers });
  assert.equal(await api.getSession({ headers }), null);
  const login = await api.signInEmail({ body, returnHeaders: true });
  assert.equal(login.response.user.name, "Tester");
  const active = new Headers({ cookie: login.headers.getSetCookie()[0].split(";")[0] });
  const other = await api.signInEmail({ body, returnHeaders: true });
  const second = new Headers({ cookie: other.headers.getSetCookie()[0].split(";")[0] });
  const previous = (await client.execute("SELECT password_hash FROM accounts")).rows[0].password_hash;
  assert.match(previous, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  const next = "another orchard at dawn";
  assert.equal(await verifiedCredential(db, 1, ""), null);
  assert.equal(await verifiedCredential(db, 1, "incorrect password"), null);
  assert.equal(await verifiedCredential(db, 1, body.password), previous);
  const rotated = await rotatePassword(db, active, 1, previous, body.password, next);
  const fresh = new Headers({ cookie: rotated.getSetCookie()[0].split(";")[0] });
  assert.equal((await api.getSession({ headers: fresh })).user.name, "Tester");
  assert.equal(await api.getSession({ headers: active }), null);
  assert.equal(await api.getSession({ headers: second }), null);
  assert.equal((await client.execute("SELECT COUNT(*) AS n FROM sessions")).rows[0].n, 1);
  assert.equal(await rotatePassword(db, fresh, 1, previous, body.password, next), false);
  await assert.rejects(api.signInEmail({ body }), { statusCode: 401 });
  assert.equal((await api.signInEmail({ body: { ...body, password: next } })).user.name, "Tester");
});

test("signup rejects oversized usernames and emails before database access", async () => {
  const data = new FormData();
  data.set("username", "a".repeat(101));
  data.set("email", "x".repeat(90) + "@example.com");
  data.set("password", "a safe synthetic test phrase");
  assert.deepEqual(await validateSignup(data), {
    username: "Use at most 100 characters.",
    email: "Use at most 100 characters.",
  });
});

test("new passwords use code point limits without composition rules", () => {
  assert.match(newPasswordError("abcdefghijklm🎲"), /at least 15/);
  assert.equal(newPasswordError("abcdefghijklmn🎲"), undefined);
  assert.equal(newPasswordError("a".repeat(255) + "🎲"), undefined);
  assert.match(newPasswordError("🎲".repeat(257)), /at most 256/);
  assert.match(newPasswordError("password12345678"), /too common/);
  assert.match(newPasswordError("1234".repeat(5)), /too common/);
});

test("legacy bcrypt retains its byte limit and Argon2id distinguishes longer inputs", async () => {
  const password = "a".repeat(72);
  const legacy = await bcrypt.hash(password, 4);
  assert.equal(await verifyPassword({ password, hash: legacy }), true);
  assert.equal(await verifyPassword({ password: password + "b", hash: legacy }), false);
  const hash = await hashPassword(password + "b");
  assert.equal(await verifyPassword({ password: password + "b", hash }), true);
  assert.equal(await verifyPassword({ password: password + "c", hash }), false);
});

test("padded breach lookup sends only a prefix, ignores padding and fails closed", async t => {
  const password = "synthetic test phrase";
  const digest = createHash("sha1").update(password).digest("hex").toUpperCase();
  const mock = t.mock.method(globalThis, "fetch", async () => new Response(digest.slice(5) + ":1"));
  assert.match(await breachError(password), /breach/);
  const [url, options] = mock.mock.calls[0].arguments;
  assert.equal(url, "https://api.pwnedpasswords.com/range/" + digest.slice(0, 5));
  assert.equal(options.headers["Add-Padding"], "true");
  assert.equal(options.body, undefined);
  mock.mock.mockImplementation(async () => new Response(digest.slice(5) + ":0"));
  assert.equal(await breachError(password), undefined);
  mock.mock.mockImplementation(async () => new Response("invalid"));
  assert.match(await breachError(password), /unavailable/);
  mock.mock.mockImplementation(async () => { throw new Error("offline"); });
  assert.match(await breachError(password), /unavailable/);
});

test("email factor opt-in and opt-out require distinct session-bound codes", async t => {
  const { db, client, body, api } = await authFixture(t);
  assert.equal(await factorEnabled(db, 1), false);
  const enable = { userId: 1, sessionId: "1", oldEmail: body.email, email: body.email, purpose: "enable" };
  const token = newToken(), code = await issueCode(db, enable, token);
  assert.equal(await changeFactor(db, { ...enable, purpose: "disable" }, token, code), false);
  assert.equal(await changeFactor(db, { ...enable, sessionId: "2" }, token, code), false);
  assert.equal(await changeFactor(db, enable, token, code), true);
  assert.equal(await factorEnabled(db, 1), true);
  await assert.rejects(api.signInEmail({ body }), /Failed to create session/i);
  const state = await loginState(db, body.email);
  assert.equal(state.purpose, "login");
  const login = newToken(), otp = await issueCode(db, state, login);
  const attempt = code => completeLogin(db, state, body.password, new Headers(), { token: login, code });
  assert.equal(await completeLogin(db, state, body.password, new Headers()), false);
  assert.equal(await attempt("00000x"), false);
  assert.equal((await activeSessions(db, 1)).length, 1);
  assert.deepEqual((await Promise.all([attempt(otp), attempt(otp)])).sort(), [false, true]);
  assert.equal((await activeSessions(db, 1)).length, 2);
  const disable = { ...enable, purpose: "disable" };
  assert.equal(await changeFactor(db, disable, token, code), false);
  const next = newToken(), second = await issueCode(db, disable, next);
  assert.equal(await changeFactor(db, disable, next, second), true);
  assert.equal(await factorEnabled(db, 1), false);
  assert.equal((await client.execute("SELECT count(*) n FROM sessions")).rows[0].n, 1);
});

test("legacy accounts verify ownership on next login without enabling two-step login", async t => {
  const { db, body, client } = await authFixture(t);
  await client.execute("UPDATE users SET email_verified=0");
  const state = await loginState(db, body.email);
  assert.equal(state.purpose, "legacy");
  const token = newToken(), code = await issueCode(db, state, token);
  assert.equal(await completeLogin(db, state, body.password, new Headers(), { token, code }), true);
  assert.equal((await loginState(db, body.email)).purpose, undefined);
  assert.equal(await factorEnabled(db, 1), false);
});

test("session management only revokes another session owned by the signed-in user", async t => {
  const { db, api, body, client } = await authFixture(t);
  await api.signInEmail({ body });
  await client.execute("INSERT INTO sessions(id,user_id,expires_at) VALUES (3,2,2147483647)");
  assert.equal(await revokeSession(db, 1, 1, 1), false);
  assert.equal(await revokeSession(db, 1, 1, 3), false);
  assert.equal(await revokeSession(db, 1, 99, 2), false);
  assert.equal(await revokeSession(db, 1, 1, 2), true);
  assert.deepEqual((await activeSessions(db, 1)).map(s => s.id), [1]);
  assert.deepEqual((await activeSessions(db, 2)).map(s => s.id), [3]);
});

test("network limits cover different accounts and persist across database handles", async t => {
  const { client, db } = await authFixture(t);
  const other = drizzle({ client, relations });
  const attempts = await Promise.all(Array.from({ length: 31 }, (_, i) =>
    recordAttempt(i % 2 ? other : db, "login", "name" + i, "192.0.2.1", 1000)));
  assert.equal(attempts.filter(Boolean).length, 30);
  assert.equal(await recordAttempt(db, "signup", "different", "192.0.2.1", 20999), null);
  assert.ok(await recordAttempt(other, "login", "different", "192.0.2.2", 20999));
  assert.ok(await recordAttempt(db, "login", "different", "192.0.2.1", 21000));
  const audit = (await client.execute("SELECT * FROM auth_audit")).rows;
  assert.equal(audit.filter(r => r.outcome === "blocked:network").length, 2);
  assert.doesNotMatch(JSON.stringify(audit), /192\.0\.2|name0|different/);
});

test("repeated limits double the cooldown, with recovery after quiet time", async t => {
  const { db } = await authFixture(t);
  const hit = now => recordAttempt(db, "login", "account", "unknown", now);
  for (const start of [0, 10000, 2000000]) {
    for (let i = 0; i < 3; i++) assert.ok(await hit(start));
    assert.equal(await hit(start), null);
    const delay = start === 10000 ? 20000 : 10000;
    assert.equal(await hit(start + delay - 1), null);
  }
  assert.ok(await hit(2010000));
});

test("untrusted client forwarding headers never select a network identity", () => {
  delete process.env.AUTH_TRUSTED_IP_HEADER;
  const source = new Headers({ "x-forwarded-for": "192.0.2.1", "x-client": "192.0.2.2" });
  assert.equal(networkOf(source), "unknown");
  process.env.AUTH_TRUSTED_IP_HEADER = "x-client";
  assert.equal(networkOf(source), "192.0.2.2");
  source.set("x-client", "192.0.2.1,192.0.2.2");
  assert.equal(networkOf(source), "unknown");
  delete process.env.AUTH_TRUSTED_IP_HEADER;
});


test("distinct failed logins trigger a shared spray cooldown without blocking other sources", async t => {
  const { db, client } = await authFixture(t);
  const network = "192.0.2.60";
  for (let i = 0; i < 10; i++) {
    const id = await recordAttempt(db, "login", "person" + i, network, 1000);
    assert.ok(id);
    await client.execute({ sql: "UPDATE auth_audit SET outcome='invalid' WHERE id=?", args: [id] });
  }
  assert.ok(await recordAttempt(db, "login", "new", network, 2000));
  assert.equal(await recordAttempt(db, "login", "different", network, 3000), null);
  assert.equal((await client.execute("SELECT outcome FROM auth_audit ORDER BY id DESC LIMIT 1")).rows[0].outcome, "blocked:spray");
  assert.ok(await recordAttempt(db, "login", "different", "192.0.2.61", 3000));
  assert.equal(await recordAttempt(db, "login", "different", network, 12999), null);
  assert.ok(await recordAttempt(db, "login", "different", network, 13000));
});

test("outbound email budget spans unrelated identities and networks", async t => {
  const { db } = await authFixture(t);
  for (let i = 0; i < 30; i++)
    assert.ok(await recordAttempt(db, "mail", "account" + i, "network" + i, 0));
  assert.equal(await recordAttempt(db, "mail", "fresh", "another", 9999), null);
  assert.ok(await recordAttempt(db, "mail", "fresh", "another", 10000));
});


import { authPolicy } from "../src/lib/server-policy.ts";
test("sixteen players sharing an address can complete two-step login together",async t=>{
  const {db,client}=await authFixture(t);
  for(let i=0;i<16;i++){
    const identity="player"+i+"@example.org";
    for(const [action,outcome] of [["login","challenge"],["mail",null],["verify","success"]]){
      const id=await recordAttempt(db,action,identity,"192.0.2.12",1000);
      assert.ok(id,action+" for "+i);
      if(outcome) await settleAttempt(db,id,outcome);
    }
  }
  assert.equal((await client.execute("select hits from auth_buckets where key like 'net:%'")).rows[0].hits,20);
});
test("success credit is one-time, local to the source and never refunds failures",async t=>{
  const {db,client}=await authFixture(t);
  for(const [source,outcome] of [["a","success"],["a","success"],["b","success"],["a","invalid"]]){
    const id=await recordAttempt(db,"login","player",source,1000);
    assert.ok(id);
    await settleAttempt(db,id,outcome);
    await settleAttempt(db,id,"success");
  }
  assert.equal((await client.execute("select hits from auth_buckets where key like 'login:%'")).rows[0].hits,2.25);
});
test("mail uses a common normalized recipient budget across networks",async t=>{
  const {db}=await authFixture(t);
  for(let i=0;i<6;i++) assert.ok(await recordAttempt(db,"mail","Name@example.org","device"+i,0));
  assert.equal(await recordAttempt(db,"mail"," name@EXAMPLE.org ","other",0),null);
  assert.ok(await recordAttempt(db,"mail","name@example.org","other",120000));
});
test("logging prunes audit and bucket data at the retention boundary",async t=>{
  const {db,client}=await authFixture(t);
  await recordAttempt(db,"login","old","a",0);
  await recordAttempt(db,"login","new","b",1);
  await recordAttempt(db,"account","new","c",authPolicy.retention);
  assert.deepEqual((await client.execute("select time from auth_audit order by time")).rows.map(r=>r.time),[1,authPolicy.retention]);
  assert.equal((await client.execute("select * from auth_buckets where touched=0")).rows.length,0);
});

test("anonymous signup and recovery requests leave two slots for password-proven mail",async t=>{
  const {db}=await authFixture(t);
  const request=action=>recordAttempt(db,action,"recipient@example.org","network",0);
  for(let i=0;i<4;i++) assert.ok(await request("public-mail"));
  assert.equal(await request("public-mail"),null);
  assert.ok(await request("mail"));
  assert.ok(await request("mail"));
  assert.equal(await request("mail"),null);
});

test("audit row ceiling applies even during a burst within retention",async t=>{
  const {db,client}=await authFixture(t);
  await recordAttempt(db,"login","old","network",0);
  await client.execute({sql:"update sqlite_sequence set seq=? where name='auth_audit'",args:[authPolicy.maxAuditRows]});
  await recordAttempt(db,"account","new","network",1);
  assert.deepEqual((await client.execute("select id from auth_audit")).rows.map(row=>row.id),[authPolicy.maxAuditRows+1]);
});

test("deployment check requires recent matching audit entries from distinct networks",async t=>{
  const {checkIngress}=await import("../scripts/capacity.mjs");
  const {DatabaseSync}=await import("node:sqlite");
  const {db,client}=await authFixture(t);
  const audit=new DatabaseSync(":memory:");
  t.after(()=>{audit.close();delete process.env.AUTH_TRUSTED_IP_HEADER;});
  process.env.AUTH_TRUSTED_IP_HEADER="x-test-ip";
  const probes=[{email:"a@example.org",ip:"192.0.2.1"},{email:"b@example.org",ip:"2001:db8::2"}];
  audit.exec("create table auth_audit(id,time,action,subject,network)");
  for(const {email,ip} of probes) await recordAttempt(db,"login",email,networkOf(new Headers({"x-test-ip":ip})),100);
  for(const row of (await client.execute("select * from auth_audit")).rows)
    audit.prepare("insert into auth_audit values(?,?,?,?,?)").run(row.id,row.time,row.action,row.subject,row.network);
  checkIngress(audit,probes,101);
  assert.throws(()=>checkIngress(audit,[probes[0],probes[0]],101),/distinct networks/);
  assert.throws(()=>checkIngress(audit,probes,100+authPolicy.probeWindow),/mismatched/);
  assert.throws(()=>checkIngress(audit,[{...probes[0],ip:"192.0.2.9"},probes[1]],101),/mismatched/);
});

import { attemptDecision } from "../src/lib/auth-limit.ts";
test("progressive cooldown messages show remaining time without extending the block",async t=>{
  const {db}=await authFixture(t);
  const hit=now=>attemptDecision(db,"mail","recipient@example.org","unknown",now);
  for(const start of [0,120000]){
    for(let i=0;i<6;i++) assert.equal(typeof await hit(start),"number");
    const minutes=start===0?2:4;
    assert.deepEqual(await hit(start),{retry:"Too many attempts. Try again in "+minutes+" minutes."});
    assert.deepEqual(await hit(start+minutes*60000-1),{retry:"Too many attempts. Try again in 1 second."});
  }
  assert.equal(typeof await hit(360000),"number");
});
