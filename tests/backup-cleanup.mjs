import test from "node:test";
import assert from "node:assert/strict";
import { streamChunks } from "../src/lib/sheet/backup-stream.ts";
import { uploadChunks } from "../src/lib/sheet/backup-limit.ts";

test("cancelling a partial download executes the generator's finally exactly once",async()=>{
  let released=0;
  function* tracked(){
    try {
      yield "start";
      yield "pending";
      yield "unread";
    } finally { released++; }
  }
  const parts=tracked();
  const reader=streamChunks(parts).getReader();
  assert.equal(new TextDecoder().decode((await reader.read()).value),"start");
  assert.equal(released,0);
  await reader.cancel();
  assert.equal(released,1,"generator cleanup must run during cancellation");
  assert.equal(parts.next().done,true);
  await reader.cancel();
  assert.equal(released,1);
});

test("cancelling before the first pull still explicitly returns the iterator",async t=>{
  function* tracked(){ yield "unused"; }
  const parts=tracked();
  const close=t.mock.method(parts,"return");
  const stream=streamChunks(parts);
  await stream.cancel();
  assert.equal(close.mock.callCount(),1);
  assert.equal(parts.next().done,true);
});

test("stopping an upload cancels the underlying stream and releases its lock",async()=>{
  let cancelled=0;
  const body=new ReadableStream({
    start(c){c.enqueue(new TextEncoder().encode("partial"));},
    cancel(){cancelled++;}
  });
  const request=new Request("https://example.org",{method:"POST",body,duplex:"half"});
  for await (const text of uploadChunks(request)) {
    assert.equal(text,"partial");
    break;
  }
  assert.equal(cancelled,1);
  assert.equal(request.body.locked,false);
});
