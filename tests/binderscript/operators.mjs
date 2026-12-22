import test from "node:test";
import assert from "node:assert/strict";
import { Runtime } from "../../src/lib/binderscript/interpreter.mjs";

function evaluate(expression) {
  const r = new Runtime();
  r.run("global var result=" + expression);
  return r.globals.get("result");
}

// Each row specifies the expected outcome below, at and above the right operand.
for (const [operator, below, equal, above] of [
  [">=", false, true, true],
  ["<=", true, true, false],
  [">", false, false, true],
  ["<", true, false, false],
  ["==", false, true, false],
  ["!=", true, false, true],
]) {
  for (const [left, expected] of [[3, below], [4, equal], [5, above]]) {
    const expression = left + operator + "4";
    test(expression, () => assert.equal(evaluate(expression), expected));
  }
}

for (const [expression, expected] of [
  ["-0.25 < 0", true],
  ["-3 >= -2", false],
  ["-0 == 0", true],
  ["9007199254740990 < 9007199254740991", true],
  ['"4" == 4', false],
  ["false != 0", true],
  ["null == null", true],
  ["17%5", 2],
  ["-17%5", -2],
  ["5%5", 0],
  ["1/4", 0.25],
  ["2**0", 1],
  ["2**-2", 0.25],
  ["9007199254740990+1", 9007199254740991],
]) {
  test(expression, () => assert.equal(evaluate(expression), expected));
}

for (const [expression, message] of [
  ["1%0", "Division by zero"],
  ["1/0", "Division by zero"],
  ["1e308*10", "Non-finite number"],
  ['"3" >= 3', "Expected a number"],
  ["1 <= null", "Expected a number"],
]) {
  test("rejects " + expression, () =>
    assert.throws(() => evaluate(expression), { message }));
}
