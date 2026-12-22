import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Description } from "../../src/components/sheet/description.tsx";
import { EventInputs } from "../../src/components/sheet/event-inputs.tsx";
import { SectionCard } from "../../src/components/sheet/cards.tsx";

test("descriptions escape HTML and support only the requested formats", () => {
  const html = renderToStaticMarkup(
    React.createElement(Description, {
      text: "*a* **b** <hr> <script>ignored</script>",
    }),
  );
  assert.match(html, /<em>a<\/em> <strong>b<\/strong> <hr/);
  assert(!html.includes("<script>"));
});
test("event input types", () => {
  const html = renderToStaticMarkup(
    React.createElement(EventInputs, {
      source:
        "param s: string\nparam n: number\nparam b: boolean\nparam l: list",
    }),
  );
  for (const label of ["param.s", "param.n", "param.b", "Add item"])
    assert(html.includes(label));
});
test("event cards follow features and have a writer-only button", () => {
  const row = {
    id: 1,
    sectionId: 1,
    name: "Action",
    colour: "White",
    icon: "",
    displayDescription: "**hello**",
  };
  const section = { ...row, name: "Section" };
  function render(role, features) {
    return renderToStaticMarkup(
      React.createElement(SectionCard, {
        section,
        data: {
          role,
          Statistic: [],
          Variable: [],
          Event: [row],
          Feature: features,
        },
      }),
    );
  }
  const read = render("READER", []);
  assert(!read.includes("Execute"));
  assert(!read.includes("<hr"));
  const write = render("WRITER", [
    { ...row, name: "First", activationState: "ENABLED" },
  ]);
  assert(write.includes("Execute"));
  assert.equal(write.match(/<hr/g).length, 1);
  assert(write.indexOf("First") < write.indexOf("Action"));
});
