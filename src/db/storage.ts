import { eq, sql } from "drizzle-orm";
import type { Pool } from "pg";
import { install } from "./guards";
import type { DB, Tx } from "./auth-storage";
import { storageBudget, storageExports, storageTotals } from "./schema";

// Only content belongs here. Each row costs 24 bytes plus 8 per scalar
// (including null) or 4 plus the UTF-8 bytes of each non-null text field.
const element = "name icon colour";
const feature = element + " subtitle description function_code";
const parent = "(select sheet_id from categories where id=@category_id)";
const ancestor = "(select c.sheet_id from sections s join categories c on c.id=s.category_id where s.id=@section_id)";
const measures: Record<string, [number, string, string, string?, string?]> = {
  sheets: [6, "name image system", "@id", "@owner_id"],
  categories: [3, "name icon", "@sheet_id"],
  sections: [3, element, parent],
  statistics: [6, element + " identifier type", ancestor],
  variables: [6, element + " identifier type", ancestor],
  features: [6, feature + " activation_state", ancestor],
  events: [5, feature, ancestor],
  parties: [2, "name image colour", "null", "@owner_id"],
  sheet_access: [3, "", "null", "(select owner_id from sheets where id=@sheet_id)", "concat(@sheet_id,':',@user_id)"],
  character_party_links: [2, "", "null", "(select owner_id from parties where id=@party_id)", "concat(@party_id,':',@character_id)"],
};

// Generate identical measurement expressions for incremental updates and rebuilds.
// Only static identifiers and expressions from the table above enter this SQL.
function measure(table: string, alias: string) {
  const [scalars, fields, sheet, owner, ref = "@id"] = measures[table];
  const cost = [24 + 8 * scalars, ...fields.split(" ").filter(Boolean).map(field =>
    `coalesce(4+octet_length(@${field}),8)`)].join("+");
  const payer = owner ?? "(select owner_id from sheets where id=" + sheet + ")";
  return [ref+"::text",sheet,payer,cost].map(expr=>expr.replaceAll("@", alias+"."));
}

export const meteredTables = Object.keys(measures);
export const meterVersion = "meter-1";
export const rebuild = Object.keys(measures).map(table =>
  `select '${table}',${measure(table,"r").join(",")} from ${table} r`).join(" union all ");

export function installStorage(client: Pool) {
  return install(client, meterVersion, `
    create or replace function binder_delta(p integer, change bigint) returns void language plpgsql as $$
    begin
      if current_setting('binder.meter',true)='on' then
        insert into storage_changes values(pg_current_xact_id()::text,p,change)
          on conflict(xid,owner) do update set delta=storage_changes.delta+excluded.delta;
      else
        insert into storage_totals values(p,change)
          on conflict(owner) do update set bytes=storage_totals.bytes+excluded.bytes;
      end if;
    end $$;
    ${Object.keys(measures).map(table => `
      create or replace function meter_${table}() returns trigger language plpgsql as $$
      declare prior storage_items; fresh storage_items;
      begin
        if tg_op <> 'INSERT' then
          delete from storage_items where kind='${table}' and ref=${measure(table,"old")[0]} returning * into prior;
          if found then perform binder_delta(prior.owner,-prior.bytes); end if;
        end if;
        if tg_op <> 'DELETE' then
          insert into storage_items(kind,ref,sheet,owner,bytes)
            values ('${table}',${measure(table,"new").join(",")}) returning * into fresh;
          perform binder_delta(fresh.owner,fresh.bytes);
        end if;
        return null;
      end $$;
      create or replace trigger meter after insert or update or delete on ${table}
        for each row execute function meter_${table}();
    `).join("\n")}
    insert into storage_items(kind,ref,sheet,owner,bytes) ${rebuild};
    insert into storage_totals select owner,sum(bytes) from storage_items group by owner;
  `);
}

export async function reconcileStorage(pool: Pool) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("lock table " + Object.keys(measures).join(",") + " in share mode");
    await client.query("delete from storage_items; delete from storage_totals");
    await client.query("insert into storage_items(kind,ref,sheet,owner,bytes) " + rebuild);
    await client.query("insert into storage_totals select owner,sum(bytes) from storage_items group by owner");
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally { client.release(); }
}

export async function usage(db: DB | Tx, owner: number) {
  const [row] = await db.select({bytes:sql<number>`coalesce(sum(bytes),0)`.mapWith(Number)})
    .from(storageTotals).where(owner ? eq(storageTotals.owner,owner) : undefined);
  return row.bytes;
}

export async function sheetBytes(db: DB | Tx, sheet: number) {
  const result = await db.execute(sql`select sum(bytes) as total from storage_items where sheet=${sheet}`);
  if (Array.isArray(result)) throw new Error("Expected one storage result");
  return Number(result.rows[0].total);
}

export async function changedOwners(tx: Tx) {
  const changes = await tx.execute(sql`
    with deltas as (delete from storage_changes where xid=pg_current_xact_id()::text returning owner,delta),
    updated as (
      insert into storage_totals(owner,bytes)
      select owner,delta from deltas where delta<>0 order by owner
      on conflict(owner) do update set bytes=storage_totals.bytes+excluded.bytes returning owner,bytes
    )
    select owner,bytes,delta from updated join deltas using(owner) order by owner`);
  if (Array.isArray(changes)) throw new Error("Expected one storage delta result");
  return changes.rows.map(r => ({owner:Number(r.owner), bytes:Number(r.bytes), delta:Number(r.delta)}));
}

export async function loadBudget(db: DB | Tx, id: number, exporting = false) {
  const table = exporting ? storageExports : storageBudget;
  const [row] = await db.select({debt:table.debt,tokens:table.tokens,touched:table.touched})
    .from(table).where(eq(table.owner,id));
  return row;
}

export async function lockBudget(tx: Tx, id: number, exporting = false) {
  // Also serializes the first spend, before a budget row exists.
  await tx.execute(sql`select pg_advisory_xact_lock(${exporting ? 742016 : 742015}::int,${id}::int)`);
  return loadBudget(tx,id,exporting);
}

export async function saveBudget(tx: Tx, owner: number, state: import("@/lib/storage-policy").Budget, exporting = false) {
  const table = exporting ? storageExports : storageBudget;
  await tx.insert(table).values({owner,...state}).onConflictDoUpdate({target:table.owner,set:state});
}

export async function copyEstimate(db: DB, actor: number, source: number) {
  const result = await db.execute(sql`
    select (select sum(bytes) from storage_items where sheet=s.id)-octet_length(s.name)-octet_length(s.image)
      -coalesce(octet_length(s.system),0)-4 as bytes
    from sheets s where s.id=${source} and (s.owner_id=${actor} or exists
      (select 1 from sheet_access where sheet_id=s.id and user_id=${actor}))`);
  if (Array.isArray(result)) throw new Error("Expected one storage result");
  return Number(result.rows[0]?.bytes ?? 0);
}
