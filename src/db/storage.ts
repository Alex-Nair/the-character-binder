import type { Client } from "@libsql/client";
import { sql } from "drizzle-orm";
import { serializeWrite, type DB, type Tx } from "./auth-storage";

// SQLite adapter. A sheet has one materialized charge. Other owner-linked rows
// get separate charges so cascading deletes work even after a parent disappears.
// Row cost = 24 bytes + 8 per scalar or 4 + UTF-8 bytes per string.
const separate = {
  parties: ["owner_id", "id"],
  sheet_access: ["(select owner_id from sheets where id=@sheet_id)", "sheet_id", "user_id"],
  character_party_links: ["(select owner_id from parties where id=@party_id)", "party_id", "character_id"],
};
const content = ["sheets","categories","sections","statistics","variables","features","events"];
const installed = new WeakMap<Client, Promise<void>>();
export function installStorage(client: Client) {
  const pending = installed.get(client);
  if (pending) return pending;
  const task = serializeWrite(() => install(client)).catch(error => { installed.delete(client); throw error; });
  installed.set(client, task);
  return task;
}

export function reconcileStorage(client: Client) {
  return serializeWrite(() => install(client, true));
}

async function install(client: Client, force = false) {
  const tx = await client.transaction("write");
  try {
    const run = (statement: string) => tx.execute(statement);
    const columns = new Map<string,string[]>();
    for (const table of [...content, ...Object.keys(separate)]) {
      const fields = (await run("pragma table_info(" + table + ")")).rows.map(row => String(row.name));
      if (fields.length) columns.set(table, fields);
    }
    const hasUsers = (await run("pragma table_info(users)")).rows.length > 0;
    const version = "4:" + hasUsers + ":" + JSON.stringify([...columns]);
    const expectedTriggers = 3 * columns.size + 2 + Number(hasUsers) +
      Number(columns.has("sheet_access")) + Number(columns.has("character_party_links"));
    await run("create table if not exists storage_version(version text primary key)");
    if (!force && (await run("select version from storage_version")).rows[0]?.version === version &&
        (await run("select count(*) n from sqlite_master where type='trigger' and name glob 'meter_*'")).rows[0].n === expectedTriggers &&
        (await run("select count(*) n from sqlite_master where name in ('storage_measure','storage_budget','storage_exports','storage_items','storage_totals','storage_dirty')")).rows[0].n === 6) {
      await tx.commit();
      return;
    }
    const cost = (name: string, alias: string) => "24" + columns.get(name)!.map(field => {
      if (!/^[a-z_]+$/.test(field)) throw new Error("Unsupported column in storage schema");
      const v = alias + "." + field;
      return " + case when typeof(" + v + ")='text' then 4+length(cast(" + v + " as blob)) else 8 end";
    }).join("");
    await run("create table if not exists storage_items(kind text, ref text, owner integer not null, bytes integer not null, primary key(kind,ref)) without rowid");
    await run("create table if not exists storage_totals(owner integer primary key, bytes integer not null, delta integer not null)");
    await run("create index if not exists storage_changed on storage_totals(delta) where delta<>0");
    await run("create table if not exists storage_dirty(sheet integer primary key)");
    await run("create table if not exists storage_budget(owner integer primary key, debt real not null, tokens real not null, touched integer not null)");
    await run("create table if not exists storage_exports(owner integer primary key, debt real not null, tokens real not null, touched integer not null)");
    // Retire previous account-data charges, including triggers on upgraded databases.
    for (const table of ["users","accounts","sessions","email_factors","email_challenges","password_resets"])
      for (const event of ["insert","update","delete"])
        await run("drop trigger if exists meter_"+table+"_"+event);
    await run("delete from storage_items");
    await run("delete from storage_totals");
    await run("delete from storage_dirty");
    for (const event of ["insert","delete"]) {
      const row = event === "insert" ? "new" : "old";
      const change = (event === "insert" ? "" : "-") + row + ".bytes";
      await run("create trigger if not exists meter_total_" + event + " after " + event +
        " on storage_items begin insert into storage_totals values (" + row + ".owner," + change + "," + change +
        "),(0," + change + "," + change + ") on conflict(owner) do update set bytes=bytes+excluded.bytes, delta=delta+excluded.delta; end");
    }
    await run("drop trigger if exists meter_remove_budget");
    if (hasUsers) await run("create trigger meter_remove_budget after delete on users begin " +
      "delete from storage_budget where owner=old.id; delete from storage_exports where owner=old.id; " +
      "delete from storage_totals where owner=old.id and bytes=0; end");
    for (const [name,[owner,...keys]] of Object.entries(separate)) {
      if (!columns.has(name)) continue;
      const key = (alias: string) => keys.map(k => alias+"."+k).join("||':'||");
      const add = (alias: string) => {
        const who = owner.includes("@") ? owner.replace("@",alias+".") : alias+"."+owner;
        return "insert into storage_items select '"+name+"',"+key(alias)+","+who+","+cost(name,alias)+
          (alias === "r" ? " from "+name+" r" : "")+" where "+who+" is not null";
      };
      await run(add("r"));
      // Reassign grants and party links with their parent, without updating the
      // domain rows or firing permission-management triggers.
      if (owner.includes("@")) {
        const parent = name === "sheet_access" ? "sheets" : "parties";
        const match = "r." + keys[0] + "=new.id";
        await run("drop trigger if exists meter_owner_" + name);
        await run("create trigger meter_owner_" + name + " after update of owner_id on " + parent +
          " when old.owner_id<>new.owner_id begin delete from storage_items where kind='" + name +
          "' and ref in (select " + key("r") + " from " + name + " r where " + match + ");" +
          add("r") + " and " + match + "; end");
      }
      for (const event of ["insert","update","delete"]) {
        const trigger = "meter_"+name+"_"+event;
        await run("drop trigger if exists "+trigger);
        const remove = "delete from storage_items where kind='"+name+"' and ref="+key("old")+";";
        await run("create trigger "+trigger+" after "+event+" on "+name+" begin "+
          (event === "insert" ? "" : remove)+(event === "delete" ? "" : add("new")+";")+" end");
      }
    }
    const terms = [cost("sheets","s")];
    for (const name of content) {
      if (!columns.has(name)) continue;
      const child = name !== "categories" && name !== "sections";
      if (name !== "sheets") {
        const join = name === "categories" ? " where r.sheet_id=s.id" :
          (child ? " join sections g on g.id=r.section_id join categories c on c.id=g.category_id"
            : " join categories c on c.id=r.category_id") + " where c.sheet_id=s.id";
        terms.push("coalesce((select sum("+cost(name,"r")+") from "+name+" r"+join+"),0)");
      }
      for (const event of ["insert","update","delete"]) {
        const trigger = "meter_"+name+"_"+event;
        await run("drop trigger if exists "+trigger);
        const mark = (a: string) => {
          const id = name === "sheets" ? "select "+a+".id" : name === "categories" ? "select "+a+".sheet_id" :
            name === "sections" ? "select sheet_id from categories where id="+a+".category_id" :
            "select c.sheet_id from categories c join sections g on g.category_id=c.id where g.id="+a+".section_id";
          return "insert into storage_dirty "+id+(id.includes(" where ") ? "" : " where true")+" on conflict do nothing;";
        };
        await run("create trigger "+trigger+" after "+event+" on "+name+" begin "+
          (event === "insert" ? "" : mark("old")) + (event === "delete" ? "" : mark("new"))+
          (name === "sheets" && event === "delete" ? "delete from storage_items where kind='sheet' and ref=old.id; delete from storage_dirty where sheet=old.id;" : "")+" end");
      }
    }
    await run("drop view if exists storage_measure");
    await run("create view storage_measure as select 'sheet' kind,s.id ref,s.owner_id owner,"+terms.join("+")+" bytes from sheets s");
    await run("insert into storage_items select * from storage_measure");
    await run("update storage_totals set delta=0");
    await run("delete from storage_version");
    await tx.execute({sql:"insert into storage_version values(?)",args:[version]});
    await tx.commit();
  } finally { tx.close(); }
}

