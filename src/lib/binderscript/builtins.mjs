export function builtins(r) {
  const map = new Map();
  function add(name, count, fn, mutates = false) {
    map.set(name, (...args) => {
      if (count !== null && count !== args.length)
        r.fail("Wrong argument count: " + name);
      if (mutates && r.inline) r.fail("Read-only expression");
      for (const v of args)
        if (Array.isArray(v) || v instanceof Map) r.tick(v.length ?? v.size);
      return fn(...args);
    });
  }
  add("hasIdentifier", 1, (key) => {
    if (typeof key !== "string") r.fail("hasIdentifier expects a string identifier");
    return r.attrs.has(key);
  });
  add("getIdentifier", null, (...args) => r.attrs.get(r.attributeKey(args)).value);
  const list = (v) => (Array.isArray(v) ? v : r.fail("Expected a list"));
  const dict = (v) => (v instanceof Map ? v : r.fail("Expected a dictionary"));
  const text = (v) => (typeof v === "string" ? v : r.fail("Expected text"));
  const numbers = (v) => list(v).map((x) => r.num(x));
  const bounded = (v) => (v.length <= 512 ? v : r.fail("Collection limit"));
  for (const name of ["abs", "floor", "ceil", "round", "sqrt"])
    add(name, 1, (x) => Math[name](r.num(x)));
  for (const name of ["min", "max"])
    add(name, null, (...args) => Math[name](...numbers(args)));
  add("pow", 2, (x, y) => r.num(x) ** r.num(y));
  add("clamp", 3, (x, a, b) =>
    Math.min(r.num(b), Math.max(r.num(x), r.num(a))),
  );
  const sum = (v) => numbers(v).reduce((a, b) => r.check(a + b), 0);
  add("sum", 1, sum);
  add("average", 1, (v) => sum(v) / v.length);
  add("number", 1, (x) => Number(r.str(x)));
  add("int", 1, (x) => {
    const value = typeof x === "string" ? map.get("number")(x) : x;
    return map.get("number")(map.get("round")(value));
  });
  add("string", 1, (x) => r.str(x));
  add("boolean", 1, (x) => Boolean(x));
  add("type", 1, (x) =>
    x === null
      ? "null"
      : Array.isArray(x)
        ? "list"
        : x instanceof Map
          ? "dictionary"
          : typeof x,
  );
  add("lower", 1, (x) => text(x).toLowerCase());
  add("upper", 1, (x) => text(x).toUpperCase());
  add("trim", 1, (x) => text(x).trim());
  add("length", 1, (x) => {
    if (x instanceof Map) return x.size;
    if (typeof x !== "string") return list(x).length;
    // Count the same positions as indexing and slicing without copying the string.
    let count = x.length;
    for (let i = 0; i < x.length; i++) {
      if (x.codePointAt(i) > 0xffff) {
        count--;
        i++;
      }
    }
    return count;
  });
  add("contains", 2, (v, x) =>
    v instanceof Map
      ? v.has(x)
      : typeof v === "string"
        ? v.includes(text(x))
        : list(v).includes(x),
  );
  add(
    "isnumeric",
    1,
    (value) =>
      typeof value === "number" ||
      (typeof value === "string" &&
        /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()) &&
        Number.isFinite(Number(value))),
  );
  add(
    "log",
    1,
    (value) => {
      if (r.messages.length < 100) {
        const message = r.str(value);
        r.messages.push({
          log: true,
          name: r.feature?.name ?? "Script",
          line: r.at.line,
          column: r.at.column,
          message:
            message.length > 1024 ? message.slice(0, 1024) + "…" : message,
        });
      }
      return null;
    },
    true,
  );
  add("split", 2, (v, k) => bounded(text(v).split(text(k), 513)));
  function join(v, sep) {
    text(sep);
    const parts = list(v).map((x) => r.str(x));
    if (
      parts.reduce((n, p) => n + p.length, 0) +
        Math.max(0, parts.length - 1) * sep.length >
      8192
    )
      r.fail("String limit");
    return parts.join(sep);
  }
  add("join", 2, join);
  add("replace", 3, (s, k, v) => join(text(s).split(text(k)), v));
  add("keys", 1, (v) => [...dict(v).keys()]);
  add("values", 1, (v) => [...dict(v).values()]);
  add(
    "append",
    2,
    (v, x) => {
      if (list(v).length >= 512) r.fail("Collection limit");
      v.push(x);
      return null;
    },
    true,
  );
  add(
    "remove",
    2,
    (v, x) => {
      if (v instanceof Map) return v.delete(x);
      const i = list(v).indexOf(x);
      if (i >= 0) v.splice(i, 1);
      return i >= 0;
    },
    true,
  );
  add("sort", 1, (v) =>
    [...list(v)].sort((a, b) =>
      typeof a === "string" ? a.localeCompare(text(b)) : r.num(a) - r.num(b),
    ),
  );
  add("reverse", 1, (v) => [...list(v)].reverse());
  add("range", null, (...args) => {
    if (args.length < 1 || args.length > 3 || !args.every(Number.isSafeInteger))
      r.fail("Invalid range");
    const [a, b, step = 1] = args.length === 1 ? [0, args[0]] : args;
    if (!step) r.fail("Invalid step");
    const length = Math.max(0, Math.ceil((b - a) / step));
    if (length > 512) r.fail("Collection limit");
    r.tick(length);
    return Array.from({ length }, (_, i) => a + i * step);
  });
  return map;
}
