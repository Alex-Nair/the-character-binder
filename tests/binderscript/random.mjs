import test from "node:test";
import assert from "node:assert/strict";
import { runEvent } from "../../src/lib/binderscript/events.mjs";

function draw(expression) {
  const result = runEvent({
    sheet: {}, features: [], sections: [], categories: [], args: [],
    attributes: [{ id: 1, identifier: "score", stat: true, value: 0 }],
    event: { name: "Draw", functionCode: "score=" + expression },
  });
  assert.ifError(result.error);
  return result.changes[0].value;
}

for (const [expression, low, high] of [
  ["random(-2,3)", -2, 3],
  ["uniform(-2,2)", -2, 1.5],
  ["roll(1d6)", 1, 6],
  ['roll("1d6")', 1, 6],
]) {
  test(expression + " maps fresh draws across the range", t => {
    const samples = [0, 0.875];
    t.mock.method(Math, "random", () => samples.shift());
    assert.equal(draw(expression), low);
    assert.equal(draw(expression), high);
  });
}

test("a cached dice expression rerolls each die on every call", t => {
  const samples = [0, 0.5, 0.875, 0.875];
  t.mock.method(Math, "random", () => samples.shift());
  assert.equal(draw('roll("2d6")*100+roll("2d6")'), 512);
});

for (const [expression, start, integer] of [
  ["random(-2,3)", -2, true],
  ["uniform(0,6)", 0, false],
  ["roll(1d6)", 1, true],
  ['roll("1d6")', 1, true],
]) {
  test(expression + " live draws cover six roughly balanced bins", () => {
    const bins = Array(6).fill(0);
    for (let i = 0; i < 1200; i++) {
      const value = draw(expression);
      assert.ok(value >= start && value < start + 6);
      if (integer) assert.ok(Number.isInteger(value));
      bins[Math.floor(value - start)]++;
    }
    // Expect 200 per bin. Wide bounds detect gross bias without testing tiny fluctuations.
    for (const count of bins)
      assert.ok(count >= 100 && count <= 300, JSON.stringify(bins));
  });
}
