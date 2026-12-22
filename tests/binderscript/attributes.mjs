import test from "node:test";
import assert from "node:assert/strict";
import { Runtime } from "../../src/lib/binderscript/interpreter.mjs";
const runtime = () => new Runtime([
  { identifier: "hp", stat: true, value: 30, hasMax: true },
  { identifier: "str" },
]);
test("compound statistic writes increment the maximum", () => {
  const r = runtime();
  r.run("hp=100;hp+=10");
  assert.equal(r.attrs.get("hp").max, 110);
});
test("bare statistic reads use the current value in fractional expressions", () => {
  const r = runtime();
  r.run("hp=100;str=hp+2*3.25");
  assert.equal(r.attrs.get("str").value, 36.5);
});
test("short circuit", () => {
  const r = runtime();
  r.run("str=false and 1/0>0 ? 1 : 2**3");
  assert.equal(r.attrs.get("str").value, 8);
});
test("invalid attribute writes and numeric expressions", () => {
  for (const [s, message] of [
    ["hp.value++", "Statistic values are read-only"],
    ["str.max=2", "Attribute has no maximum"],
    ['str="hi"', "Expected a number"],
    ["str=1/0", "Division by zero"],
    ["str=1e999", "Non-finite number"],
    ['hp.name="evil"', "Read-only property"],
  ])
    assert.throws(() => runtime().run(s), { message }, s.slice(0, 80));
});
