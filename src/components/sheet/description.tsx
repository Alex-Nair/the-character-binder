import { Fragment } from "react";

// Render a small set of delimiters as React elements. Never interpret arbitrary HTML.
export function Description({ text }: { text: string }) {
  return (
    <div className="mt-3 whitespace-pre-wrap wrap-anywhere">
      {text.split(/(<hr>|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g).map((part, i) => {
        if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>;
        if (part === "<hr>")
          return <hr key={i} className="mx-auto my-2 w-3/4 border-white/30" />;
        return part.startsWith("**") ? (
          <strong key={i}>{part.slice(2, -2)}</strong>
        ) : (
          <em key={i}>{part.slice(1, -1)}</em>
        );
      })}
    </div>
  );
}
