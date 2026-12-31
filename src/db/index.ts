import { installStorage } from "./storage";
import { installGuards } from "./guards";
import { drizzle } from "drizzle-orm/node-postgres";
import { relations } from "./schema";
import { createPool } from "./pool";

const scope = globalThis as typeof globalThis & { binderPool?: ReturnType<typeof createPool> };
let initialized: Promise<void> | undefined;
export async function getDb() {
  const client = scope.binderPool ??= createPool();
  await (initialized ??= installGuards(client).then(() => installStorage(client)).catch(e => { initialized = undefined; throw e; }));
  return drizzle({ client, relations });
}
