import test from "node:test";
import assert from "node:assert/strict";
import { Runtime } from "../../src/lib/binderscript/interpreter.mjs";
for (const [expression, expected] of [
  ["average([2,4,9])", 5],
  ["sort([10,-3,2,2])", [-3, 2, 2, 10]],
  ["floor(-1.2)", -2],
  ["abs(-4.25)", 4.25],
  ["abs(0)", 0],
  ["ceil(1.2)", 2],
  ["ceil(-1.8)", -1],
  ["ceil(3)", 3],
  ["round(2.49)", 2],
  ["round(2.5)", 3],
  ["round(-1.5)", -1],
  ["min(8,-3,4)", -3],
  ["max(-5,-1,-8)", -1],
  ["pow(-2,3)", -8],
  ["pow(2,-1)", 0.5],
  ["clamp(-1,0,5)", 0],
  ["clamp(2,0,5)", 2],
  ["clamp(7,0,5)", 5],
  ["clamp(0,0,5)", 0],
  ["clamp(5,0,5)", 5],
  ["reverse([3,1,2])", [2,1,3]],
  ['replace("a.b.c",".","-")', "a-b-c"],
  ['replace("abc","z","!")', "abc"],
  ['values({"z":1,"a":false,"b":1})', [1,false,1]],
  ["values({})", []],
  ['number("42")', 42],
  ['number("-3.25")', -3.25],
  ['number("1e2")', 100],
  ["string(-1.25)", "-1.25"],
  ["string(false)", "false"],
  ["string(null)", "null"],
  ["boolean(0)", false],
  ['boolean("")', false],
  ['boolean("false")', true],
  ["range(3)", [0,1,2]],
  ["range(2,10,3)", [2,5,8]],
  ["range(7,-1,-2)", [7,5,3,1]],
  ["range(2,2,3)", []],
  ["range(0,4,-1)", []],
  ["sum([2,3,4])", 9],
  ['join(["a","b"],"-")', "a-b"],
  ['upper("a-b")', "A-B"],
  ["sqrt(2.25)", 1.5],
  ["floor(3.9)", 3],
  ["remove([1,2],2)", true],
  ["remove([1,2],3)", false],
  ['remove({"a":false},"a")', true],
  ['remove({"a":1},"b")', false],
]) {
  test(expression, () => {
    const r = new Runtime();
    r.run("global var result=" + expression);
    assert.deepEqual(r.globals.get("result"), expected);
  });
}
test("remove deletes only the first matching list element", () => {
  const r = new Runtime();
  r.run("var a=[2,1,2];remove(a,2)");
  assert.deepEqual(r.scopes[0].get("a"), [1, 2]);
});
for (const [code, expected] of [
  ['var a={"a":1,"b":2};remove(a,"a")', new Map([["b",2]])],
  ['var a={"a":1};remove(a,"missing")', new Map([["a",1]])],
  ["var a=[1,2];remove(a,3)", [1,2]],
  ["var a=[1,2];reverse(a)", [1,2]],
  ["var a=[1,2];append(a,4)", [1,2,4]],
  ["var a=[1,2];a[-1]=3", [1,3]],
  ["var a=0;foreach(var x,[2,3]){a+=x}", 5],
  ['var a="";foreach(var k,var v,{"x":2}){a=k+string(v)}', "x2"],
]) {
  test("state after " + code, () => {
    const r = new Runtime();
    r.run(code);
    assert.deepEqual(r.scopes[0].get("a"), expected);
  });
}
for (const [s, message] of [
    ['int("42abc")', "Non-finite number"],
    ['number("bad")', "Non-finite number"],
    ["string([])", "Expected a scalar"],
    ["values([])", "Expected a dictionary"],
    ["reverse(1)", "Expected a list"],
    ["ceil(false)", "Expected a number"],
    ["pow(2)", "Wrong argument count: pow"],
    ["range(0,5,0.5)", "Invalid range"],
    ["range(0,1026,2)", "Collection limit"],
    ["range(1e100)", "Invalid range"],
    ["[1][-2]", "Invalid index"],
    ['[1]["constructor"]', "Invalid index"],
    ["range(0,5,0)", "Invalid step"],
]) {
  test("rejects " + s, () => assert.throws(() => new Runtime().run(s), { message }));
}
