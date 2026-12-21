import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { relations } from "./schema";
import { installGuards } from "./guards";

async function connect() {
  const client = createClient({ url: process.env.DB_FILE_NAME ?? "file:local.db" });
  try {
    await client.execute("PRAGMA foreign_keys = ON");
    await installGuards(client);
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
