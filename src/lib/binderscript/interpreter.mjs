import { builtins } from "./builtins.mjs";
import { Fault } from "./lexer.mjs";
import { parse } from "./parser.mjs";
export class Runtime {
  constructor(attributes = []) {
    this.messages = [];
    this.builtins = builtins(this);
    this.attrs = new Map(
      attributes.map((a) => [
        a.identifier,
        { ...a, max: 0, value: a.stat ? a.value : 0 },
      ]),
    );
    this.scopes = [new Map()];
    this.globals = new Map();
    this.functions = new Map();
    this.total = 0;
    this.depth = 0;
    this.steps = 0;
  }
  fail(m) {
    throw new Fault(m, this.at);
  }
  tick(n = 1) {
    this.steps += n;
    this.total += n;
    if (this.total > 60000 || this.steps > 8000) this.fail("Instruction limit");
  }
  check(v) {
    if (typeof v === "number" && !Number.isFinite(v))
      this.fail("Non-finite number");
    if (typeof v === "string") {
      if (v.length > 8192) this.fail("String limit");
      this.tick(Math.ceil(v.length / 32));
    }
    return v;
  }
  num(v) {
    if (typeof v !== "number") this.fail("Expected a number");
    return this.check(v);
  }
  bool(v) {
    if (typeof v !== "boolean") this.fail("Expected a boolean");
    return v;
  }
  display(v) {
    return this.inline && typeof v === "number"
      ? String(Math.round(v))
      : this.str(v);
  }
  str(v) {
    if (typeof v === "object" && v !== null) this.fail("Expected a scalar");
    return String(v);
  }
  binary(s, a, b) {
    if (s === "in") {
      if (!Array.isArray(b)) this.fail("Expected a list after in");
      this.tick(b.length);
      return b.includes(a);
    }
    if (s === "==" || s === "!=") return (a === b) === (s === "==");
    if (s === "+" && (typeof a === "string" || typeof b === "string"))
      return this.check(this.display(a) + this.display(b));
    this.num(a);
    this.num(b);
    switch (s) {
      case "+":
        return a + b;
      case "-":
        return a - b;
      case "*":
        return a * b;
      case "/":
      case "%":
        if (!b) this.fail("Division by zero");
        return s === "/" ? a / b : a % b;
      case "**":
        return a ** b;
      case ">":
        return a > b;
      case "<":
        return a < b;
      case ">=":
        return a >= b;
      case "<=":
        return a <= b;
      default:
        this.fail("Invalid operator");
    }
  }
  entries(v) {
    if (v instanceof Map) return [...v];
    if (Array.isArray(v)) return v.map((x) => [x, x]);
    this.fail("Expected list or dictionary");
  }
  attributeKey(args) {
    if (args.length !== 1) this.fail("getIdentifier expects exactly one argument");
    const [key] = args;
    if (typeof key !== "string") this.fail("getIdentifier expects a string identifier");
    if (!this.attrs.has(key)) this.fail("Unknown attribute identifier: " + JSON.stringify(key));
    return key;
  }
  ref(n, writing = false) {
    // Resolve the key once, before the right-hand side, even for compound writes.
    // Only existing attribute keys reach the ordinary attribute reference path.
    const lookup = n.op === "field" ? n.base : n;
    if (lookup.op === "call" && lookup.base.op === "id" && lookup.base.s === "getIdentifier") {
      const key = this.attributeKey(lookup.args.map((arg) => this.eval(arg)));
      const base = { op: "id", s: key };
      return this.ref(n.op === "field" ? { ...n, base } : base, writing);
    }
    if (
      n.op === "field" &&
      this.context &&
      !(
        n.base.op === "id" &&
        (this.attrs.has(n.base.s) || n.base.s === "global")
      )
    ) {
      return this.context.property(n);
    }
    if (n.op === "index") {
      const v = this.eval(n.base),
        k = this.eval(n.key);
      if (typeof v === "string" && Number.isSafeInteger(k)) {
        const char = Array.from(v).at(k);
        if (char === undefined) this.fail("Invalid index");
        return {
          get: () => char,
          set: () => this.fail("Strings are immutable"),
        };
      }
      if (v instanceof Map && typeof k === "string") {
        return {
          get: () => (v.has(k) ? v.get(k) : this.fail("Missing key")),
          set: (x) => {
            if (v.size >= 512 && !v.has(k)) this.fail("Collection limit");
            v.set(k, x);
          },
        };
      }
      if (
        Array.isArray(v) &&
        Number.isInteger(k) &&
        k >= -v.length &&
        k < v.length
      ) {
        const i = k < 0 ? v.length + k : k;
        return {
          get: () => v[i],
          set: (x) => {
            v[i] = x;
          },
        };
      }
      this.fail("Invalid index");
    }
    if (n.op === "id" || (n.op === "field" && n.base.op === "id")) {
      const key = n.op === "id" ? n.s : n.base.s;
      const attr = this.attrs.get(key);
      if (attr) {
        const field =
          n.key ?? (writing && attr.stat && !this.event ? "max" : "value");
        if (!["name", "value", "max", "hidden", "hasMax"].includes(field))
          this.fail("Unknown attribute property");
        return {
          get: () => (field === "name" ? key : attr[field]),
          set: (v) => {
            if (this.event) {
              if (!attr.stat || field !== "value")
                this.fail("Events can only change statistic values");
              attr.value = this.num(v);
              attr.changed = true;
              return;
            }
            if (field === "hidden") {
              attr.hidden = this.bool(v);
              return;
            }
            if (field === "value" && attr.stat)
              this.fail("Statistic values are read-only");
            if (field === "max" && !attr.hasMax)
              this.fail("Attribute has no maximum");
            if (!["value", "max"].includes(field))
              this.fail("Read-only property");
            attr[field] = this.num(v);
            if (field === "max") attr.assignedMax = true;
          },
        };
      }
    }
    if (n.op === "id" || (n.op === "field" && n.base.s === "global")) {
      const k = n.op === "id" ? n.s : n.key;
      const scope =
        n.op === "id" ? this.scopes.findLast((m) => m.has(k)) : this.globals;
      if (scope?.has(k))
        return { get: () => scope.get(k), set: (v) => scope.set(k, v) };
    }
    this.fail("Unknown reference: " + (n.s ?? n.key ?? "target"));
  }
  eval(n) {
    this.at = n.at;
    this.tick();
    return this.check(this.expression(n));
  }
  expression(n) {
    switch (n.op) {
      case "slice": {
        const value = this.eval(n.base);
        const items = typeof value === "string" ? Array.from(value) : value;
        if (!Array.isArray(items)) this.fail("Expected text or a list");
        const bound = (node) => {
          if (!node) return undefined;
          const index = this.eval(node);
          if (!Number.isSafeInteger(index))
            this.fail("Slice indices must be integers");
          return index;
        };
        this.tick(Math.ceil(items.length / 32));
        const sliced = items.slice(bound(n.start), bound(n.end));
        return typeof value === "string" ? sliced.join("") : sliced;
      }
      case "list":
      case "dict": {
        if (n.args.length > 512) this.fail("Collection limit");
        if (n.op === "list") return n.args.map((a) => this.eval(a));
        const m = new Map();
        for (const [k, v] of n.args) {
          const key = this.eval(k);
          if (typeof key !== "string") this.fail("Expected string key");
          m.set(key, this.eval(v));
        }
        return m;
      }
      case "call":
        return this.call(n);
      case "literal":
        return n.value;
      case "unary": {
        const v = this.eval(n.arg);
        return n.s === "not"
          ? !this.bool(v)
          : this.num(v) * (n.s === "-" ? -1 : 1);
      }
      case "binary": {
        const a = this.eval(n.left);
        if (n.s === "and") return this.bool(a) && this.bool(this.eval(n.right));
        if (n.s === "or") return this.bool(a) || this.bool(this.eval(n.right));
        return this.binary(n.s, a, this.eval(n.right));
      }
      case "ternary":
        return this.eval(this.bool(this.eval(n.test)) ? n.yes : n.no);
      default:
        return this.ref(n).get();
    }
  }
  line(n) {
    this.at = n.at;
    this.tick();
    if (n.op === "assign") {
      const target = this.ref(n.target, true);
      const value =
        n.s === "="
          ? this.eval(n.value)
          : this.binary(n.s.slice(0, -1), target.get(), this.eval(n.value));
      target.set(this.check(value));
      return;
    }
    if (n.op === "eval") {
      this.eval(n.target);
      return;
    }
    switch (n.op) {
      case "var":
        this.declare(
          n.key,
          this.eval(n.value),
          n.global ? this.globals : undefined,
        );
        return;
      case "function":
        if (
          this.scopes.length !== 1 ||
          this.functions.has(n.key) ||
          this.attrs.has(n.key) ||
          this.scopes[0].has(n.key) ||
          this.builtins?.has(n.key)
        )
          this.fail("Invalid function declaration");
        this.functions.set(n.key, n);
        return;
      case "if":
        return this.block(this.bool(this.eval(n.test)) ? n.yes : n.no);
      case "return":
      case "continue":
      case "break":
        return { signal: n.op, value: n.value ? this.eval(n.value) : null };
      case "switch": {
        const value = this.eval(n.test);
        let k = n.cases.findIndex(
          (c) => c.match && this.eval(c.match) === value,
        );
        if (k < 0) k = n.cases.findIndex((c) => !c.match);
        for (; k >= 0 && k < n.cases.length; k++) {
          const signal = this.block(n.cases[k].body);
          if (signal) return signal.signal === "break" ? undefined : signal;
        }
        return;
      }
      default:
        return this.loop(n);
    }
  }
  declare(k, v, scope = this.scopes.at(-1)) {
    if (
      scope.has(k) ||
      this.attrs.has(k) ||
      this.functions.has(k) ||
      this.builtins?.has(k)
    )
      this.fail("Name already declared: " + k);
    scope.set(k, v);
  }
  block(lines, local = true) {
    if (local) this.scopes.push(new Map());
    try {
      for (const line of lines) {
        const signal = this.line(line);
        if (signal) return signal;
      }
    } finally {
      if (local) this.scopes.pop();
    }
  }
  loop(n) {
    this.scopes.push(new Map());
    try {
      if (n.init) this.line(n.init);
      const items = n.items ? this.entries(this.eval(n.items)) : null;
      let i = 0;
      while (
        items
          ? i < items.length
          : (n.op === "do" && i === 0) || this.bool(this.eval(n.test))
      ) {
        if (i >= 200) this.fail("Loop limit");
        if (items) {
          const [key, value] = items[i];
          if (!i) {
            this.declare(n.key, key);
            if (n.second) this.declare(n.second, value);
          }
          this.scopes.at(-1).set(n.key, key);
          if (n.second) this.scopes.at(-1).set(n.second, value);
        }
        i++;
        const signal = this.block(n.body);
        if (signal?.signal === "return") return signal;
        if (signal?.signal === "break") break;
        if (n.step) this.line(n.step);
      }
    } finally {
      this.scopes.pop();
    }
  }
  call(n) {
    if (n.base.op === "field" && n.base.key === "keys") {
      if (n.args.length) this.fail("Wrong argument count: keys");
      return this.builtins.get("keys")(this.eval(n.base.base));
    }
    if (n.base.op === "field" && this.context)
      return this.context.method(
        n.base,
        n.args.map((a) => this.eval(a)),
      );
    const key = n.base.s;
    if (
      this.event &&
      key === "roll" &&
      n.args.length === 1 &&
      containsDice(n.args[0])
    )
      return this.roll(n.args[0]);
    if (n.base.op === "id" && this.builtins.has(key))
      return this.builtins.get(key)(...n.args.map((a) => this.eval(a)));
    const fn = this.functions.get(key);
    if (n.base.op !== "id" || !fn || this.inline)
      this.fail("Unknown or unavailable function");
    if (n.args.length !== fn.params.length)
      this.fail("Incorrect argument count");
    if (this.depth >= 12) this.fail("Recursion limit");
    const args = n.args.map((a) => this.eval(a));
    const outer = this.scopes;
    this.depth++;
    this.scopes = [outer[0], new Map()];
    try {
      fn.params.forEach((p, i) => this.declare(p, args[i]));
      const signal = this.block(fn.body, false);
      if (signal && signal.signal !== "return")
        this.fail("Unexpected loop control");
      return signal?.value ?? null;
    } finally {
      this.scopes = outer;
      this.depth--;
    }
  }
  // Cache only syntax within this calculation. Always evaluate against live state.
  syntax(source, inline = false) {
    if (source.length > 512) return parse(source, inline);
    const cache = inline ? (this.expressions ??= new Map()) : (this.scripts ??= new Map());
    if (cache.has(source)) return cache.get(source);
    const tree = parse(source, inline);
    if (cache.size >= 32) cache.delete(cache.keys().next().value);
    cache.set(source, tree);
    return tree;
  }
  run(source) {
    this.steps = 0;
    if (this.block(this.syntax(source), false))
      this.fail("Unexpected control statement");
  }
}

function containsDice(node) {
  return (
    node.op === "dice" ||
    (node.op === "binary" &&
      (containsDice(node.left) || containsDice(node.right))) ||
    (node.op === "unary" && containsDice(node.arg))
  );
}
