import test from "node:test";
import assert from "node:assert/strict";
import { calculate } from "../../src/lib/binderscript/calculate.mjs";
import { runEvent } from "../../src/lib/binderscript/events.mjs";

const sheet = {
  sheet: {}, categories: [], sections: [{id: 1}], features: [], events: [],
  attributes: ["health", "acrobatics", "stealth", "_"].map((identifier, id) => ({
    id: id + 1, sectionId: 1, identifier, name: identifier.toUpperCase(), stat: id === 0,
    hasMax: id === 0, max: 30, value: id === 0 ? 8 : 0, hidden: id === 2,
  })),
};
function feature(functionCode, subtitle = "") {
  return calculate({ ...sheet, features: [{
    id: 1, name: "Skills", activationState: "ENABLED", functionCode, subtitle,
  }] });
}
function event(functionCode) {
  return runEvent({ ...sheet, event: { name: "Test", functionCode }, args: [] });
}

test("computed identifiers, skill loop, hidden entries and inline properties", () => {
  const result = feature(`
    getIdentifier("heal" + "th") = 20
    getIdentifier("health") += 3
    foreach (var skill, ["acrobatics", "stealth", "_"]) {
      getIdentifier(skill) += 2.5
    }
    getIdentifier("stealth").hidden = false
    getIdentifier("_").value++
  `, '{getIdentifier("health")} / {getIdentifier("health").max} {getIdentifier("_").name} {getIdentifier("health").hasMax} {getIdentifier("stealth").hidden}');
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.attributes.map(a => a.value), [8, 2.5, 2.5, 3.5]);
  assert.equal(result.features[0].subtitle, "8 / 23 _ true false");
});

test("compound assignment evaluates the identifier once", () => {
  const result = feature(`
    var calls = 0
    function pick() { calls++; return "health" }
    getIdentifier(pick()).max += 20
    log(calls)
  `);
  assert.deepEqual(result.errors, []);
  assert.equal(result.messages[0].message, "1");
});

test("events write only statistic values and clamp at both boundaries", () => {
  for (const [code, value] of [["-= 9", 0], [".value = 30", 30], ["+= 100", 30], ["--", 7]]) {
    assert.deepEqual(event('getIdentifier("health")' + code).changes, [{ id: 1, value }]);
  }
  for (const target of ['"health").max', '"health").hidden', '"stealth").value']) {
    const result = event('health -= 1; getIdentifier(' + target + " = 1");
    assert.match(result.error, /only change statistic values/);
    assert.equal(result.changes, undefined);
  }
});

test("invalid arguments, forbidden writes and unknown properties roll back the feature", () => {
  for (const [source, error] of [
    ["getIdentifier()", /exactly one/],
    ['getIdentifier("health", 1) = 2', /exactly one/],
    ...["0", "false", "null", "[]", "{}"].map(x => [`getIdentifier(${x})`, /string identifier/]),
    ['getIdentifier("health").value = 1', /read-only/],
    ['getIdentifier("_").max = 0', /no maximum/],
    ['getIdentifier("health").constructor', /Unknown attribute property/],
    ['getIdentifier("health").name = "new"', /Read-only/],
    ['getIdentifier("_") = "text"', /Expected a number/],
  ]) {
    const result = feature("acrobatics = 7\n" + source);
    assert.match(result.errors[0].message, error, source);
    assert.equal(result.attributes[1].value, 0);
  }
});

test("untrusted identifiers cannot target locals, globals, prototype paths or executable code", () => {
  for (const key of ["", "HEALTH", " health", "health.value", "local", "global.x",
    "__proto__", "constructor", "process.env", 'health"); log("injected") #', "a".repeat(8192)]) {
    const result = feature(`var local = 1; global var x = 2; getIdentifier(${JSON.stringify(key)}) = 3`);
    assert.match(result.errors[0].message, /Unknown attribute identifier/);
    assert.equal(result.messages.some(m => m.log), false);
  }
  assert.match(feature('getIdentifier("' + "a".repeat(8193) + '")').errors[0].message, /String limit/);
  const text = '{getIdentifier("missing")}';
  const result = feature("", text);
  assert.equal(result.features[0].subtitle, text);
  assert.match(result.errors[0].message, /Unknown attribute identifier/);
});

test("identifier guards distinguish display names and accept hidden attributes", () => {
  const result = feature(`
    foreach (var key, ["HEALTH", "health", "stealth", "", "__proto__", "health.value"]) {
      if (hasIdentifier(key)) { getIdentifier(key) += 10 }
    }
  `, '{hasAttribute("HEALTH")} {hasIdentifier("HEALTH")} {hasIdentifier("health")}');
  assert.deepEqual(result.errors, []);
  assert.equal(result.features[0].subtitle, "true false true");
  assert.equal(result.attributes[0].max, 10);
  assert.equal(result.attributes[2].value, 10);
  assert.deepEqual(event('if (hasIdentifier("health")) { getIdentifier("health")-- }').changes,
    [{ id: 1, value: 7 }]);
});

test("identifier guard validates input and the old getter is unavailable", () => {
  assert.match(feature("hasIdentifier(false)").errors[0].message, /string identifier/);
  assert.match(feature("hasIdentifier()").errors[0].message, /argument count/);
  assert.match(feature('getAttribute("health")').errors[0].message, /unavailable/);
});
