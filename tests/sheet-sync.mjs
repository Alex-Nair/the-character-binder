import test from "node:test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { relations } from "../src/db/schema.ts";
import { snapshot, renderSheet } from "../src/lib/sheet/data.ts";
import { original } from "../src/lib/sheet/version.ts";
import { checkRevision, writeCharacter } from "../src/lib/sheet/sync.ts";

async function exercise(dir) {
  const url = pathToFileURL(join(dir, "sheet.db")).href;
  const a = createClient({ url }),
    b = createClient({ url });
  try {
    await a.executeMultiple(`
PRAGMA foreign_keys=ON;
create table sheets(id,owner_id,name,image,system,is_blueprint,created_at,updated_at,revision);
create table users(id,username);
create table sheet_access(sheet_id,user_id,write_access);
create table categories(id,sheet_id,name,icon,sort_order);
create table sections(id integer primary key,category_id,name,icon,sort_order,colour);
create table statistics(id,section_id,name,identifier,icon,colour,sort_order,has_maximum,type,bar,value);
create table variables(id,section_id,name,identifier,icon,colour,sort_order,has_maximum,type,bar,hidden);
create table features(id,section_id,name,icon,colour,sort_order,activation_state,subtitle,description,function_code,execution_order,hidden,hide_description);
create table events(id integer primary key,section_id references sections(id) on delete cascade,name,icon,colour,sort_order,subtitle,description,function_code,hidden,hide_description);
insert into sheets values(1,1,'Test','','Test',0,0,0,0);
insert into sheet_access values(1,2,0),(1,3,1);
insert into categories values(1,1,'Main','',0);
insert into sections values(1,1,'Base','',0,'White');
insert into statistics values(1,1,'Life','hp','','White',0,1,'STANDARD',0,80);
insert into features values(1,1,'Core','','White',0,'ALWAYS ENABLED','','','hp=100',0,1,0);`);
    const owner = drizzle({ client: a, relations }),
      writer = drizzle({ client: b, relations });
    const read = async (db, user) =>
      renderSheet(
        await db.transaction((tx) => snapshot(tx, 1, user, false), {
          behavior: "deferred",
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
    await a.execute("update sheet_access set write_access=0 where user_id=3");
    await assert.rejects(save(3, confirmed.data, draft), /Write access/);
    assert.equal((await checkRevision(writer, 1, 3)).role, "READER");
    await assert.rejects(save(3, two, damage), /Write access/);
    await a.execute("delete from sheet_access where user_id=3");
    assert.equal(await checkRevision(writer, 1, 3), null);
    assert.equal(await save(3, two, damage), null);
  } finally {
    a.close();
    b.close();
  }
}
if (process.argv[2] === "exercise") {
  await exercise(process.argv[3]);
} else
  test("independent connections: edits, collisions, access changes and rollback", async () => {
    const dir = await mkdtemp(join(tmpdir(), "binder-sync-"));
    try {
      // libSQL can hold a file handle until process exit on Windows.
      execFileSync(
        process.execPath,
        ["--import", "tsx", fileURLToPath(import.meta.url), "exercise", dir],
        { stdio: "inherit" },
      );
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  });
