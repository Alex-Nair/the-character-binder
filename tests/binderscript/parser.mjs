import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "../../src/lib/binderscript/parser.mjs";
test("statements and source positions", () => {
  const p = parse("a=1; b=2 # comment\nc=3");
  assert.equal(p.length, 3);
  assert.equal(p[2].at.line, 2);
});
test("reject broken syntax, oversized inputs and nested expressions", () => {
  for (const [s, message] of [
    ["a=1 b=2", "Expected newline or semicolon"],
    ["if (true) {", "Unexpected end"],
    ["for(var i=0 i<2;i++){}", "Expected ;"],
    ["<script>", "Expected expression"],
    ["(".repeat(200), "Nesting limit"],
    ["x".repeat(40000), "Source exceeds 32 KiB"],
  ])
    assert.throws(() => parse(s), { message }, s.slice(0, 80));
});
test("inline syntax rejects statements", () =>
  assert.throws(() => parse("a=5", true), /Expected one expression/));
