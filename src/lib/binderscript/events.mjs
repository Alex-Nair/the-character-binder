import { Runtime } from "./interpreter.mjs";
import { installContext } from "./context.mjs";
import { parameters } from "./parameters.mjs";
import { parse, reserved } from "./parser.mjs";
import { diagnostic } from "./execute.mjs";
function installRandom(r) {
  let remaining = 200;
  function random(a, b) {
    if (
      !Number.isSafeInteger(a) ||
      !Number.isSafeInteger(b) ||
      a > b ||
      !Number.isSafeInteger(b - a + 1)
    )
      r.fail("Expected ordered integer bounds");
    return a + Math.floor(Math.random() * (b - a + 1));
  }
  for (const [key, fn] of [
    ["random", random],
    [
      "uniform",
      (a, b) => {
        if (r.num(a) > r.num(b)) r.fail("Expected ordered bounds");
        return a + Math.random() * (b - a);
      },
    ],
  ]) {
    r.builtins.set(key, (...args) => {
      if (args.length !== 2) r.fail("Expected two bounds");
      return fn(...args);
    });
  }
  // Only arithmetic nodes are evaluated, even for parameter-supplied expressions.
  function roll(node) {
    r.tick();
    if (node.op === "dice") {
      const [count, sides] = node.s.toLowerCase().split("d").map(Number);
      if (count < 1 || count > remaining || sides < 1 || sides > 1000000)
        r.fail("Dice limit: 200 dice per event, 1–1000000 sides");
      remaining -= count;
      r.tick(count);
      let total = 0;
      for (let i = 0; i < count; i++) total += random(1, sides);
      return total;
    }
    if (node.op === "literal") return r.num(node.value);
    if (node.op === "unary" && node.s !== "not")
      return (node.s === "-" ? -1 : 1) * roll(node.arg);
    if (
      node.op === "binary" &&
      ["+", "-", "*", "/", "%", "**"].includes(node.s)
    )
      return r.check(r.binary(node.s, roll(node.left), roll(node.right)));
    r.fail("Only dice and arithmetic are allowed in a roll");
  }
  r.roll = roll;
  r.builtins.set("roll", (...args) => {
    if (
      args.length !== 1 ||
      typeof args[0] !== "string" ||
      args[0].length > 512 ||
      !/^[-0-9dD+*/%().\s]+$/.test(args[0])
    )
      r.fail("Expected a dice expression such as 2d6 + 2");
    return roll(parse(args[0], true));
  });
}
function bind(r, { name, type, line }, values) {
  r.at = { line, column: 1 };
  if (reserved.includes(name)) r.fail("Reserved parameter name: " + name);
  if (
    !Array.isArray(values) ||
    values.length > 512 ||
    values.some((v) => typeof v !== "string" || v.length > 8192)
  )
    r.fail("Invalid parameter: " + name);
  if (type === "list") return r.declare(name, values);
  if (values.length !== 1) r.fail("Expected one value for " + name);
  const v = values[0];
  if (type === "boolean" && !["true", "false"].includes(v))
    r.fail("Expected a boolean for " + name);
  if (type === "number" && (!v.trim() || !Number.isFinite(Number(v))))
    r.fail("Expected a number for " + name);
  r.declare(
    name,
    type === "number" ? Number(v) : type === "boolean" ? v === "true" : v,
  );
}
export function runEvent(input) {
  const { event, args } = input;
  const r = new Runtime();
  try {
    r.event = true;
    r.attrs = new Map(input.attributes.map((a) => [a.identifier, { ...a }]));
    installContext(r, input);
    r.feature = event;
    installRandom(r);
    const { body, params, error } = parameters(event.functionCode);
    if (error) return { error };
    if (params.length !== args.length)
      r.fail("Event parameters changed. Reopen this event.");
    params.forEach((p, i) => bind(r, p, args[i]));
    r.run(body);
    const changes = [];
    for (const a of r.attrs.values()) {
      if (!a.stat || !a.changed) continue;
      const value = a.hasMax ? Math.min(a.max, Math.max(0, a.value)) : a.value;
      changes.push({ id: a.id, value });
    }
    return { changes, logs: r.messages };
  } catch (e) {
    const d = diagnostic(event.name, e);
    return {
      logs: r.messages,
      error: "Line " + d.line + ", column " + d.column + ": " + d.message,
    };
  }
}
