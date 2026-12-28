import { and, eq, isNotNull, or, sql } from "drizzle-orm";
import { sheets, sheetAccess } from "@/db/schema";
import type { getDb } from "@/db";
import { readSheet, type Tx } from "./data";
import { mutate, Validation } from "./mutate";
import { copyEstimate, installStorage } from "@/db/storage";
import { admit, meteredWrite } from "@/lib/storage";
import { original } from "./version";

type Database = Awaited<ReturnType<typeof getDb>>;

export async function checkRevision(
  db: Database | Tx,
  id: number,
  user: number,
  blueprint = false,
) {
  if (!Number.isSafeInteger(user) || user < 1) return null;
  const [current] = await db
    .select({
      revision: sheets.revision,
      owner: sheets.ownerId,
      write: sheetAccess.writeAccess,
    })
    .from(sheets)
    .leftJoin(
      sheetAccess,
      and(eq(sheetAccess.sheetId, sheets.id), eq(sheetAccess.userId, user)),
    )
    .where(
      and(
        eq(sheets.id, id),
        eq(sheets.isBlueprint, blueprint),
        or(eq(sheets.ownerId, user), isNotNull(sheetAccess.userId)),
      ),
    );
  if (!current) return null;
  return {
    revision: current.revision,
    role:
      current.owner === user ? "OWNER" : current.write ? "WRITER" : "READER",
  };
}

// The source estimate excludes its replaceable name, system and image.
export async function admitCopy(db: Database, actor: number, source?: number, own = true) {
  await installStorage(db.$client);
  await admit(db, actor, own ? actor : null);
  if (source === undefined) return;
  const estimate = await copyEstimate(db, actor, source);
  if (estimate > 1) await admit(db, actor, actor, estimate);
}

// Metering shares the SQLite writer queue with authentication.
export function sheetTransaction<T>(
  db: Database,
  work: (tx: Tx) => Promise<T>,
  bulk = false,
  actor?: number,
  minimumCharge = 0,
) {
  return meteredWrite(db, work, bulk, undefined, undefined, actor, undefined, minimumCharge);
}

export function writeSheet(
  db: Database,
  id: number,
  user: number,
  form: FormData,
  logs: string[],
  blueprint = false,
) {
  return sheetTransaction(db, async (tx) => {
    const data = await readSheet(tx, id, user, blueprint);
    if (!data) return null;
    if (data.role === "READER") throw new Validation("Write access required.");
    if (form.get("original") !== original(data, form)) {
      return { conflict: true as const, data };
    }
    const created = await mutate(tx, data, form, logs);
    if (form.get("action") === "destroy") return null;
    await tx
      .update(sheets)
      .set({ revision: sql`${sheets.revision} + 1`, updatedAt: new Date() })
      .where(eq(sheets.id, id));
    const updated = await readSheet(tx, id, user, blueprint, true);
    if (!updated) throw new Validation("Sheet unavailable.");
    if (form.get("action") === "execute" && updated.errors.length)
      throw new Validation("Event rolled back: " + updated.errors[0].message);
    return { conflict: false as const, data: updated, created };
  }, false, user);
}

export const writeCharacter = writeSheet;
