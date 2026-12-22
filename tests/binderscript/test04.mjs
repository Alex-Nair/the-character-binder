import test from "node:test";
import assert from "node:assert/strict";
import { Runtime } from "../../src/lib/binderscript/interpreter.mjs";
test("collections and foreach", () => {
  const r = new Runtime();
  r.run(
    'var a=range(3);append(a,4);a[-1]=3;var d={"a":sum(a)};var total=0;foreach(var k,var v,d){total+=v}foreach(var x,a){total+=x}',
  );
  assert.equal(r.scopes[0].get("total"), 12);
});
test("joining and uppercasing text", () => {
  const r = new Runtime();
  r.run('global var result=upper(join(["a","b"],"-"))');
  assert.equal(r.globals.get("result"), "A-B");
});
test("floor rounds a square root down", () => {
  const r = new Runtime();
  r.run("global var result=floor(sqrt(10))");
  assert.equal(r.globals.get("result"), 3);
});
test("invalid sizes and indexing", () => {
  for (const s of [
    "range(1e100)",
    "[1][-2]",
    '[1]["constructor"]',
    "range(0,5,0)",
  ])
    assert.throws(() => new Runtime().run(s));
});
