import { Fault } from "./lexer.mjs";
// Bound reachable state, counting aliases without recursively copying them.
function limitState(state) {
  const queue = [[state, 0]],
    seen = new Set();
  let size = 0;
  while (queue.length) {
    const [v, d] = queue.pop();
    size += typeof v === "string" ? v.length : 8;
    if (d > 64 || size > 131072 || queue.length > 16384)
      throw new Fault("Runtime state limit");
    if (!v || typeof v !== "object" || seen.has(v)) continue;
    seen.add(v);
    if (v instanceof Map) {
      for (const [k, x] of v) queue.push([k, d + 1], [x, d + 1]);
    } else for (const x of Object.values(v)) queue.push([x, d + 1]);
  }
}
export function execute(r, features) {
  const errors = [];
  let bytes = 0;
  for (const feature of features) {
    if (
      !feature.functionCode?.trim() ||
      !["ENABLED", "ALWAYS ENABLED"].includes(feature.activationState)
    )
      continue;
    const state = () => ({
      attrs: r.attrs,
      scopes: r.scopes,
      globals: r.globals,
      functions: r.functions,
      visibility: r.visibility,
    });
    // Function definitions are immutable syntax. Only their bindings can change.
    const { functions, ...mutable } = state();
    const before = structuredClone(mutable);
    before.functions = new Map(functions);
    r.feature = feature;
    try {
      bytes += Buffer.byteLength(feature.functionCode);
      if (bytes > 131072) throw new Fault("Sheet source limit");
      r.run(feature.functionCode);
      limitState(state());
    } catch (e) {
      Object.assign(r, before);
      errors.push(diagnostic(feature.name, e));
      r.messages.push(errors.at(-1));
      if (bytes > 131072 || r.total > 60000 || errors.length >= 50) break;
    }
  }
  return errors;
}
export function diagnostic(name, e) {
  return {
    name,
    line: e.line ?? 1,
    column: e.column ?? 1,
    message: e instanceof Fault ? e.message.slice(0, 200) : "Evaluation failed",
  };
}
