import test from "node:test";
import assert from "node:assert/strict";
import { isolated } from "../../src/lib/binderscript/isolate.mjs";
export const fixture = {
  sheet: { name: "Test" },
  categories: [{ name: "Gear", id: 1 }],
  sections: [{ name: "Equipped", categoryId: 1, id: 2 }],
  attributes: [
    {
      stat: true,
      identifier: "hp",
      name: "Health",
      sectionId: 2,
      hasMax: true,
      value: 30,
    },
    { identifier: "power", name: "Power", sectionId: 2 },
  ],
  features: [
    {
      id: 1,
      name: "Ring",
      sectionId: 2,
      activationState: "ENABLED",
      executionOrder: 5,
      functionCode:
        'if(this.section.name=="Equipped" and this.category.getSection("Equipped").hasStatistic("hp")){hp+=2;power=sheet.countElements();power.hidden=true;this.hidden=true}',
    },
    {
      id: 2,
      name: "Base",
      sectionId: 2,
      activationState: "ALWAYS ENABLED",
      executionOrder: -1,
      functionCode: "hp=10",
    },
    {
      id: 3,
      name: "Off",
      sectionId: 2,
      activationState: "DISABLED",
      executionOrder: 0,
      functionCode: "hp=900",
    },
  ],
};
test("sorted features, inspection, clamp, dynamic visibility", async () => {
  const out = await isolated(fixture);
  assert.deepEqual(out.errors, []);
  assert.equal(out.attributes[0].value, 12);
  assert.equal(out.attributes[1].value, 5);
  assert(out.attributes[1].hidden && out.features[0].hidden);
});
test("structural info cannot be changed", async () => {
  const copy = structuredClone(fixture);
  copy.features[0].functionCode = 'this.section.name="Elsewhere"';
  assert.match((await isolated(copy)).errors[0].message, /Read-only/);
});
