import { lex, Fault } from "./lexer.mjs";
const levels = ["or", "and", "== !=", "< <= > >= in", "+ -", "* / %", "**"].map(
  (s) => s.split(" "),
);
export const reserved =
  "true false null var global this sheet if else elseif switch case default for do while foreach break continue return function and or not".split(
    " ",
  );
export function parse(source, inline = false) {
  const tokens = lex(source);
  let i = 0,
    depth = 0;
  const peek = () => tokens[i].text;
  function fail(message) {
    throw new Fault(message, tokens[i]);
  }
  function next() {
    if (peek() === "<end>") fail("Unexpected end");
    return tokens[i++].text;
  }
  function take(s) {
    if (peek() === s) {
      next();
      return true;
    }
    return false;
  }
  function need(s) {
    if (!take(s)) fail("Expected " + s);
  }
  function name() {
    if (!/^[A-Za-z_]/.test(peek()) || reserved.includes(peek()))
      fail("Expected an identifier");
    return next();
  }
  function nested(fn) {
    if (++depth > 48) fail("Nesting limit");
    const result = fn();
    depth--;
    return result;
  }
  function list(close, fn) {
    const out = [];
    if (!take(close)) {
      do {
        out.push(fn());
      } while (take(","));
      need(close);
    }
    return out;
  }
  function expr(min = 0) {
    return nested(() => {
      const at = tokens[i],
        s = next();
      let node;
      if (s === "(") {
        node = expr();
        need(")");
      } else if (["-", "+", "not"].includes(s))
        node = { op: "unary", s, arg: expr(7), at };
      else if (s === "[")
        node = { op: "list", args: list("]", () => expr()), at };
      else if (s === "{")
        node = {
          op: "dict",
          args: list("}", () => {
            const key = expr();
            need(":");
            return [key, expr()];
          }),
          at,
        };
      else if (/^['"]/.test(s))
        node = {
          op: "literal",
          value: s
            .slice(1, -1)
            .replace(/\\(.)/g, (_, v) =>
              v === "n" ? "\n" : v === "t" ? "\t" : v,
            ),
          at,
        };
      else if (/^\d+[dD]\d+$/.test(s)) node = { op: "dice", s, at };
      else if (/^[.\d]/.test(s) && s !== ".")
        node = { op: "literal", value: Number(s), at };
      else if (["true", "false", "null"].includes(s))
        node = { op: "literal", value: s === "null" ? null : s === "true", at };
      else if (
        /^[A-Za-z_]/.test(s) &&
        (!reserved.includes(s) || ["global", "sheet", "this"].includes(s))
      )
        node = { op: "id", s, at };
      else throw new Fault("Expected expression", at);
      while (true) {
        const op = peek();
        if (take(".")) node = { op: "field", base: node, key: name(), at };
        else if (take("[")) {
          const start = peek() === ":" ? null : expr();
          if (take(":")) {
            const end = peek() === "]" ? null : expr();
            node = { op: "slice", base: node, start, end, at };
          } else node = { op: "index", base: node, key: start, at };
          need("]");
        } else if (take("("))
          node = { op: "call", base: node, args: list(")", () => expr()), at };
        else if (min === 0 && take("?")) {
          const yes = expr();
          need(":");
          node = { op: "ternary", test: node, yes, no: expr(), at };
        } else {
          const level = levels.findIndex((l) => l.includes(op)) + 1;
          if (!level || level < min) break;
          next();
          node = {
            op: "binary",
            s: op,
            left: node,
            right: expr(level + (op === "**" ? 0 : 1)),
            at,
          };
        }
      }
      return node;
    });
  }
  function simple() {
    const at = tokens[i];
    const global = take("global");
    if (take("var")) {
      const key = name();
      need("=");
      return { op: "var", global, key, value: expr(), at };
    }
    if (global) i--;
    const target = expr();
    if (
      ["=", "+=", "-=", "*=", "/=", "%=", "**=", "++", "--"].includes(peek())
    ) {
      const s = next();
      return {
        op: "assign",
        target,
        s,
        value: ["++", "--"].includes(s)
          ? { op: "literal", value: 1, at }
          : expr(),
        at,
      };
    }
    return { op: "eval", target, at };
  }
  function body(stop) {
    const lines = [];
    while (!stop.includes(peek())) {
      if (take(";")) continue;
      lines.push(nested(statement));
    }
    return lines;
  }
  function block() {
    need("{");
    const b = body(["}"]);
    need("}");
    return b;
  }
  function condition() {
    need("(");
    const t = expr();
    need(")");
    return t;
  }
  function statement() {
    const at = tokens[i],
      op = peek();
    if (take("function")) {
      const key = name();
      need("(");
      return { op, key, params: list(")", name), body: block(), at };
    }
    if (take("if") || take("elseif")) {
      const test = condition(),
        yes = block();
      const no = take("else")
        ? peek() === "if"
          ? [nested(statement)]
          : block()
        : peek() === "elseif"
          ? [nested(statement)]
          : [];
      return { op: "if", test, yes, no, at };
    }
    if (take("while")) return { op, test: condition(), body: block(), at };
    if (take("for")) {
      need("(");
      const init = simple();
      need(";");
      const test = expr();
      need(";");
      const step = simple();
      need(")");
      return { op, init, test, step, body: block(), at };
    }
    if (take("foreach")) {
      need("(");
      need("var");
      const key = name();
      need(",");
      let second;
      if (take("var")) {
        second = name();
        need(",");
      }
      const items = expr();
      need(")");
      return { op, key, second, items, body: block(), at };
    }
    if (take("switch")) {
      const test = condition();
      need("{");
      const cases = [];
      while (!take("}")) {
        const match = take("case") ? expr() : (need("default"), null);
        need(":");
        cases.push({ match, body: body(["case", "default", "}"]) });
      }
      return { op, test, cases, at };
    }
    let node;
    if (take("do")) {
      const b = block();
      need("while");
      node = { op, body: b, test: condition(), at };
    } else if (take("return") || take("break") || take("continue"))
      node = {
        op,
        at,
        value:
          op === "return" &&
          tokens[i].line === at.line &&
          ![";", "}", "<end>"].includes(peek())
            ? expr()
            : null,
      };
    else node = simple();
    if (
      !take(";") &&
      !["}", "<end>"].includes(peek()) &&
      tokens[i].line === tokens[i - 1].line
    )
      fail("Expected newline or semicolon");
    return node;
  }
  const result = inline ? expr() : body(["<end>"]);
  if (peek() !== "<end>") fail("Expected one expression");
  return result;
}
