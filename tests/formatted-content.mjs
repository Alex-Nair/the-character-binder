import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FormattedContent } from "../src/components/formatted-content.tsx";

const render = text => renderToStaticMarkup(React.createElement(FormattedContent, { text }));

test("answers render emphasis, links, line breaks and both paragraph markers", () => {
  const html = render("*one*\n**two**\\p[Three](/help)\n\nFour");
  assert.match(html, /<em>one<\/em>\n<strong>two<\/strong>/);
  assert.match(html, /href="\/help"/);
  assert.equal(html.match(/<p /g).length, 3);
});

test("code preserves indentation and avoids prose formatting", () => {
  const html = render("Before\n```\n  log('*test*\\p')\n\nx *= 2\n```\nAfter");
  assert.ok(html.includes("  log("));
  assert.ok(html.includes("*test*\\p"));
  assert.ok(html.includes("\n\nx *= 2</code>"));
  assert.doesNotMatch(render("[bad](javascript:example) <script>"), /href=|<script>/);
});
