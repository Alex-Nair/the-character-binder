import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "../../src/lib/binderscript/parser.mjs";
test("statements and source positions", () => {
  const p = parse("a=1; b=2 # comment\nc=3");
  assert.equal(p.length, 3);
  assert.equal(p[2].at.line, 2);
});
test("reject broken syntax, oversized inputs and nested expressions", () => {
  for (const s of [
    "a=1 b=2",
    "if (true) {",
    "for(var i=0 i<2;i++){}",
    "<script>",
    "(".repeat(200),
    "x".repeat(40000),
  ])
    assert.throws(() => parse(s));
});
test("inline syntax rejects statements", () =>
  assert.throws(() => parse("a=5", true)));
