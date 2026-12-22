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
import { allowAttempt } from "../src/lib/auth-limit.ts";

test("auth attempts share a case-insensitive rolling window per action", t => {
  t.mock.timers.enable({ apis: ["Date"], now: 100000 });
  for (let i = 0; i < 3; i++) assert.ok(allowAttempt("login", "A@example.com"));
  assert.equal(allowAttempt("login", " a@example.com "), false);
  assert.ok(allowAttempt("signup", "a@example.com"));
  assert.ok(allowAttempt("login", "b@example.com"));
  t.mock.timers.tick(10000);
  assert.ok(allowAttempt("login", "a@example.com"));
});

test("Better Auth signup, database session, revocation and password login", async t => {
  process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
  process.env.BETTER_AUTH_URL = "http://localhost:3000";
  const client = createClient({ url: "file::memory:" });
  t.after(() => client.close());
  await client.executeMultiple(`
    CREATE TABLE users(id INTEGER PRIMARY KEY, username, email, email_verified, image, created_at, updated_at);
    CREATE TABLE accounts(id INTEGER PRIMARY KEY, user_id INTEGER, account_id, provider_id,
      password_hash, access_token, refresh_token, id_token, access_token_expires_at,
      refresh_token_expires_at, scope, created_at, updated_at);
    CREATE TABLE sessions(id INTEGER PRIMARY KEY, user_id INTEGER, token, expires_at,
      ip_address, user_agent, created_at, updated_at);
  `);
  const db = drizzle({ client, relations });
  const { api } = await createAuth(db);
  const body = { email: "test@example.com", password: "the orchard at twilight" };
  const signup = await api.signUpEmail({
    body: { ...body, name: "Tester" }, returnHeaders: true,
  });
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
