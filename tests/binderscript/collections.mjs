import test from "node:test";
import assert from "node:assert/strict";
import { Runtime } from "../../src/lib/binderscript/interpreter.mjs";
import { calculate } from "../../src/lib/binderscript/calculate.mjs";

function evaluate(expression) {
  const r = new Runtime();
  r.run("global var result = " + expression);
  return r.globals.get("result");
}

test("length counts items, distinct keys and Unicode positions", () => {
  assert.deepEqual(evaluate(' [length([]), length({}), length("")]'), [0, 0, 0]);
  assert.deepEqual(evaluate('[length([null,[],{}]), length({"a":1,"a":2}), length("A🎲")]'), [3, 1, 2]);
  for (const text of ["🎲🎲", "e\u0301", "a🎲b", "x".repeat(8192)]) {
    assert.equal(evaluate(`length("${text}")`), Array.from(text).length);
  }
});

test("membership uses strict types, identity and comparison precedence", () => {
  assert.deepEqual(evaluate('[1 in [], 1 in ["1",true], null in [null], [] in [[]]]'),
    [false, false, true, false]);
  assert.equal(evaluate('1+2 in [3] and "a" in {"a":1}.keys() ? 7 : 0'), 7);
  assert.equal(evaluate("true or 1 in null"), true);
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

test("maximum collections and repeated scans respect budgets", () => {
  const entries = Array.from({ length: 512 }, (_, i) => `"${i}":0`).join(",");
  assert.equal(evaluate(`length({${entries}}.keys())`), 512);
  assert.throws(() => evaluate(`{${entries},"more":0}.keys()`), /Collection limit/);
  assert.equal(evaluate("511 in range(512)"), true);
  assert.throws(() => new Runtime().run("var a=range(512);while(999 in a == false){1}"), /Instruction limit/);
});

test("repeated syntax uses fresh values, independent modes and bounded storage", () => {
  const r = new Runtime();
  r.run("var x=0;var a=[]");
  for (let i = 0; i < 100; i++) r.run("append(a,[x]);x++");
  assert.deepEqual(r.scopes[0].get("a"), Array.from({length: 100}, (_, i) => [i]));
  r.run("x=2");
  assert.throws(() => r.syntax("x=2", true));
  for (let i = 0; i < 100; i++) r.run("x=" + i);
  assert.ok(r.scripts.size <= 32);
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
  assert.equal(out.errors.length, 1);
  assert.equal(out.features[2].description, "true 1 false");
});
