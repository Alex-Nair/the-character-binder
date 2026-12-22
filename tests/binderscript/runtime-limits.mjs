import test from "node:test";
import assert from "node:assert/strict";
import { isolated } from "../../src/lib/binderscript/isolate.mjs";
const run = (...code) =>
  isolated({
    attributes: [{ identifier: "hp", stat: false }],
    features: code.map((functionCode, i) => ({
      functionCode,
      name: String(i),
      activationState: "ENABLED",
    })),
  });
test("host and prototype access rejected", async () => {
  const result = await run(
    "process.env",
    'globalThis.fetch("example")',
    'eval("1")',
    'Function("return 1")',
    "var d={};d.constructor",
    'import("fs")',
    "this.__proto__",
    'require("node:fs")',
  );
  const path = "Unknown sheet path";
  const call = "Unknown or unavailable function";
  assert.deepEqual(result.errors.map(e => e.message), [
    path, path, call, call, path, call, "Unknown property: __proto__", call,
  ]);
});
test("rollback nested mutations and declarations", async () => {
  const out = await run(
    "var a=[2];hp=4",
    "hp=9;a[0]=50;var b=1;while(true){}",
    "var b=3;hp+=a[0]+b",
  );
  assert.equal(out.attributes[0].value, 9);
  assert.deepEqual(out.errors.map(e => e.message), ["Loop limit"]);
});
test("later features run after individual resource limit failures", async () => {
  const out = await run(
    "function f(){return f()} f()",
    'var s="x";while(true){s+=s}',
    "x".repeat(33000),
    "hp=1",
  );
  assert.deepEqual(out.errors.map(e => e.message), [
    "Recursion limit", "String limit", "Source exceeds 32 KiB",
  ]);
  assert.equal(out.attributes[0].value, 1);
});
test("oversized worker input is rejected", async () => {
  await assert.rejects(run("x".repeat(1100000)), /MiB/);
});
