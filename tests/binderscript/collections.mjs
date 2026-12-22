import test from "node:test";
import assert from "node:assert/strict";
import { Runtime } from "../../src/lib/binderscript/interpreter.mjs";
import { calculate } from "../../src/lib/binderscript/calculate.mjs";

function evaluate(expression) {
  const r = new Runtime();
  r.run("global var result = " + expression);
  return r.globals.get("result");
}

for (const [expression, expected] of [
  ["length([])", 0],
  ["length({})", 0],
  ['length("")', 0],
  ["length([null,[],{}])", 3],
  ['length({"a":1,"a":2})', 1],
  ['length("A🎲")', 2],
  ["1 in []", false],
  ['1 in ["1",true]', false],
  ["null in [null]", true],
  ["[] in [[]]", false],
  ['1+2 in [3] and "a" in {"a":1}.keys() ? 7 : 0', 7],
  ["true or 1 in null", true],
]) {
  test(expression, () => assert.equal(evaluate(expression), expected));
}

test("length counts Unicode positions through the string limit", () => {
  for (const text of ["🎲🎲", "e\u0301", "a🎲b", "x".repeat(8192)]) {
    assert.equal(evaluate(`length("${text}")`), Array.from(text).length);
  }
});

test("membership recognizes a list containing itself", () => {
  const r = new Runtime();
  r.run("var a=[];append(a,a);global var found=a in a");
  assert.equal(r.globals.get("found"), true);
});

test("keys returns independent ordered snapshots with ordinary string keys", () => {
  const r = new Runtime();
  r.run(`var d={"__proto__":1,"constructor":2,"":3,"1":4,"":5}
    var snapshot=d.keys()
    snapshot[0]="changed"
    d["extra"]=true
    global var result=[snapshot,d.keys(),keys(d),length(d)]`);
  const keys = ["__proto__", "constructor", "", "1", "extra"];
  assert.deepEqual(r.globals.get("result"), [["changed", "constructor", "", "1"], keys, keys, 5]);
});

for (const [source, error] of [
  ["length()", /argument count/], ["length([],[])", /argument count/],
  ["length(false)", /Expected a list/], ["length(null)", /Expected a list/],
  ["[].keys()", /dictionary/], ['"a".keys()', /dictionary/],
  ["{}.keys(1)", /argument count/], ["{1:2}.keys()", /string key/],
  ["1 in {}", /Expected a list/], ['"x" in "xx"', /Expected a list/],
  ["null in null", /Expected a list/], ["1 in", /Unexpected end/],
  ["{}.constructor()", /unavailable function/], ["{}.keys().keys()", /dictionary/],
]) test("rejects " + source, () => assert.throws(() => evaluate(source), error));

test("dictionary keys accept 512 entries and reject 513", () => {
  const entries = Array.from({ length: 512 }, (_, i) => `"${i}":0`).join(",");
  assert.equal(evaluate(`length({${entries}}.keys())`), 512);
  assert.throws(() => evaluate(`{${entries},"more":0}.keys()`), /Collection limit/);
});

test("a full range includes its last element", () => {
  assert.equal(evaluate("511 in range(512)"), true);
});

test("repeated full scans exhaust the instruction budget", () => {
  assert.throws(() => new Runtime().run("var a=range(512);while(999 in a == false){1}"), /Instruction limit/);
});

test("repeated syntax uses fresh values", () => {
  const r = new Runtime();
  r.run("var x=0;var a=[]");
  for (let i = 0; i < 100; i++) r.run("append(a,[x]);x++");
  assert.deepEqual(r.scopes[0].get("a"), Array.from({length: 100}, (_, i) => [i]));
});

test("statement cache entries cannot bypass inline parsing", () => {
  const r = new Runtime();
  r.run("var x=0;x=2");
  r.run("x=2");
  assert.throws(() => r.syntax("x=2", true), /Expected one expression/);
});

test("script cache retains 32 entries after 100 distinct assignments", () => {
  const r = new Runtime();
  r.run("var x=0");
  for (let i = 0; i < 100; i++) r.run("x=" + i);
  assert.equal(r.scripts.size, 32);
});

test("rollback restores functions and collections for later features and inline text", () => {
  const out = calculate({
    attributes: [], categories: [], sections: [], sheet: {},
    features: [
      'global var d={"a":1};function getKeys(){return global.d.keys()}',
      'global.d["b"]=2;function later(){return 0};1 in null',
      'function later(){return "a" in getKeys()};global var ok=later()',
    ].map((functionCode, id) => ({
      id, name: "F" + id, executionOrder: id, activationState: "ENABLED",
      functionCode, description: '{global.ok} {length(global.d)} {"b" in global.d.keys()}',
    })),
  });
  assert.deepEqual(out.errors.map(e => e.message), ["Expected a list after in"]);
  assert.equal(out.features[2].description, "true 1 false");
});
