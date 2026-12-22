import test from "node:test";
import assert from "node:assert/strict";
import { Runtime } from "../../src/lib/binderscript/interpreter.mjs";
const r = new Runtime([
  { identifier: "hp", stat: true, value: 30, hasMax: true },
  { identifier: "str" },
]);
test("read value, compound writes max, retain fractions", () => {
  r.run("hp=100;hp+=10;str=hp+2*3.25");
  assert.equal(r.attrs.get("hp").max, 110);
  assert.equal(r.attrs.get("str").value, 36.5);
});
test("short circuit", () => {
  r.run("str=false and 1/0>0 ? 1 : 2**3");
  assert.equal(r.attrs.get("str").value, 8);
});
test("protected targets", () => {
  for (const s of [
    "hp.value++",
    "str.max=2",
    'str="hi"',
    "str=1/0",
    "str=1e999",
    'hp.name="evil"',
  ])
    assert.throws(() => r.run(s));
});
