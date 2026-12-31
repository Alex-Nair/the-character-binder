import { createPool } from "../../src/db/pool.ts";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { relations } from "../../src/db/schema.ts";
import { changeEmail, redeem } from "../../src/lib/recovery.ts";
import { installStorage, usage, loadBudget } from "../../src/db/storage.ts";
import { authWrite } from "../../src/db/auth-storage.ts";
import { reserveExport, meteredWrite } from "../../src/lib/storage.ts";
import { storagePolicy } from "../../src/lib/server-policy.ts";

if (!process.send || !process.env.RACE_DB) throw new Error("Run through raceFixture");
const target = new URL(process.env.RACE_DB);
if (target.hostname !== "127.0.0.1" || target.username !== "binder_test" ||
    !/^-c search_path=fixture_[0-9]+$/.test(target.searchParams.get("options") || ""))
  throw new Error("Expected a disposable test schema");
const client = createPool(target.href);
const db = drizzle({client,relations});
if (["create","export","write"].includes(process.env.RACE_ACTION)) await installStorage(client);
process.once("message",async ({action,token,input,code,accountBytes})=>{
  let result;
  try {
    if(action==="export" || action==="write"){
      try {
        if(action==="export") await authWrite(db,tx=>reserveExport(tx,1,1,1000));
        else await meteredWrite(db,tx=>tx.execute(sql`insert into sheets(owner_id,name,system) values(1,'NPC','Game')`),true,storagePolicy,()=>1000,1);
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
      await meteredWrite(db,tx=>tx.execute(sql`insert into sheets(owner_id,name,system) values(1,'NPC','Game')`),true,{...storagePolicy,accountBytes});
      result=true;
    } else if(action==="reset") result=await redeem(db,token,input.password);
    else result=await changeEmail(db,input,token,code);
  } catch(error) {
    if (!error.message.includes("storage allowance is full")) throw error;
    result=false;
  } finally {await client.end();}
  process.send(result);
  process.disconnect();
});
process.send("ready");
