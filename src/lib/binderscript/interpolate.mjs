import { parse } from "./parser.mjs";
import { Fault } from "./lexer.mjs";
import { diagnostic } from "./execute.mjs";
// Match braces outside strings, including dictionary literals.
function endOf(source, start) {
  let depth = 1,
    quote = "";
  for (let i = start; i < source.length; i++) {
    const c = source[i];
    if (c === "\n" || c === "\r") return -1;
    if (quote) {
      if (c === "\\") {
        if (source[i + 1] === "\n" || source[i + 1] === "\r") return -1;
        i++;
      }
      else if (c === quote) quote = "";
    } else if (c === "'" || c === '"') quote = c;
    else if (c === "{") depth++;
    else if (c === "}" && !--depth) return i;
  }
  return -1;
}
export function interpolate(r, input, errors) {
  r.inline = true;
  r.scopes = [new Map()];
  let output = 0;
  const outputLimit = 131072;
  const exhausted = () =>
    errors.length >= 50 || r.total > 60000 || output > outputLimit;
  function render(source, label) {
    if (exhausted()) return source;
    if (!source?.includes("{")) return source;
    let text = "",
      line = 1,
      start = 0;
    for (let i = 0; i < source.length;) {
      const c = source[i];
      if (c === "\n") {
        line++;
        start = i + 1;
      }
      if ((c === "{" || c === "}") && source[i + 1] === c) {
        text += c;
        i += 2;
        continue;
      }
      if (c !== "{") {
        text += c;
        i++;
        continue;
      }
      const end = endOf(source, i + 1);
      try {
        if (end < 0) throw new Fault("Expected } on the same line");
        r.steps = 0;
        const value = r.display(r.eval(parse(source.slice(i + 1, end), true)));
        output += value.length;
        if (output > outputLimit) throw new Fault("Interpolation output limit");
        text += value;
      } catch (e) {
        const d = diagnostic(label, e);
        errors.push({ ...d, line, column: i - start + d.column + 1 });
        if (exhausted()) return source;
        if (end < 0) return text + source.slice(i);
        text += source.slice(i, end + 1);
      }
      i = end + 1;
    }
    return text;
  }
  r.feature = null;
  const attributes = [...r.attrs.values()].map((a) => ({
    ...a,
    name: render(a.name, a.identifier + " · name"),
  }));
  const features = input.features.map((f) => {
    r.feature = f;
    return {
      ...f,
      hidden: r.visibility.get(f.id),
      subtitle: render(f.subtitle, f.name + " · subtitle"),
      description: render(f.description, f.name + " · description"),
    };
  });
  const events = (input.events ?? []).map(event => {
    r.feature = event;
    return {
      ...event,
      subtitle: render(event.subtitle, event.name + " · subtitle"),
      description: render(event.description, event.name + " · description"),
    };
  });
  return { attributes, features, events, errors };
}

