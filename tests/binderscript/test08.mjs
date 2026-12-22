import { test } from "node:test";
import assert from "node:assert/strict";
import { isolated } from "../../src/lib/binderscript/isolate.mjs";
const calculate = (...code) =>
  isolated({
    attributes: [{ name: "X", identifier: "x" }],
    features: code.map((functionCode, i) => ({
      name: "Feature " + i,
      id: i,
      functionCode,
      executionOrder: i,
      activationState: "ENABLED",
    })),
    categories: [],
    sections: [],
    sheet: {},
  });
test("cross-feature rollback and nested calls", async () => {
  const result = await calculate(
    "function add(a,b){return a+b} var l=[1];global var item=l",
    "append(l,2);x=1/0",
    "x=add(length(global.item),1)",
    "bad()",
  );
  assert.equal(result.attributes[0].value, 2);
  assert.deepEqual(
    result.errors.map((e) => e.name),
    ["Feature 1", "Feature 3"],
  );
});
test("reject malicious-looking JS, stack and allocation stress", async () => {
  const out = await calculate(
    'var d={"__proto__":1};d["constructor"]()',
    "new ArrayBuffer(999999999)",
    "var a=range(512);append(a,1)",
    "x=" + "-".repeat(4000) + "1",
    "x=3",
  );
  assert.equal(out.errors.length, 4);
  assert.equal(out.attributes[0].value, 3);
});
test("no dynamic JS evaluation in interpolated data", async () => {
  const result = await isolated({
    sheet: {},
    attributes: [],
    features: [
      {
        id: 1,
        name: "name",
        subtitle: "{global.payload}",
        activationState: "ENABLED",
        functionCode: 'global var payload="<script>placeholder</script>{1+2}"',
      },
    ],
  });
  assert.equal(
    result.features[0].subtitle,
    "<script>placeholder</script>{1+2}",
  );
});
