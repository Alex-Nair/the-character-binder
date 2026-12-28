// Run one supervised instance per shared database, never inside a request worker.
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { getDb } from "../src/db/index.ts";
import { authWrite } from "../src/db/auth-storage.ts";
import { capacity, reconcileStorage, usage } from "../src/db/storage.ts";
import { cleanChallenges } from "../src/lib/recovery.ts";
import { authPolicy, maintenanceInterval, storagePolicy } from "../src/lib/server-policy.ts";
import { sql } from "drizzle-orm";

export async function maintain(db, now = Date.now()) {
  await authWrite(db, async tx => {
    await cleanChallenges(tx);
    await tx.run(sql`delete from auth_audit where time<=${now-authPolicy.retention}
      or id <= (select max(id)-${authPolicy.maxAuditRows} from auth_audit)`);
    await tx.run(sql`delete from auth_buckets where touched<=${now-authPolicy.bucketRetention}`);
  });
  const stats = await capacity(db);
  const logical = await usage(db,0);
  const warning = stats.freeFraction <= storagePolicy.warnFreeFraction ||
    (storagePolicy.aggregateBytes !== null && logical >= storagePolicy.aggregateBytes);
  return { time: now, logical, ...stats, warning };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const watch = process.argv.includes("--watch");
  const db = await getDb();
  try {
    if (process.argv.includes("--reconcile")) await reconcileStorage(db.$client);
    do {
      try {
        const status = await maintain(db);
        if (status.warning) console.error(JSON.stringify(status));
        else console.log(JSON.stringify(status));
        if (!watch && status.warning) process.exitCode = 1;
      } catch {
        console.error("Binder housekeeping or monitoring failed. Check database availability.");
        if (!watch) process.exitCode = 2;
      }
      if (watch) await sleep(maintenanceInterval);
    } while (watch);
  } finally { db.$client.close(); }
}
