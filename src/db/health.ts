import type { Pool } from "pg";
import { is } from "drizzle-orm";
import { PgTable, getTableConfig } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { guardVersion } from "./guards";
import { meteredTables, meterVersion, rebuild } from "./storage";

// PostgreSQL pg_trigger.tgtype flags. Exact matching also rejects extra events.
const row = 1, before = 2, insert = 4, remove = 8, update = 16;
const allWrites = row | insert | remove | update;
type Trigger = [string, string, string, number, string?];
const triggers: Trigger[] = [
  ["statistics","attribute_guard","binder_identifier",allWrites,"identifier,section_id"],
  ["variables","attribute_guard","binder_identifier",allWrites,"identifier,section_id"],
  ["categories","move_category","binder_move",row | update,"sheet_id"],
  ["sections","move_section","binder_move",row | update,"category_id"],
  ["character_party_links","party_guard","binder_membership",row | before | insert | update],
  ["sheet_access","revoke_party_links","binder_revoke",row | remove | update,"sheet_id,user_id"],
  ["sheets","guard_sheet","binder_parent",row | update,"is_blueprint,owner_id"],
  ["parties","guard_party","binder_parent",row | update,"owner_id"],
  ...meteredTables.map((t): Trigger=>[t,"meter","meter_"+t,allWrites]),
];

// pg_get_indexdef renders expression keys in PostgreSQL's canonical form.
// New expression indexes must explicitly provide a reviewed definition.
const expressions: Record<string,string> = {
  users_email: "lower((email COLLATE pg_c_utf8))",
  users_username: "lower((username COLLATE pg_c_utf8))",
};

export class InfrastructureError extends Error {}

// Read-only and independent of installation. A stale marker must not hide a
// missing object. Use one snapshot so active transactions cannot skew totals.
export async function checkInfrastructure(pool: Pool, deep = false, totals = true) {
  const client = await pool.connect();
  const problems: string[] = [];
  try {
    await client.query("begin isolation level repeatable read read only");
    const names = async (sql: string) =>
      new Set<string>((await client.query(sql)).rows.map(row => row.name));
    const tables = await names(`select relname as name from pg_class
      where relnamespace=current_schema()::regnamespace and relkind in ('r','p')`);
    // Compare ordered keys, including expression trees rendered by PostgreSQL.
    // Every current index is unconditional and uses default btree semantics.
    const indexes = await names(`select t.relname||'.'||i.relname||
      case when x.indisprimary then ':primary' when x.indisunique then ':unique' else '' end||
      ':'||string_agg(coalesce(a.attname::text,pg_get_indexdef(i.oid,k.n,false)),',' order by k.n) as name
      from pg_index x join pg_class t on t.oid=x.indrelid join pg_class i on i.oid=x.indexrelid
      join pg_am m on m.oid=i.relam
      cross join lateral generate_series(1,x.indnkeyatts) k(n)
      left join pg_attribute a on a.attrelid=t.oid and a.attnum=x.indkey[k.n-1]
      join pg_opclass op on op.oid=x.indclass[k.n-1]
      where t.relnamespace=current_schema()::regnamespace and x.indisvalid and x.indisready and x.indislive
        and x.indpred is null and x.indnatts=x.indnkeyatts and m.amname='btree'
        and not x.indnullsnotdistinct and x.indimmediate
      group by t.relname,i.relname,x.indisprimary,x.indisunique
      having bool_and(op.opcdefault and x.indoption[k.n-1]=0 and
        x.indcollation[k.n-1]=coalesce(a.attcollation,'pg_catalog.pg_c_utf8'::regcollation::oid))`);
    const expected = Object.values(schema).filter(t=>is(t,PgTable)).map(t=>getTableConfig(t));
    if (!expected.length) throw new InfrastructureError("No schema metadata");
    for (const table of expected) {
      if (!tables.has(table.name)) problems.push("table "+table.name);
      const index = (name: string, suffix: string, keys: (string | undefined)[]) => {
        if (!keys.length || keys.some(key=>!key) || !indexes.has(table.name+"."+name+suffix+":"+keys.join(",")))
          problems.push("index "+name);
      };
      const primary = table.primaryKeys[0]?.columns ?? table.columns.filter(c=>c.primary);
      index(table.name+"_pkey",":primary",primary.map(c=>c.name));
      for (const col of table.columns) if (col.isUnique)
        index(table.name+"_"+col.name+"_key",":unique",[col.name]);
      for (const {config} of table.indexes) {
        const name = config.name!;
        const keys = config.columns.map(c=>"name" in c ? c.name : expressions[name]);
        index(name,config.unique?":unique":"",keys);
      }
    }
    const functions = await names(`select proname||'('||oidvectortypes(proargtypes)||'):'||prorettype::regtype as name
      from pg_proc where pronamespace=current_schema()::regnamespace and prokind='f'`);
    const enabled = await names(`select t.relname||'.'||g.tgname||':'||p.proname||':'||g.tgtype||':'||
      array_to_string(array(select a.attname from pg_attribute a
        where a.attrelid=t.oid and a.attnum=any(g.tgattr) order by a.attname collate "C"),',') as name
      from pg_trigger g join pg_class t on t.oid=g.tgrelid join pg_proc p on p.oid=g.tgfoid
      where t.relnamespace=current_schema()::regnamespace and p.pronamespace=t.relnamespace
        and not g.tgisinternal and g.tgenabled in ('O','A') and p.pronargs=0
        and g.tgqual is null and g.tgnargs=0 and g.tgconstraint=0
        and g.tgoldtable is null and g.tgnewtable is null`);
    for (const [table,trigger,fn,type,columns=''] of triggers) {
      if (!functions.has(fn+"():trigger")) problems.push("function "+fn);
      if (!enabled.has(table+"."+trigger+":"+fn+":"+type+":"+columns)) problems.push("trigger "+table+"."+trigger);
    }
    if (!functions.has("binder_delta(integer, bigint):void")) problems.push("function binder_delta");
    if (tables.has("binder_infrastructure")) {
      const versions = await names("select version as name from binder_infrastructure");
      if (versions.size!==2 || !versions.has(guardVersion) || !versions.has(meterVersion))
        problems.push("infrastructure versions");
    }
    if (!problems.length && (deep || totals)) {
      const drift = await client.query(`select 1 from
        (select owner,sum(bytes) bytes from storage_items group by owner) i
        full join storage_totals t using(owner)
        where coalesce(i.bytes,0)<>coalesce(t.bytes,0)
        union all select 1 from storage_changes
        union all select 1 from sheets s where not exists
          (select 1 from storage_items i where i.kind='sheets' and i.ref=s.id::text)
        union all select 1 from parties p where not exists
          (select 1 from storage_items i where i.kind='parties' and i.ref=p.id::text)
        limit 1`);
      if (drift.rowCount) problems.push("storage totals or initialization");
      if (deep) {
        const diff = await client.query(`with expected(kind,ref,sheet,owner,bytes) as (${rebuild})
          select 1 from expected e full join storage_items i using(kind,ref)
          where (e.sheet,e.owner,e.bytes) is distinct from (i.sheet,i.owner,i.bytes) limit 1`);
        if (diff.rowCount) problems.push("storage rows");
      }
    }
    await client.query("commit");
  } catch(error) {
    await client.query("rollback");
    throw error;
  } finally { client.release(); }
  if (problems.length) throw new InfrastructureError("Database check failed: "+[...new Set(problems)].join(", "));
}
