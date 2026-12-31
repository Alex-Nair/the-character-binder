import test from "node:test";
import assert from "node:assert/strict";
import { database } from "./fixtures/database.mjs";
import { seed } from "./fixtures/sheets.mjs";
import { partyList, changeParty } from "../src/lib/parties.ts";
test("private parties, reader membership, revocation and safe deletion", async (t) => {
  const {client,db} = await database(t);
  await seed(client);
  await client.query(`
 update users set username='Sam' where id=2;
 insert into sheets(id,owner_id,name,image,system,is_blueprint) values(3,2,'Shared','','Game',false),(4,2,'Private','','Game',false); select setval('sheets_id_seq',(select max(id) from sheets));
 insert into sheet_access(sheet_id,user_id,write_access) values(3,1,false);`);
  const save = (action, fields = {}, user = 1) => {
    const form = new FormData();
    for (const [key, value] of Object.entries({ action, party: 1, ...fields }))
      form.set(key, value);
    return changeParty(db, user, form);
  };
  assert.ok(await save("create", { name: " " }));
  await save("create", { name: "Zulu" });
  await save("create", { name: "alpha" });
  assert.deepEqual(
    (await partyList(db, 1)).groups.map((p) => p.name),
    ["alpha", "Zulu"],
  );
  assert.deepEqual((await partyList(db, 2)).groups, []);
  for (const action of ["edit", "delete", "remove", "add"])
    assert.ok(
      await save(action, { name: "Bad", confirm: "Zulu", character: 3 }, 2),
    );
  for (const character of [1, 4]) assert.ok(await save("add", { character }));
  for (const character of [2, 3, 3])
    assert.equal(await save("add", { character }), undefined);
  await save("add", { party: 2, character: 2 });
  await save("edit", { name: "Beta", image: "portrait" });
  const party = (await partyList(db, 1)).groups[1];
  assert.equal(party.image, "portrait");
  assert.deepEqual(party.members.sort(), [2, 3]);
  await save("remove", { character: 2 });
  await client.query("delete from sheet_access where sheet_id=3");
  assert.deepEqual((await partyList(db, 1)).groups[1].members, []);
  assert.ok(await save("delete", { party: 2, confirm: "wrong" }));
  await save("delete", { party: 2, confirm: "alpha" });
  const remaining = await partyList(db, 1);
  assert.equal(remaining.groups.length, 1);
  assert.equal(remaining.characters.owned[0].id, 2);
});
