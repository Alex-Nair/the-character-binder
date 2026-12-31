import { spawn } from "node:child_process";
import { once } from "node:events";

export async function raceFixture(t,client) {
  const url = client.options.connectionString;
  const workers = [];
  const cleanup = async () => {
    for (const child of workers) if (child.exitCode === null) child.kill();
  };
  t.after(cleanup);
  return {async read(query){return (await client.query(query)).rows[0];}, async race(request) {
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
