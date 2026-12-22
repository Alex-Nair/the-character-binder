import test from "node:test";
import assert from "node:assert/strict";
import { Runtime } from "../../src/lib/binderscript/interpreter.mjs";

function evaluate(expression) {
  const r = new Runtime();
  r.run("global var result=" + expression);
  return r.globals.get("result");
}

for (const [input, expected] of [
  ["42", 42],
  ["0", 0],
  ["2.49", 2],
  ["2.5", 3],
  ["-2.5", -2],
  ["-2.51", -3],
  ["-0.5", 0], // number(round(x)) converts negative zero to positive zero.
  ["9007199254740991", 9007199254740991],
  ['number("3.8")', 4],
  ['"42"', 42],
  ['"6.3"', 6],
  ['"8.7"', 9],
  ['"-2.5"', -2],
  ['"  -2.6  "', -3],
  ['"1.25e1"', 13],
  ['"0"', 0],
]) {
  test(`int(${input}) returns ${expected}`, () => {
    assert.equal(evaluate(`int(${input})`), expected);
  });
}

for (const [expression, message] of [
  ["int()", "Wrong argument count: int"],
  ["int(1,2)", "Wrong argument count: int"],
  ["int(false)", "Expected a number"],
  ["int(null)", "Expected a number"],
  ["int([])", "Expected a number"],
  ["int({})", "Expected a number"],
  ["int(1e999)", "Non-finite number"],
  ['int("1e999")', "Non-finite number"],
  ['int("hello")', "Non-finite number"],
]) {
  test("rejects " + expression, () => {
    assert.throws(() => evaluate(expression), { message });
  });
}
