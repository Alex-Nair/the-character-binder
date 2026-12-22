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
test("events reject protected writes and discard earlier changes", async () => {
  for (const expr of [
    "str++",
    "health.max=40",
    "health.hidden=true",
    "this.hidden=true",
    "sheet.name=42",
    "while(true){}",
    "random(4,1)",
    "roll(500d6)",
    'roll("1d6 + process.exit()")',
  ]) {
    const out = await run("health++;" + expr);
    assert(out.error, expr);
    assert(!out.changes);
  }
});
test("invalid or duplicate parameters", async () => {
  for (const [code, args] of [
    ["param a: dictionary", []],
    ["param a: number", [["Infinity"]]],
    ["param a: list", [Array(513).fill("X")]],
    ["param a: string\nparam a: string", []],
    ["param a: boolean", [["yes"]]],
  ])
    assert((await run(code, args)).error);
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
    assert.equal(out.errors.length, 1);
  }
});
