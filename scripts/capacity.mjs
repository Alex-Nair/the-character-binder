// Run locally on a deployed SQLite host. Never expose this as a route.
import { DatabaseSync } from "node:sqlite";
import { statfs } from "node:fs/promises";
import { networkOf, tag } from "../src/lib/auth-limit.ts";
import { authPolicy, storagePolicy } from "../src/lib/server-policy.ts";

export function checkIngress(db, probes, now = Date.now()) {
  const header = process.env.AUTH_TRUSTED_IP_HEADER;
  if (!header || !/^[a-z0-9-]+$/i.test(header)) throw Error("Configure a trusted ingress header.");
  const seen = new Set();
  const query = db.prepare("select network from auth_audit where action='login' and subject=? and time>? order by id desc limit 1");
  for (const {email,ip} of probes) {
    const canonical = networkOf(new Headers({[header]:ip}));
    if (canonical === "unknown") throw Error("Invalid expected IP address.");
    const event = query.get(tag("subject:"+email.trim().toLowerCase()), now-authPolicy.probeWindow);
    if (event?.network !== tag("network:"+canonical)) throw Error("Missing or mismatched login audit source.");
    seen.add(canonical);
  }
  if (seen.size < 2) throw Error("Use two distinct networks.");
}

export async function report(path) {
  const db = new DatabaseSync(path,{readOnly:true});
  try {
    const disk = await statfs(path);
    const freeFraction = disk.bavail / disk.blocks;
    const {logical} = db.prepare("select coalesce(sum(bytes),0) logical from storage_totals where owner<>0").get();
    const {physical} = db.prepare("select page_count*page_size physical from pragma_page_count(),pragma_page_size()").get();
    const sheets = db.prepare("select count(*) total,round(avg(bytes)) meanBytes,max(bytes) largestBytes from storage_items where kind='sheet'").get();
    console.log({logical,physical,freeFraction,sheets});
    if (freeFraction <= storagePolicy.warnFreeFraction ||
        (storagePolicy.aggregateBytes !== null && logical >= storagePolicy.aggregateBytes))
      process.exitCode = 1;
    if (process.argv.includes("--verify-ingress")) {
      checkIngress(db,JSON.parse(process.env.BINDER_PROBES ?? "[]"));
      console.log("Recent audit sources match the expected networks.");
    }
  } finally {db.close();}
}

if (process.argv[1]?.replaceAll("\\","/").endsWith("/scripts/capacity.mjs")) {
  const url = process.env.DB_FILE_NAME ?? "file:local.db";
  if (!url.startsWith("file:")) throw Error("Expected a local SQLite file");
  await report(decodeURIComponent(url.slice(5)));
}
