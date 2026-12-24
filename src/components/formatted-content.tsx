import { Fragment } from "react";

function inline(text: string) {
  return text.split(/(\[[^\]\n]+\]\([^\s)]+\)|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g).map((part, i) => {
    if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>;
    if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("*")) return <em key={i}>{part.slice(1, -1)}</em>;

    const separator = part.indexOf("](");
    const href = part.slice(separator + 2, -1);
    if (!/^(?:https?:\/\/|mailto:|\/(?!\/)|#|\.\.?\/)/i.test(href)) return part;
    return (
      <a key={i} href={href} className="text-primary underline underline-offset-4 hover:brightness-125">
        {part.slice(1, separator)}
      </a>
    );
  });
}

export function FormattedContent({ text }: { text: string }) {
  // Separate fenced blocks first so operators and string escapes stay literal.
  const blocks = text.replace(/\r\n?/g, "\n").split(/^[ \t]*```[ \t]*\n([\s\S]*?)^[ \t]*```[ \t]*$/gm);
  return (
    <div className="min-w-0 space-y-4 text-base leading-relaxed">
      {blocks.map((block, i) =>
        i % 2 ? (
          <pre key={i} className="overflow-x-auto rounded-lg border bg-slate-950/75 p-4 text-sm text-cyan-100">
            <code>{block.replace(/\n$/, "")}</code>
          </pre>
        ) : (
          block.replace(/\\p/g, "\n\n").trim().split(/\n[ \t]*\n+/).map((paragraph, j) =>
            paragraph && (
              <p key={i + "-" + j} className="whitespace-pre-wrap wrap-anywhere">
                {inline(paragraph)}
              </p>
            ),
          )
        ),
      )}
    </div>
  );
}
