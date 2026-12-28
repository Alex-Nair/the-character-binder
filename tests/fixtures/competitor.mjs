import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { sql } from "drizzle-orm";
import { relations } from "../../src/db/schema.ts";
import { changeEmail, redeem } from "../../src/lib/recovery.ts";
import { installStorage, usage, loadBudget } from "../../src/db/storage.ts";
import { authWrite } from "../../src/db/auth-storage.ts";
import { reserveExport, meteredWrite } from "../../src/lib/storage.ts";
import { storagePolicy } from "../../src/lib/server-policy.ts";

const client = createClient({url:process.env.RACE_DB});
await client.execute("pragma busy_timeout="+storagePolicy.busyMs);
const db = drizzle({client,relations});
if (["create","export","write"].includes(process.env.RACE_ACTION)) await installStorage(client);
process.once("message",async ({action,token,input,code,accountBytes})=>{
  let result;
  try {
    if(action==="export" || action==="write"){
      try {
        if(action==="export") await authWrite(db,tx=>reserveExport(tx,1,1,1000));
        else await meteredWrite(db,tx=>tx.run(sql`insert into sheets(owner_id,name) values(1,'NPC')`),true,storagePolicy,()=>1000,1);
        result=true;
      } catch(error) {
        if(!error.message.startsWith("Please wait 1 second before")) throw error;
        result=false;
      }
    } else if(action==="restart"){
      await installStorage(client);
      const prior=await loadBudget(db,1);
      if(prior?.debt !== storagePolicy.hardBytes) throw Error("Lost persisted debt");
      result=await usage(db,1);
    } else if(action==="create"){
      await meteredWrite(db,tx=>tx.run(sql`insert into sheets(owner_id,name) values(1,'NPC')`),true,{...storagePolicy,accountBytes});
      result=true;
    } else if(action==="reset") result=await redeem(db,token,input.password);
    else result=await changeEmail(db,input,token,code);
  } catch(error) {
    if (!error.message.includes("storage allowance is full")) throw error;
    result=false;
  } finally {client.close();}
  process.send(result);
  process.disconnect();
});
process.send("ready");
