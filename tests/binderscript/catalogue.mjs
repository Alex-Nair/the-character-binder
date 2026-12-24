import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Runtime } from "../../src/lib/binderscript/interpreter.mjs";
import { installContext } from "../../src/lib/binderscript/context.mjs";
import { reserved } from "../../src/lib/binderscript/parser.mjs";

test("BinderScript reference lists registered calls and reserved words", () => {
  const reference = readFileSync(new URL("../../src/lib/binderscript/README.md", import.meta.url), "utf8");
  const runtime = new Runtime();
  installContext(runtime, { sheet: {}, categories: [], sections: [], features: [], attributes: [] });
  for (const name of [...runtime.builtins.keys(), "random", "uniform", "roll"]) {
    assert.ok(reference.includes("`" + name + "("), "Missing call " + name);
  }
  for (const word of reserved) assert.match(reference, new RegExp("\\b" + word + "\\b"));
});
