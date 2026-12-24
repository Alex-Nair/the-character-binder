import { and, eq, isNotNull, or, sql } from "drizzle-orm";
import { sheets, sheetAccess } from "@/db/schema";
import type { getDb } from "@/db";
import { readSheet, type Tx } from "./data";
import { mutate, Validation } from "./mutate";
import { original } from "./version";

type Database = Awaited<ReturnType<typeof getDb>>;

export async function checkRevision(
  db: Database | Tx,
  id: number,
  user: number,
  blueprint = false,
) {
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

// SQLite has a single writer. Queue sheet transactions before taking its lock,
// so libSQL's synchronous lock wait can't block a pending worker callback.
let tail: Promise<void> = Promise.resolve();
export function sheetTransaction<T>(
  db: Database,
  work: (tx: Tx) => Promise<T>,
) {
  const write = tail.then(() =>
    db.transaction(work, { behavior: "immediate" }),
  );
  tail = write.then(
    () => {},
    () => {},
  );
  return write;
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
  });
}

export const writeCharacter = writeSheet;
