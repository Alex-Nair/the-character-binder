import { installStorage } from "../../src/db/storage.ts";
import { after } from "node:test";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { temporaryPostgres } from "./postgres.mjs";
import { createPool } from "../../src/db/pool.ts";
import { installGuards } from "../../src/db/guards.ts";
import { drizzle } from "drizzle-orm/node-postgres";
import { relations } from "../../src/db/schema.ts";

let cluster, count = 0;
after(async () => { if (cluster) await cluster.close(); });

export async function database(t) {
  cluster ??= await temporaryPostgres();
  const name = "fixture_" + ++count;
  const url = new URL(cluster.url);
  url.searchParams.set("options","-c search_path="+name);
  const client = createPool(url.href);
  t.after(() => client.end());
  await client.query('create schema '+name);
  const db = drizzle({client,relations});
  await migrate(db,{migrationsFolder:"drizzle",migrationsSchema:name});
  await installGuards(client);
  await installStorage(client);
  return { client, db, url: url.href };
}
