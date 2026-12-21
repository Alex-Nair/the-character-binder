import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";

export async function findUser(field: "username" | "email", value: string) {
  const db = await getDb();
  const [user] = await db.select({ email: users.email }).from(users)
    .where(sql`${users[field]} = ${value} COLLATE NOCASE`).limit(1);
  return user;
}
