import test from "node:test";
import assert from "node:assert/strict";
import { Runtime } from "../../src/lib/binderscript/interpreter.mjs";
test("shared declarations and locals", () => {
  const r = new Runtime();
  r.run("var base=2; function square(x){return x*x}");
  r.run("global var result=square(base)");
  assert.equal(r.globals.get("result"), 4);
  assert.throws(() => r.run("x++"));
});
test("loop and switch control", () => {
  const r = new Runtime();
  r.run(
    "var a=0;for(var i=0;i<5;i++){if(i==2){continue} a++} do{a++}while(a<6);while(a<8){a++}switch(a){case 7:case 8:a+=2;break;default:a=0}",
  );
  assert.equal(r.scopes[0].get("a"), 10);
});
test("bounded recursion and loops unwind", () => {
  const r = new Runtime();
  assert.throws(() => r.run("function f(){return f()} f()"), /Recursion/);
  assert.equal(r.depth, 0);
  assert.throws(() => r.run("while(true){}"), /Loop/);
  r.run("var ok=true");
});
