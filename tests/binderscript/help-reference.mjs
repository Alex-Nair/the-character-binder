import assert from "node:assert/strict";
import test from "node:test";
import { reference } from "../../src/app/help/reference.ts";
import { calculate } from "../../src/lib/binderscript/calculate.mjs";
import { runEvent } from "../../src/lib/binderscript/events.mjs";
import { Runtime } from "../../src/lib/binderscript/interpreter.mjs";
import { installContext } from "../../src/lib/binderscript/context.mjs";

const ring = {
  sectionId: 1, id: 1, name: "Ring", description: "", subtitle: "",
  hidden: false, activationState: "ENABLED", executionOrder: 0,
};
const input = {
  sheet: { name: "Hero", system: "Example", isBlueprint: false },
  categories: [{ id: 1, name: "Gear" }],
  sections: [{ id: 1, categoryId: 1, name: "Equipped" }],
  attributes: [
    { id: 1, sectionId: 1, stat: true, value: 8, max: 20, identifier: "health", name: "Health", hasMax: true, hidden: false },
    { id: 2, sectionId: 1, stat: false, value: 0, identifier: "strength", name: "Strength", hasMax: false, hidden: false },
  ],
  features: [ring],
  events: [],
};

for (const { id, context, example } of reference) {
  test("Reference example: " + id, () => {
    if (context === "event") {
      const result = runEvent({
        ...input, event: { ...ring, functionCode: example },
        args: id === "parameters" ? [["1d1"], ["0"], ["true"], ["Hero"]] : [],
      });
      assert.equal(result.error, undefined);
      if (id === "parameters") assert.deepEqual(result.changes, [{ id: 1, value: 6 }]);
      return;
    }
    const code = context === "display"
      ? { description: example, functionCode: "health = 20\nglobal var bonus = 2" }
      : { functionCode: example };
    const result = calculate({ ...input, features: [{ ...ring, ...code }] });
    assert.deepEqual(result.errors, []);
    if (context === "display") assert.match(result.features[0].description, /Health: 8 \/ 20\nStatus: Ready\nBonus: 2\nExact: 3.5\nLiteral braces: {health}/);
  });
}

test("Reference covers every registered built-in and event function", () => {
  const runtime = new Runtime(input.attributes);
  installContext(runtime, input);
  for (const name of [...runtime.builtins.keys(), "random", "roll", "uniform"]) {
    assert.ok(reference.some(({ example }) => example.includes(name + "(")), name);
  }
});
