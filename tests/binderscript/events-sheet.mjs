import {seed} from "../fixtures/sheets.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { database } from "../fixtures/database.mjs";
import { readSheet } from "../../src/lib/sheet/data.ts";
import { mutate } from "../../src/lib/sheet/mutate.ts";

test("Events respect permissions, persist on demand, recalculate and roll back errors", async t => {
  const {client,db} = await database(t);
  {
    await seed(client);
    await client.query("update sheets set system='Test',is_blueprint=false where id=1; update features set function_code='hp=100'");
    const apply = (user, fields = {}) =>
      db.transaction(async (tx) => {
        const data = await readSheet(tx, 1, user, false);
        const form = new FormData();
        for (const [k, v] of Object.entries({ kind: "Event", ...fields }))
          form.set(k, v);
        await mutate(tx, data, form);
        return readSheet(tx, 1, user, false, true);
      });
    const create = {
      action: "save",
      sectionId: 1,
      categoryId: 1,
      name: "Take Damage",
      colour: "Red",
      icon: "",
      sortOrder: -2,
      description: "HP {hp}",
      functionCode: "param amount: number\nhp-=amount",
    };
    const run = { action: "execute", id: 1, "param.amount": 12.5 };
    const initial = await apply(1, create);
    assert.equal(initial.Event[0].displayDescription, "HP 80");
    const reader = await db.transaction((tx) => readSheet(tx, 1, 2, false));
    assert.equal(reader.Event[0].functionCode, "");
    await assert.rejects(apply(2, run), /Write access/);
    await assert.rejects(apply(3, { ...run, id: 101 }), /no longer exists/);
    const updated = await apply(3, { ...run, functionCode: "hp=0" });
    assert.equal(updated.Statistic[0].value, 67.5);
    assert.equal(updated.Event[0].displayDescription, "HP 68");
    await apply(3, {
      ...create,
      id: 1,
      hidden: "on",
      functionCode: "hp=10; hp.max=1",
    });
    await assert.rejects(apply(3, run), /only change statistic/);
    const final = await db.transaction((tx) => readSheet(tx, 1, 2, false));
    assert.equal(final.Event.length, 1);
    assert.equal(final.Event[0].concealed, true);
    assert.equal(final.Event[0].functionCode, "");
    await assert.rejects(apply(2, run), /Write access required/);
    assert.equal(final.Statistic[0].value, 67.5);
    await client.query("delete from sections");
    assert.equal((await client.query("select * from events")).rows.length, 0);

  }
});
