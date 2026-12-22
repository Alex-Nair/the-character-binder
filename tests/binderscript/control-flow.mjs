import test from "node:test";
import assert from "node:assert/strict";
import { Runtime } from "../../src/lib/binderscript/interpreter.mjs";
test("switch selects default when no case matches", () => {
  const r = new Runtime();
  r.run("var a=0;switch(3){case 2:a=1;break;default:a=2}");
  assert.equal(r.scopes[0].get("a"), 2);
});
test("functions read declarations from an earlier run", () => {
  const r = new Runtime();
  r.run("var base=2; function square(x){return x*x}");
  r.run("global var result=square(base)");
  assert.equal(r.globals.get("result"), 4);
});
test("function parameters stay local", () => {
  const r = new Runtime();
  r.run("function square(x){return x*x} square(2)");
  assert.throws(() => r.run("x++"), /Unknown reference/);
});
test("continue skips the body but still increments the for counter", () => {
  const r = new Runtime();
  r.run("var a=0;for(var i=0;i<5;i++){if(i==2){continue} a++}");
  assert.equal(r.scopes[0].get("a"), 4);
});
test("switch falls through grouped cases and breaks before default", () => {
  const r = new Runtime();
  r.run("var a=7;switch(a){case 7:case 8:a+=2;break;default:a=0}");
  assert.equal(r.scopes[0].get("a"), 9);
});
test("do-while runs once with a false condition", () => {
  const r = new Runtime();
  r.run("var a=0;do{a++}while(false)");
  assert.equal(r.scopes[0].get("a"), 1);
});
test("unbounded recursion unwinds the call stack", () => {
  const r = new Runtime();
  assert.throws(() => r.run("function f(){return f()} f()"), /Recursion limit/);
  assert.equal(r.depth, 0);
});
test("an infinite loop unwinds its scope", () => {
  const r = new Runtime();
  assert.throws(() => r.run("while(true){}"), /Loop limit/);
  r.run("var ok=true");
  assert.equal(r.scopes[0].get("ok"), true);
});

const recurse = "function f(n){if(n==1){return 1} return 1+f(n-1)}";
test("12 nested calls are allowed", () => {
  const r = new Runtime();
  r.run(recurse + " var result=f(12)");
  assert.equal(r.scopes[0].get("result"), 12);
});
test("the 13th call fails and the next call gets a fresh depth budget", () => {
  const r = new Runtime();
  assert.throws(() => r.run(recurse + " f(13)"), /Recursion limit/);
  r.run("f(12)");
});

for (const [kind, loop] of [
  ["while", "while(a<n){a++}"],
  ["do-while", "do{a++}while(a<n)"],
  ["for", "for(var i=0;i<n;i++){a++}"],
  ["foreach", "foreach(var i,range(n)){a++}"],
]) {
  test(kind + " accepts 200 iterations", () => {
    const r = new Runtime();
    r.run("var a=0;var n=200;" + loop);
    assert.equal(r.scopes[0].get("a"), 200);
  });
  test(kind + " stops before iteration 201", () => {
    const r = new Runtime();
    assert.throws(() => r.run("var a=0;var n=201;" + loop), /Loop limit/);
    assert.equal(r.scopes[0].get("a"), 200);
  });
}
