import { test } from "node:test";
import { Worker } from "node:worker_threads";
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
test("failed worker cleanup releases calculation capacity", async (t) => {
  const terminate = Worker.prototype.terminate;
  t.mock.method(Worker.prototype, "terminate", async function () {
    await terminate.call(this);
    throw new Error("Simulated cleanup failure");
  }, { times: 1 });
  await assert.rejects(calculate("x=1"), /Simulated cleanup failure/);
  const results = await Promise.all([1, 2, 3, 4].map(() => calculate("x=2")));
  for (const result of results) assert.equal(result.attributes[0].value, 2);
});
test("worker input limit counts UTF-8 bytes", async () => {
  await assert.rejects(calculate("é".repeat(524288)), /Sheet exceeds 1 MiB/);
});
test("interpolation stops across fields after the sheet output limit", async () => {
  const subtitle = "{global.text}".repeat(17);
  const out = await isolated({
    sheet: {},
    categories: [],
    sections: [],
    attributes: [],
    features: [
      {
        id: 1,
        name: "Example",
        activationState: "ENABLED",
        functionCode: 'global var text="' + "a".repeat(8192) + '"',
        subtitle,
        description: "{1+1}",
      },
    ],
  });
  assert.deepEqual(out.errors.map((e) => e.message), [
    "Interpolation output limit",
  ]);
  assert.equal(out.features[0].subtitle, subtitle);
  assert.equal(out.features[0].description, "{1+1}");
});
test("failed features restore shared list aliases before the next call", async () => {
  const result = await calculate(
    "function add(a,b){return a+b} var l=[1];global var item=l",
    "append(l,2);x=1/0",
    "x=add(length(global.item),1)",
    "bad()",
  );
  assert.equal(result.attributes[0].value, 2);
  assert.deepEqual(result.errors.map(e => e.message), ["Division by zero", "Unknown or unavailable function"]);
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
  assert.deepEqual(out.errors.map(e => e.message), [
    "Unknown or unavailable function", "Expected newline or semicolon",
    "Collection limit", "Expected expression",
  ]);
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
