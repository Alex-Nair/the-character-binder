import test from "node:test";
import assert from "node:assert/strict";
import { isolated } from "../../src/lib/binderscript/isolate.mjs";
const base = {
  attributes: [],
  sheet: {},
  features: [],
  sections: [],
  categories: [],
};
const run = (code) =>
  isolated({
    ...base,
    operation: "event",
    args: [],
    event: { name: "Test", functionCode: code },
  });
test("Python-style slicing, indexing, split, join and numeric validation", async () => {
  const out = await run(`var text="this is a test"
 log(text[0:2]); log(text[4:-1]); log(text[1:]); log(text[:5]);log(text[-1])
 var words=split(text," ")
 log(join(words,","));log(join(words[1:-1],"-"))
 log(isnumeric(text));log(isnumeric("-1.25"));log(isnumeric(""));log(isnumeric("Infinity"))`);
  assert.equal(out.error, undefined);
  assert.deepEqual(
    out.logs.map((m) => m.message),
    [
      "th",
      " is a tes",
      "his is a test",
      "this ",
      "t",
      "this,is,a,test",
      "is-a",
      "false",
      "true",
      "false",
      "false",
    ],
  );
});
test("ordered logs survive event rollback, invalid slices fail", async () => {
  for (const [code, reason] of [
    ['"abc"[1.2:]', /Slice indices must be integers$/],
    ['[1][:"x"]', /Slice indices must be integers$/],
    ['"x"[0]="y"', /Strings are immutable$/],
    ["1/0", /Division by zero$/],
  ]) {
    const result = await run('log("before");log(2);' + code);
    assert.match(result.error, reason, code);
    assert.deepEqual(
      result.logs.map((m) => m.message),
      ["before", "2"],
    );
  }
});
test("feature messages interleave with errors and interpolation cannot log", async () => {
  const out = await isolated({
    ...base,
    features: ['log("a");missing()', 'log("b")'].map((functionCode, id) => ({
      id,
      name: String(id),
      activationState: "ENABLED",
      functionCode,
      description: id ? '{log("bad")}' : "",
    })),
  });
  assert.deepEqual(out.errors.map(e => e.message), ["Unknown or unavailable function", "Read-only expression"]);
  assert.deepEqual(
    out.messages.map((m) => (m.log ? m.message : "error")),
    ["a", "error", "b", "error"],
  );
});
test("log volume is bounded", async () =>
  assert.equal((await run("for(var i=0;i<150;i++){log(i)}")).logs.length, 100));
