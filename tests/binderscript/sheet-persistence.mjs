import {seed} from "../fixtures/sheets.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { database } from "../fixtures/database.mjs";
import { readSheet } from "../../src/lib/sheet/data.ts";
test("hidden calculations run for readers, no reader writes, no persisted failure clamps", async t => {
  const {client,db} = await database(t);
  {
    await seed(client);
    await client.query("update sheets set system='Test',is_blueprint=false where id=1; update features set function_code='hp=42'");
    const read = (user) =>
      db.transaction((tx) => readSheet(tx, 1, user, false, true));
    const value = async () =>
      (await client.query("select value from statistics")).rows[0].value;
    const reader = await read(2);
    assert.equal(reader.Statistic[0].value, 42);
    assert.equal(reader.Feature.length, 1);
    assert.equal(reader.Feature[0].concealed, true);
    assert.equal(reader.Feature[0].functionCode, "");
    assert.equal(await value(), 80);
    await client.query("update features set function_code='hp=5;bad++'");
    assert.deepEqual((await read(1)).errors.map(e => e.message), ["Unknown reference: bad"]);
    assert.equal(await value(), 80);
    await client.query("update features set function_code=''");
    await read(1);
    assert.equal(await value(), 80);
    await client.query("update features set function_code='hp=40'");
    await read(1);
    assert.equal(await value(), 40);

  }
});
