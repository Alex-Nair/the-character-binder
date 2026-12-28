import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { relations } from "./schema";
import { installStorage } from "./storage";
import { storagePolicy } from "@/lib/server-policy";
import { installAuthStorage } from "./auth-storage";
import { installGuards } from "./guards";

async function connect() {
  const client = createClient({ url: process.env.DB_FILE_NAME ?? "file:local.db" });
  try {
    await client.execute("PRAGMA foreign_keys = ON");
    await client.execute("PRAGMA busy_timeout = " + storagePolicy.busyMs);
    await installGuards(client);
    await installAuthStorage(client);
    await installStorage(client);
    return drizzle({ client, relations });
  } catch (error) {
    client.close();
    throw error;
  }
}

let connection: ReturnType<typeof connect> | undefined;

export function getDb() {
  return connection ??= connect().catch(error => {
    connection = undefined;
    throw error;
  });
}
