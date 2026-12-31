import test from "node:test";
import assert from "node:assert/strict";
import { database } from "./fixtures/database.mjs";
import { drizzle } from "drizzle-orm/node-postgres";
import { relations } from "../src/db/schema.ts";
import { snapshot, renderSheet } from "../src/lib/sheet/data.ts";
import { original } from "../src/lib/sheet/version.ts";
import { checkRevision, writeCharacter } from "../src/lib/sheet/sync.ts";

import { seed } from "./fixtures/sheets.mjs";
import { createPool } from "../src/db/pool.ts";
test("independent connections: edits, collisions, access changes and rollback", async t=>{
    const {client:a,url}=await database(t);
    const b=createPool(url);
    t.after(()=>b.end());
    await seed(a);
    await a.query("update sheets set system='Test', is_blueprint=false where id=1");
    const owner = drizzle({ client: a, relations }),
      writer = drizzle({ client: b, relations });
    const read = async (db, user) =>
      renderSheet(
        await db.transaction((tx) => snapshot(tx, 1, user, false), {
          isolationLevel: "repeatable read",
        }),
      );
    const one = await read(owner, 1),
      two = await read(writer, 3);
    function save(user, base, fields) {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) form.set(k, v);
      form.set("original", original(base, form));
      return writeCharacter(user === 1 ? owner : writer, 1, user, form, []);
    }
    const damage = {
      action: "value",
      id: 1,
      kind: "Statistic",
      mode: "Subtract",
      value: 5,
    };
    const set = { ...damage, mode: "Set", value: 36 };
    await Promise.all([save(1, one, damage), save(3, two, damage)]);
    assert.equal((await read(writer, 3)).Statistic[0].value, 70);
    assert.equal((await checkRevision(owner, 1, 1)).revision, 2);
    const conflict = await save(3, two, set);
    assert.equal(conflict.conflict, true);
    assert.equal(conflict.data.Statistic[0].value, 70);
    const rename = { action: "metadata", field: "name", name: "New" };
    const results = await Promise.all([
      save(1, one, rename),
      save(3, two, { ...rename, name: "Different" }),
    ]);
    assert.equal(results.filter((r) => r.conflict).length, 1);
    assert.equal((await checkRevision(writer, 1, 3)).revision, 3);
    await assert.rejects(
      save(3, two, { action: "metadata", field: "system", system: " " }),
    );
    assert.equal((await checkRevision(writer, 1, 3)).revision, 3);
    const draft = {
      action: "save", kind: "Category", id: 1, icon: "", sortOrder: 0,
      name: "Writer draft",
    };
    await save(1, one, { ...draft, name: "Owner edit" });
    const warning = await save(3, two, draft);
    assert.equal(warning.conflict, true);
    assert.equal((await read(owner, 1)).Category[0].name, "Owner edit");
    // A third edit while the prompt is open requires another confirmation.
    await save(1, warning.data, { ...draft, name: "Another edit" });
    const again = await save(3, warning.data, draft);
    assert.equal(again.conflict, true);
    const confirmed = await save(3, again.data, draft);
    assert.equal(confirmed.conflict, false);
    assert.equal((await read(owner, 1)).Category[0].name, draft.name);
    await a.query("update sheet_access set write_access=false where user_id=3");
    await assert.rejects(save(3, confirmed.data, draft), /Write access/);
    assert.equal((await checkRevision(writer, 1, 3)).role, "READER");
    await assert.rejects(save(3, two, damage), /Write access/);
    await a.query("delete from sheet_access where user_id=3");
    assert.equal(await checkRevision(writer, 1, 3), null);
    assert.equal(await save(3, two, damage), null);
});
