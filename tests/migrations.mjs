import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, readdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { temporaryPostgres } from "./fixtures/postgres.mjs";
import { createPool } from "../src/db/pool.ts";
import { installGuards } from "../src/db/guards.ts";
import { installStorage } from "../src/db/storage.ts";
import { checkInfrastructure } from "../src/db/health.ts";

test("Drizzle CLI installs, replays and upgrades live and restored PostgreSQL snapshots", {timeout:180000}, async t=>{
  const cluster=await temporaryPostgres();
  t.after(cluster.close);
  const root=await mkdtemp("binder-migrations-");
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:5}));
  const dirs=(await readdir("drizzle",{withFileTypes:true})).filter(d=>d.isDirectory()).map(d=>d.name).sort();
  assert.ok(dirs.length>=2);
  const config=root+"/prior.ts";
  await writeFile(config,`export default {dialect:"postgresql",out:"./${root}/prior",dbCredentials:{url:process.env.DATABASE_URL}};`);
  // Begin at the first shipped schema, keeping the populated upgrade path
  // through every later release in CI.
  await cp("drizzle/"+dirs[0],root+"/prior/"+dirs[0],{recursive:true});
  const migrate=(prior=false)=>execFileSync(process.execPath,["node_modules/drizzle-kit/bin.js","migrate",...(prior?["--config="+config]:[])],{
    env:{...process.env,DATABASE_URL:cluster.url},windowsHide:true,stdio:"pipe",
  });
  async function connect(work){
    const client=createPool(cluster.url);
    try{return await work(client);}finally{await client.end();}
  }
  const history=()=>connect(async client=>(await client.query("select * from drizzle.__drizzle_migrations order by id")).rows);
  migrate(true);
  const first=await history();
  assert.equal(first.length,1);
  await connect(async client=>{
    await client.query("insert into users(username,email) values('Player','player@example.org')");
    await client.query("insert into accounts(user_id,provider_id,account_id,password_hash) values(1,'credential','1','synthetic')");
    await client.query("insert into sheets(owner_id,name,system) values(1,'Keep me','Example')");
  });
  const restore=await cluster.backup();
  for(const branch of ["live","restored"]){
    if(branch==="restored") await restore();
    assert.deepEqual(await history(),first);
    migrate();
    const applied=await history();
    assert.equal(applied.length,dirs.length);
    migrate();
    assert.deepEqual(await history(),applied);
    await connect(async client=>{
      await installGuards(client);
      await installStorage(client);
      await checkInfrastructure(client,true);
      assert.deepEqual((await client.query("select username,password_hash,name from users u join accounts a on a.user_id=u.id join sheets s on s.owner_id=u.id")).rows,
        [{username:"Player",password_hash:"synthetic",name:"Keep me"}]);
      assert.equal((await client.query("select count(*)::int n from pg_indexes where indexname in ('users_username','users_email') and indexdef like '%pg_c_utf8%'")).rows[0].n,2);
    });
  }
});