export async function refreshSheets(tx: Tx) {
  await tx.run(sql`delete from storage_items where kind='sheet' and ref in (select cast(sheet as text) from storage_dirty)`);
  await tx.run(sql`insert into storage_items select * from storage_measure where ref in (select sheet from storage_dirty)`);
  await tx.run(sql`delete from storage_dirty`);
}

export async function usage(db: DB | Tx, owner: number) {
  const [row] = await db.all<{ bytes: number }>(sql`select bytes from storage_totals where owner=${owner}`);
  return row?.bytes ?? 0;
}
export async function sheetBytes(db: DB | Tx, sheet: number) {
  const [row] = await db.all<{ bytes: number }>(sql`select bytes from storage_items where kind='sheet' and ref=${String(sheet)}`);
  return row?.bytes ?? 0;
}

export async function changedOwners(tx: Tx) {
  return tx.all<{ owner: number; bytes: number; delta: number }>(
    sql`select owner,bytes,delta from storage_totals where delta<>0`,
  );
}
export async function clearChanges(tx: Tx) {
  await tx.run(sql`update storage_totals set delta=0 where delta<>0`);
}
export async function loadBudget(tx: DB | Tx, id: number, exporting = false) {
  const [row] = await tx.all<{ debt: number; tokens: number; touched: number }>(
    sql`select debt,tokens,touched from ${sql.identifier(exporting ? "storage_exports" : "storage_budget")} where owner=${id}`,
  );
  return row;
}
export async function saveBudget(tx: Tx, owner: number, state: import("@/lib/storage-policy").Budget, exporting = false) {
  await tx.run(sql`insert into ${sql.identifier(exporting ? "storage_exports" : "storage_budget")} values(${owner},${state.debt},${state.tokens},${state.touched})
    on conflict(owner) do update set debt=excluded.debt,tokens=excluded.tokens,touched=excluded.touched`);
}

export async function capacity(db: DB | Tx) {
  const [row] = await db.all<{ file: string }>(sql`pragma database_list`);
  const [size] = await db.all<{ bytes: number }>(
    sql`select page_count*page_size bytes from pragma_page_count(),pragma_page_size()`);
  if (!row.file) return { databaseBytes: size.bytes, freeFraction: 1 };
  const { statfs } = await import("node:fs/promises");
  const disk = await statfs(row.file);
  return { databaseBytes: size.bytes, freeFraction: disk.bavail / disk.blocks };
}


export async function copyEstimate(db: DB, actor: number, source: number) {
  const [row] = await db.all<{bytes: number}>(sql`
    select i.bytes-length(cast(s.name as blob))-length(cast(s.image as blob))
      -coalesce(length(cast(s.system as blob)),0)-4 as bytes
    from sheets s join storage_items i on i.kind='sheet' and i.ref=cast(s.id as text)
    where s.id=${source} and (s.owner_id=${actor} or exists
      (select 1 from sheet_access where sheet_id=s.id and user_id=${actor}))`);
  return row?.bytes ?? 0;
}
