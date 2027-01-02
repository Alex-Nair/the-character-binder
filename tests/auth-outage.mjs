import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { database } from "./fixtures/database.mjs";
import { recordAttempt, settleAttempt } from "../src/lib/auth-limit.ts";
import { authPolicy } from "../src/lib/server-policy.ts";

process.env.BETTER_AUTH_SECRET=randomBytes(32).toString("hex");

test("service errors get no successful-login refund or later reclassification",async t=>{
  const {db,client}=await database(t);
  const id=await recordAttempt(db,"login","player","192.0.2.80");
  assert.ok(id);
  const buckets=async()=>(await client.query("select * from auth_buckets order by key")).rows;
  const before=await buckets();
  assert.ok(before.length>0);
  await settleAttempt(db,id,"service-error");
  await settleAttempt(db,id,"success");
  assert.deepEqual(await buckets(),before);
  assert.equal((await client.query("select outcome from auth_audit where id=$1",[id])).rows[0].outcome,"service-error");
});

test("service errors across users do not count as confirmed password spray failures",async t=>{
  const {db}=await database(t);
  for(let i=0;i<authPolicy.sprayTargets+2;i++){
    const id=await recordAttempt(db,"login","player"+i,"192.0.2.80",1000);
    assert.ok(id);
    await settleAttempt(db,id,"service-error");
  }
});
