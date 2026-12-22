export class Fault extends Error {
  constructor(message, at) {
    super(message);
    this.line = at?.line ?? 1;
    this.column = at?.column ?? 1;
  }
}
export function lex(source) {
  if (source.length > 32768 || Buffer.byteLength(source) > 32768)
    throw new Fault("Source exceeds 32 KiB");
  const pattern =
    /[ \t\r]+|\n|#[^\n]*|[A-Za-z_]\w*|\d+[dD]\d+|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|"(?:\\[^\n]|[^"\\\n])*"|'(?:\\[^\n]|[^'\\\n])*'|\*\*=?|[+\-*/%!=<>]=|\+\+|--|[+\-*/%=<>()[\]{},.:?;]/y;
  const tokens = [];
  let line = 1,
    start = 0;
  for (let i = 0; i < source.length;) {
    pattern.lastIndex = i;
    const text = pattern.exec(source)?.[0];
    const at = { line, column: i - start + 1 };
    if (!text) throw new Fault("Unexpected character or unfinished string", at);
    i += text.length;
    if (text === "\n") {
      line++;
      start = i;
    } else if (!/^[\s#]/.test(text)) tokens.push({ ...at, text });
    if (tokens.length > 6000) throw new Fault("Token limit", at);
  }
  tokens.push({ text: "<end>", line, column: source.length - start + 1 });
  return tokens;
}

