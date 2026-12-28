import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { relations } from "../src/db/schema.ts";
import { seed } from "./fixtures/sheets.mjs";
import { snapshot } from "../src/lib/sheet/data.ts";
import { checkRevision, writeSheet } from "../src/lib/sheet/sync.ts";

async function fixture(t, blueprint) {
  const client = createClient({ url: "file::memory:" });
  t.after(() => client.close());
  await seed(client);
  await client.executeMultiple(`
    INSERT INTO users VALUES(1,'Owner'),(2,'Reader'),(3,'Writer'),(4,'Other');
    INSERT INTO sheet_access VALUES(2,2,0),(2,3,1);
  `);
  const db = drizzle({ client, relations });
  const id = blueprint ? 1 : 2;
  const form = new FormData();
  form.set("action", "metadata");
  form.set("field", "name");
  form.set("original", blueprint ? "Test" : "Character");
  form.set("name", "Changed");
  // A submitted owner ID cannot override the authenticated principal.
  form.set("user", "1");
  return {
    read: user => db.transaction(tx => snapshot(tx, id, user, blueprint)),
    poll: user => checkRevision(db, id, user, blueprint),
    write: user => writeSheet(db, id, user, form, [], blueprint),
    revoke: () => client.execute("DELETE FROM sheet_access WHERE user_id=3"),
    wrongKind: () => checkRevision(db, id, 1, !blueprint),
    form,
  };
}

for (const blueprint of [true, false]) {
  const kind = blueprint ? "blueprint" : "character";
  for (const [user, role] of [[1,"OWNER"], [2,"READER"], [3,"WRITER"], [4,null], [null,null]]) {
    test(kind + " read, poll and write as " + (user ?? "no session"), async t => {
      const f = await fixture(t, blueprint);
      const state = await f.read(user);
      assert.equal(state?.role ?? null, role);
      assert.equal((await f.poll(user))?.role ?? null, role);
      if (role) assert.equal(state.access.length, role === "OWNER" ? 2 : 0);
      if (role === "READER") await assert.rejects(f.write(user), /Write access required/);
      else if (!role) assert.equal(await f.write(user), null);
      else assert.equal((await f.write(user)).data.sheet.name, "Changed");
      assert.equal((await f.poll(1)).revision, role === "OWNER" || role === "WRITER" ? 1 : 0);
    });
  }
  test(kind + " rejects a stale writer after revocation", async t => {
    const f = await fixture(t, blueprint);
    assert.equal((await f.read(3)).role, "WRITER");
    await f.revoke();
    assert.equal(await f.read(3), null);
    assert.equal(await f.poll(3), null);
    assert.equal(await f.write(3), null);
    assert.equal((await f.poll(1)).revision, 0);
  });
  test(kind + " rejects writer deletion even with correct confirmation", async t => {
    const f = await fixture(t, blueprint);
    f.form.set("action", "destroy");
    f.form.set("original", "0");
    f.form.set("confirm", blueprint ? "Test" : "Character");
    await assert.rejects(f.write(3), /Owner access required/);
    assert.equal((await f.poll(1)).revision, 0);
  });
  test(kind + " cannot be accessed via the other sheet type", async t => {
    const f = await fixture(t, blueprint);
    assert.equal(await f.wrongKind(), null);
  });
}
