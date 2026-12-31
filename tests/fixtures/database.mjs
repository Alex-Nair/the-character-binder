import { installStorage } from "../../src/db/storage.ts";
import { after } from "node:test";
import { readFile, readdir } from "node:fs/promises";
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
  for (const dir of (await readdir("drizzle")).sort()) {
    await client.query(await readFile("drizzle/" + dir + "/migration.sql", "utf8"));
  }
  await installGuards(client);
  await installStorage(client);
  return { client, db: drizzle({client, relations}), url: url.href };
}
