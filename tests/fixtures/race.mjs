import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";

import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { once } from "node:events";

export async function raceFixture(t,client) {
  const dir = await mkdtemp("binder-race-");
  const url = "file:" + join(dir,"race.db").replaceAll("\\","/");
  const workers = [];
  const cleanup = async () => {
    for (const child of workers) if (child.exitCode === null) child.kill();
    await rm(dir,{recursive:true,force:true,maxRetries:5});
  };
  t.after(cleanup);
  const path=url.slice(5);
  await client.execute({sql:"vacuum into ?",args:[path]});
  return {read(query){
    const db=new DatabaseSync(path,{readOnly:true});
    try {return db.prepare(query).get();} finally {db.close();}
  }, async race(request) {
    for (let i=0;i<2;i++) {
      const child = spawn(process.execPath,["--import","tsx","tests/fixtures/competitor.mjs"],{
        stdio:["ignore","ignore","inherit","ipc"],
        env:{...process.env,RACE_DB:url,RACE_ACTION:request.action},
      });
      workers.push(child);
      await Promise.race([once(child,"message"), once(child,"exit").then(()=>{throw Error("Worker startup failed")})]);
    }
    return Promise.all(workers.map(async child=>{
      const result = once(child,"message");
      const done = once(child,"exit");
      child.send(request);
      const [status] = await done;
      if (status !== 0) throw Error("Worker failed: "+status);
      return (await result)[0];
    }));
  }};
}
