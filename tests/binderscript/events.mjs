import test from "node:test";
import assert from "node:assert/strict";
import { isolated } from "../../src/lib/binderscript/isolate.mjs";
const input = {
  sheet: {},
  features: [],
  categories: [],
  sections: [],
  attributes: [
    {
      id: 1,
      identifier: "health",
      stat: true,
      value: 50,
      hasMax: true,
      max: 100,
    },
    { id: 2, identifier: "str", value: 5, stat: false },
  ],
};
function run(functionCode, args = []) {
  return isolated({
    ...input,
    operation: "event",
    event: { name: "Test", functionCode },
    args,
  });
}
test("typed event parameters drive calculated damage", async () => {
  const result = await run(
    "param hit: boolean\nparam damage: number\nparam targets: list\nparam name: string\nif(hit and contains(targets,name)){health-=damage+str}",
    [["true"], ["2.5"], ["A", "B"], ["B"]],
  );
  assert.deepEqual(result.changes, [{ id: 1, value: 42.5 }]);
});
test("event changes clamp to statistic bounds", async () => {
  assert.equal((await run("health+=90")).changes[0].value, 100);
  assert.equal((await run("health.value-=90")).changes[0].value, 0);
});
for (const [expression, value] of [
  ["roll(2d1 + 2)", 4],
  ['roll("4d1 + 2d1 + (3d1 + 3) / 2")', 9],
  ["random(1,1)", 1],
  ["uniform(0.5,0.5)", 0.5],
]) {
  test(expression + " yields " + value, async () => {
    const result = await run("health=" + expression);
    assert.deepEqual(result.changes, [{ id: 1, value }]);
  });
}
test("two dice plus a modifier stay in range", async () => {
  const v = (await run("health=roll(2d6 + 2)")).changes[0].value;
  assert(v >= 4 && v <= 14 && Number.isInteger(v));
});
test("false boolean parameters select the false branch", async () => {
  const out = await run("param hit: boolean\nhealth=hit ? 1 : 2", [["false"]]);
  assert.deepEqual(out.changes, [{ id: 1, value: 2 }]);
});
test("failed events discard earlier changes", async () => {
  const stat = /Events can only change statistic values$/;
  for (const [expr, reason] of [
    ["str++", stat],
    ["health.max=40", stat],
    ["health.hidden=true", stat],
    ["this.hidden=true", /Read-only sheet property$/],
    ["sheet.name=42", /Read-only sheet property$/],
    ["while(true){}", /Loop limit$/],
    ["random(4,1)", /Expected ordered integer bounds$/],
    ["roll(500d6)", /Dice limit: 200 dice per event/],
    ['roll("1d6 + process.exit()")', /Expected a dice expression/],
  ]) {
    const out = await run("health++;" + expr);
    assert.match(out.error, reason, expr);
    assert.equal(out.changes, undefined, expr);
  }
});
test("duplicate parameters fail at the second declaration", async () => {
  const out = await run("param a: string\nparam a: string", [["one"], ["two"]]);
  assert.match(out.error, /^Line 2: Expected a unique parameter/);
});
test("invalid parameter types and values", async () => {
  for (const [code, args, reason] of [
    ["param a: dictionary", [], /^Line 1: Expected a unique parameter/],
    ["param a: number", [["Infinity"]], /Expected a number/],
    ["param a: list", [Array(513).fill("X")], /Invalid parameter: a/],
    ["param a: boolean", [["yes"]], /Expected a boolean/],
  ])
    assert.match((await run(code, args)).error, reason, code);
});
test("features cannot roll dice or modify statistic values", async () => {
  for (const expr of [
    "random(1,2)",
    "roll(1d6)",
    "uniform(1,2)",
    "health.value++",
  ]) {
    const out = await isolated({
      ...input,
      features: [
        { id: 1, name: "Test", functionCode: expr, activationState: "ENABLED" },
      ],
    });
    const reason = expr === "health.value++"
      ? "Statistic values are read-only" : "Unknown or unavailable function";
    assert.deepEqual(out.errors.map(e => e.message), [reason], expr);
  }
});
