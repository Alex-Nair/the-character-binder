import { test } from "node:test";
import assert from "node:assert/strict";
import { isolated } from "../../src/lib/binderscript/isolate.mjs";
const run = (description) =>
  isolated({
    sheet: {},
    features: [
      {
        name: "Spell",
        id: 1,
        activationState: "ENABLED",
        functionCode:
          'power=2.4;global var status="Ready";global var arr=[1];var privateName=1',
        description,
        subtitle: "{power+power}",
      },
    ],
    attributes: [{ identifier: "power", name: "Level {power}" }],
    sections: [],
    categories: [],
  });
test("expression formatting, escaping and ternaries", async () => {
  const out = await run(
    '{{power}} {global.status}: {power>1 ? "Damage "+(power*2) : "none"} {this.name}',
  );
  assert.deepEqual(out.errors, []);
  assert.equal(out.features[0].description, "{power} Ready: Damage 5 Spell");
  assert.equal(out.features[0].subtitle, "5");
  assert.equal(out.attributes[0].name, "Level 2");
  assert.equal(out.attributes[0].value, 2.4);
});
test("read only, ordered errors and fallback", async () => {
  const out = await run(
    "{power++} {append(global.arr,2)} {privateName} {length(global.arr)}",
  );
  assert.deepEqual(out.errors.map(e => e.message), [
    "Expected one expression", "Read-only expression", "Unknown reference: privateName",
  ]);
  assert.equal(
    out.features[0].description,
    "{power++} {append(global.arr,2)} {privateName} 1",
  );
});
test("multiline expressions are refused", async () =>
  assert.equal((await run("{power\n+1}")).errors[0].message, "Expected } on the same line"));
test("escaped line breaks still end inline expressions", async () => {
  for (const newline of ["\n", "\r"]) {
    const source = '{"a\\' + newline + 'b"} {power}';
    const out = await run(source);
    assert.equal(out.errors[0].message, "Expected } on the same line");
    assert.equal(out.features[0].description, source);
  }
});
