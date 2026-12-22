// Resolve only named BinderScript paths. Raw sheet objects never become script values.
export function installContext(r, input) {
  const {
    sheet,
    features,
    events = [],
    sections,
    categories,
    attributes,
  } = input;
  r.visibility = new Map(features.map((f) => [f.id, f.hidden]));
  const root = { kind: "sheet", row: sheet };
  function wrap(kind, row) {
    if (!row) r.fail("Missing " + kind);
    return { kind, row };
  }
  function resolve(n) {
    if (n.op === "id" && n.s === "sheet") return root;
    if (n.op === "id" && n.s === "this") return wrap("feature", r.feature);
    if (n.op === "call" && n.base.op === "field") {
      const scope = resolve(n.base.base);
      const key = n.base.key;
      const kind =
        key === "getCategory"
          ? "category"
          : key === "getSection"
            ? "section"
            : key === "getFeature"
              ? "feature"
              : null;
      if (!kind || n.args.length !== 1) r.fail("Invalid lookup");
      const name = r.eval(n.args[0]);
      return wrap(
        kind,
        members(scope, kind).find((v) => v.name === name),
      );
    }
    if (n.op === "field") {
      const { kind, row } = resolve(n.base);
      if (kind === "feature" && ["owner", "section"].includes(n.key))
        return wrap(
          "section",
          sections.find((s) => s.id === row.sectionId),
        );
      if (
        ["feature", "section"].includes(kind) &&
        ["owner", "category"].includes(n.key)
      ) {
        const section =
          kind === "feature"
            ? sections.find((s) => s.id === row.sectionId)
            : row;
        return wrap(
          "category",
          categories.find((c) => c.id === section?.categoryId),
        );
      }
    }
    r.fail("Unknown sheet path");
  }
  function members(scope, what) {
    r.tick(
      categories.length +
        sections.length +
        features.length +
        events.length +
        attributes.length,
    );
    const { kind, row } = scope;
    if (kind === "feature") r.fail("Expected a container");
    if (what === "category") return kind === "sheet" ? categories : [];
    const groups = sections.filter(
      (s) =>
        kind === "sheet" ||
        (kind === "category" ? s.categoryId === row.id : s.id === row.id),
    );
    if (what === "section") return kind === "section" ? [] : groups;
    const ids = new Set(groups.map((g) => g.id));
    const items =
      what === "feature"
        ? features
        : what === "event"
          ? events
          : what === "element"
            ? [...features, ...attributes, ...events]
            : attributes.filter(
                (a) =>
                  what === "attribute" || a.stat === (what === "statistic"),
              );
    return items.filter((i) => ids.has(i.sectionId));
  }
  function inspect(scope, key, args) {
    const match =
      /^(count|has)(Category|Categories|Section|Feature|Event|Attribute|Statistic|Variable|Element)s?$/.exec(
        key,
      );
    if (!match || args.length > 1 || (match[1] === "has" && !args.length))
      r.fail("Unknown inspection or incorrect arguments");
    const what =
      match[2] === "Categories" ? "category" : match[2].toLowerCase();
    const items = members(scope, what);
    if (!args.length) return items.length;
    const matches = (item) => item.name === args[0] || item.identifier === args[0];
    if (match[1] === "has") return items.some(matches);
    let count = 0;
    for (const item of items) if (matches(item)) count++;
    return count;
  }
  for (const noun of [
    "Category",
    "Section",
    "Feature",
    "Event",
    "Attribute",
    "Statistic",
    "Variable",
    "Element",
  ]) {
    for (const key of [
      "has" + noun,
      "count" + (noun === "Category" ? "Categories" : noun + "s"),
    ])
      r.builtins.set(key, (...args) => inspect(root, key, args));
  }
  r.context = {
    method(n, args) {
      return inspect(resolve(n.base), n.key, args);
    },
    property(n) {
      const { kind, row } = resolve(n.base);
      const key = n.key;
      const visible = kind === "feature" && key === "hidden";
      return {
        get() {
          if (visible)
            return row === r.feature && !("activationState" in row)
              ? row.hidden
              : r.visibility.get(row.id);
          if (key === "name") return row.name;
          if (kind === "sheet" && ["system", "isBlueprint"].includes(key))
            return row[key];
          if (kind === "feature") {
            if (key === "enabled")
              return ["ENABLED", "ALWAYS ENABLED"].includes(
                row.activationState,
              );
            if (key === "order") return row.executionOrder;
            if (["description", "subtitle"].includes(key)) return row[key];
          }
          r.fail("Unknown property: " + key);
        },
        set(value) {
          if (r.event || !visible) r.fail("Read-only sheet property");
          r.visibility.set(row.id, r.bool(value));
        },
      };
    },
  };
}
