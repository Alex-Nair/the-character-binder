export function parameters(source) {
  const params = [],
    names = new Set();
  const lines = source.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].split("#")[0].trim();
    if (!line) continue;
    if (!/^param\b/.test(line)) break;
    const match =
      /^param\s+([a-zA-Z_]\w*)\s*:\s*(string|number|boolean|list)\s*;?$/.exec(
        line,
      );
    if (!match || names.has(match[1]) || params.length >= 32)
      return {
        params: [],
        body: "",
        error:
          "Line " +
          (i + 1) +
          ": Expected a unique parameter of type string, number, boolean or list (maximum 32).",
      };
    const [, name, type] = match;
    names.add(name);
    params.push({ name, type, line: i + 1 });
    lines[i] = "";
  }
  return { params, body: lines.join("\n") };
}
