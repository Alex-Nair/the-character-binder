# BinderScript

Run `pnpm test:binderscript` from the project root. Tests use synthetic inputs and an in-memory SQLite database.

## A first sheet

Create a statistic called Health with identifier `health` and a maximum. Create a variable called Strength with identifier `strength`. Put this in a hidden, always enabled feature with execution order -100.

```
strength = 16
health.max = 50 + strength
function modifier(score) {
  return floor((score - 10) / 2)
}
global var status = health > 0 ? "Ready" : "Unconscious"
```

A later equipped feature can apply a bonus.

```
if (this.section.name == "Equipped") {
  strength += 2
}
global var bonus = modifier(strength)
```

Use `{global.status} · Bonus {global.bonus}` in a feature subtitle. Earlier calculations don't run again within a pass. Move the maximum calculation after the equipment if it should include bonuses.

## Rules

- Enabled features run in ascending execution order, then name and ID. Hidden entries still participate. Display order has no effect.
- Statistics start with their saved value. Variables and maximums start at zero. Bare reads use value. Bare assignments target a statistic's maximum or a variable's value. Thus `health += 5` increments the maximum while `health = health + 5` sets it to current health plus five. Statistic values are player-controlled.
- Properties include `.name` (identifier), `.value`, `.max`, `.hasMax` and `.hidden`. Setting hidden affects this calculation only. Set `this.hidden` or `this.section.getFeature("Wings").hidden` for features.
- Case matters. Use a newline or semicolon between statements, braces for blocks, # for comments and semicolons in for headers. Declare variables with `var x = ...` and exports with `global var x = ...`. Read exports via `global.x`. Functions and top-level variables are shared in execution order. Avoid keywords and built-in names as identifiers.
- Use if/elseif/else, switch/case/default with break, while, do/while, for, foreach, continue and return. `foreach (var item, items)` iterates list values or dictionary keys. `foreach (var key, var value, dictionary)` supplies both. Lists start at index zero and accept negative indices. Dictionary keys are strings.
- Numbers, strings, true, false, null, lists and dictionaries are supported. Conditions require booleans. Use and/or/not, comparisons, arithmetic, **, compound assignment, ++ and --, and ternaries. Attribute values must be finite numbers.
- Built-ins include abs, floor, ceil, round, sqrt, min, max, pow, clamp, sum, average, string, number, boolean, type, lower, upper, trim, length, contains, split, join, replace, keys, values, append, remove, sort, reverse and range. Sort and reverse return copies.
- Statistic and variable names, feature subtitles and descriptions support single-line expressions in braces. Double braces escape literal braces. Exports, attributes, read-only inspection and pure built-ins work here. Assignments, user functions and mutating built-ins are unavailable. Unresolved expressions stay visible. Editing uses source text.
- Sheet inspection uses original names and counts hidden and disabled items. Use `sheet.name`, `sheet.system`, `sheet.isBlueprint`, `this.name`, `this.order`, `this.enabled`, `this.section`, `this.category`, `sheet.getCategory("Gear").getSection("Equipped")`. Lookups select the first match. On containers use countSections(), countFeatures(), countVariables(), countStatistics(), countAttributes(), countElements(), hasFeature("Ring") and corresponding has/count forms. Elements include statistics, variables and features. Bare inspection calls use sheet scope.
- Each failed feature rolls back. The next feature runs unless the sheet budget is exhausted. Automatic database clamps require an error-free write and an explicitly assigned maximum. Interpolation runs after clamping.

## Limits

200 iterations per loop, 12 nested calls, 48 parser nesting levels, 512 collection entries, 8192 characters per computed string, 32 KiB per feature, 128 KiB combined source, 8000 weighted steps per feature and 60000 per sheet. Up to 50 diagnostics. A sheet worker has a one-second timeout, 32 MiB old generation and 4 MiB young generation limits. At most four workers per process, 1 MiB input each. Worker failure returns a sheet-level error. Worker threads share a process and are not an OS security boundary.
