import { interpolate } from "./interpolate.mjs";
import { Runtime } from "./interpreter.mjs";
import { execute } from "./execute.mjs";
import { installContext } from "./context.mjs";
export function calculate(input) {
  const r = new Runtime(input.attributes);
  installContext(r, input);
  const order = new Intl.Collator("en", { sensitivity: "base" });
  const sorted = [...input.features].sort(
    (a, b) =>
      a.executionOrder - b.executionOrder ||
      order.compare(a.name, b.name) ||
      a.id - b.id,
  );
  const errors = execute(r, sorted);
  for (const a of r.attrs.values()) {
    if (!a.stat || !a.hasMax) continue;
    a.value = Math.min(a.max, Math.max(0, a.value));
  }
  const count = errors.length;
  const result = interpolate(r, input, errors);
  return { ...result, messages: [...r.messages, ...errors.slice(count)] };
}
