import { createPool } from "../src/db/pool.ts";
import { networkOf, tag } from "../src/lib/auth-limit.ts";
import { authPolicy, storagePolicy } from "../src/lib/server-policy.ts";

export async function checkIngress(db, probes, now = Date.now()) {
  const header = process.env.AUTH_TRUSTED_IP_HEADER;
  if (!header || !/^[a-z0-9-]+$/i.test(header)) throw Error("Configure a trusted ingress header.");
  const seen = new Set();
  const query = "select network from auth_audit where action='login' and subject=$1 and time>$2 order by id desc limit 1";
  for (const {email,ip} of probes) {
    const canonical = networkOf(new Headers({[header]:ip}));
    if (canonical === "unknown") throw Error("Invalid expected IP address.");
    const event = (await db.query(query,[tag("subject:"+email.trim().toLowerCase()), now-authPolicy.probeWindow])).rows[0];
    if (event?.network !== tag("network:"+canonical)) throw Error("Missing or mismatched login audit source.");
    seen.add(canonical);
  }
  if (seen.size < 2) throw Error("Use two distinct networks.");
}


if (process.argv[1]?.endsWith("capacity.mjs")) {
  const pool = createPool();
  try {
    const { rows } = await pool.query("select coalesce(sum(bytes),0) logical from storage_totals where owner<>0");
    console.log(rows[0]);
    if (storagePolicy.aggregateBytes !== null && Number(rows[0].logical) >= storagePolicy.aggregateBytes)
      process.exitCode = 1;
    if (process.argv.includes("--verify-ingress"))
      await checkIngress(pool, JSON.parse(process.env.BINDER_PROBES ?? "[]"));
  } finally { await pool.end(); }
}
