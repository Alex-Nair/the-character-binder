import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { relations } from "../src/db/schema.ts";
import { createAuth } from "../src/lib/auth.ts";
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
  const { api } = await createAuth(drizzle({ client, relations }));
  const body = { email: "test@example.com", password: "Example123!" };
  const signup = await api.signUpEmail({
    body: { ...body, name: "Tester" }, returnHeaders: true,
  });
  const cookies = signup.headers.getSetCookie();
  assert.equal(cookies.length, 1);
  const headers = new Headers({ cookie: cookies[0].split(";")[0] });
  assert.equal((await api.getSession({ headers })).user.name, "Tester");
  await api.signOut({ headers });
  assert.equal(await api.getSession({ headers }), null);
  assert.equal((await api.signInEmail({ body })).user.name, "Tester");
});
