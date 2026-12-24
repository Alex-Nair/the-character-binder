import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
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
import { resetLink, sendMail } from "../src/lib/mail.ts";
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
  assert.equal(await resetTarget(db, first), 1);
  assert.equal(await resetTarget(db, newToken()), null);
  assert.equal(await redeem(db, first, input.password), true);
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
    assert.equal(payload.text, "https://test.example.org/passwordreset?k=test");
    return new Response("{}");
  });
  await sendMail(input.email, "Reset", resetLink("test"));
});
