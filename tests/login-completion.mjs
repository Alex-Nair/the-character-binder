import {test,beforeEach} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {classify,authDiagnostics} from "./browser/auth-diagnostics.mjs";

// The test runner isolates the module cache in this process.
const load=createRequire(import.meta.url);
const {APIError}=load("better-auth/api");
function stub(path, overrides) {
  const id=load.resolve(path);
  load(id);
  load.cache[id].exports={...load.cache[id].exports,...overrides};
}
let mode, outcomes, calls, mfa;
beforeEach(()=>{mode="ok";outcomes=[];calls=0;mfa=false;});
const failure=()=>{throw new Error("test private detail");};
stub("next/headers",{headers:async()=>new Headers()});
stub("../src/db/index.ts",{getDb:async()=>mode==="db"?failure():{}});
stub("../src/lib/users.ts",{findUser:async()=>({email:"local@example.org"})});
stub("../src/lib/auth-limit.ts",{
  allowAttempt:async()=>mode==="limit"?{retry:"Too many attempts."}:42,
  loginOutcome:async(id,outcome)=>{outcomes.push([id,outcome]);if(mode==="audit") failure();},
});
stub("../src/lib/factors.ts",{
  loginState:async()=>({purpose:mfa?"login":undefined}),
  completeLogin:async()=>{
    calls++;
    if(mode==="lost") failure();
    if(mode==="wrong") throw new APIError("UNAUTHORIZED",{code:"INVALID_EMAIL_OR_PASSWORD"});
    if(mode==="other") throw new APIError("UNAUTHORIZED",{code:"OTHER"});
    return mode!=="rejected";
  },
});
const {validateLogin,finishLogin}=load("../src/app/login/server.ts");
function run(second){
  mfa=second;
  const form=new FormData();
  form.set("username","local");
  form.set("password","synthetic test only");
  return second?finishLogin(form):validateLogin(form);
}
for(const second of [false,true]){
  const stage=second?"MFA":"password";
  const field=second?"code":"username";
  for(const reason of ["lost","db","other"]) test(stage+" "+reason+" failure stays unconfirmed",async()=>{
    mode=reason;
    assert.deepEqual(await run(second),{[field]:"We couldn't confirm your login. Check whether you're signed in before trying again."});
    assert.deepEqual(outcomes,[[42,"service-error"]]);
    assert.equal(calls,reason==="db"?0:1);
  });
  test(stage+" confirmed rejection is invalid",async()=>{
    mode=second?"rejected":"wrong";
    assert.deepEqual(await run(second),{[field]:second?"Invalid or expired code. Try again or restart login.":"Invalid input credentials."});
    assert.deepEqual(outcomes,[[42,"invalid"]]);
  });
  test(stage+" limits stop before completion",async()=>{
    mode="limit";
    assert.deepEqual(await run(second),{[field]:"Too many attempts."});
    assert.equal(calls,0);
    assert.deepEqual(outcomes,[]);
  });
  test(stage+" audit outage preserves successful redirect without replay",async t=>{
    mode="audit";
    const log=t.mock.method(console,"error",()=>{});
    await assert.rejects(run(second),e=>e.digest?.startsWith("NEXT_REDIRECT;"));
    assert.equal(calls,1);
    assert.deepEqual(outcomes,[[42,"success"]]);
    assert.deepEqual(log.mock.calls[0].arguments,["Login audit update unavailable."]);
  });
}
test("browser failure categories never echo field values or browser exceptions",async()=>{
  assert.equal(classify("Too many attempts. Try again in 2 seconds."),"rate limit");
  assert.equal(classify("Enter your password."),"missing input");
  assert.equal(classify("Invalid input credentials."),"validation failure");
  assert.equal(classify("We couldn't confirm your login."),"service failure");
  const events={};
  let fields=[];
  const expectStep=authDiagnostics({
    on(name,handler){events[name]=handler;},
    locator(){return {first:()=>({isVisible:()=>false}),evaluateAll:fn=>fn(fields)};},
  });
  await assert.rejects(expectStep("login",failure,()=>{},"challenge absent"),{message:"login: challenge absent"});
  fields=[{validity:{valueMissing:true}}];
  await assert.rejects(expectStep("login",failure,()=>{}),{message:"login: missing input"});
  for(const [status,category] of [[429,"rate limit"],[503,"service failure"]]){
    const post=()=>events.response({request:()=>({method:()=>"POST"}),status:()=>status});
    await assert.rejects(expectStep("login",post,failure),{message:"login: "+category});
  }
});
