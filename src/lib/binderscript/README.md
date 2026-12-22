# BinderScript

### Collections and text

```
var gear = ["bow", "rope"]
var prices = {"bow": 25, "rope": 1}
var equipped = "bow" in gear
var affordable = "rope" in prices.keys() and prices["rope"] < 5
var items = length(gear)
var entries = length(prices)
var letters = length("A🎲")
```

All three lengths above are 2. Text length counts Unicode code points.
`in` requires a list on the right and uses the same equality as list
`contains`, with no type conversion. It has comparison precedence.
`prices.keys()` and `keys(prices)` return a fresh list of unique string keys
in insertion order. Updating a key preserves its position.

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
- Built-ins include abs, floor, ceil, round, sqrt, min, max, pow, clamp, sum, average, string, number, int, boolean, type, lower, upper, trim, length, contains, split, join, replace, keys, values, append, remove, sort, reverse and range. Sort and reverse return copies.
- `int(x)` rounds numbers and numeric text to the nearest integer, with ties toward positive infinity. For example, `int("6.3")` returns 6, `int("8.7")` returns 9 and `int(-2.5)` returns -2. Strings use the same conversion as `number()` before rounding.
- Statistic and variable names, feature subtitles and descriptions support single-line expressions in braces. Double braces escape literal braces. Exports, attributes, read-only inspection and pure built-ins work here. Assignments, user functions and mutating built-ins are unavailable. Unresolved expressions stay visible. Editing uses source text.
- Sheet inspection uses original names and counts hidden and disabled items. Use `sheet.name`, `sheet.system`, `sheet.isBlueprint`, `this.name`, `this.order`, `this.enabled`, `this.section`, `this.category`, `sheet.getCategory("Gear").getSection("Equipped")`. Lookups select the first match. On containers use countSections(), countFeatures(), countVariables(), countStatistics(), countAttributes(), countElements(), hasFeature("Ring") and corresponding has/count forms. Elements include statistics, variables and features. Bare inspection calls use sheet scope.
- Each failed feature rolls back. The next feature runs unless the sheet budget is exhausted. Automatic database clamps require an error-free write and an explicitly assigned maximum. Interpolation runs after clamping.

## Limits

200 iterations per loop, 12 nested calls, 48 parser nesting levels, 512 collection entries, 8192 characters per computed string, 32 KiB per feature, 128 KiB combined source, 8000 weighted steps per feature and 60000 per sheet. Up to 50 diagnostics. A sheet worker has a one-second timeout, 32 MiB old generation and 4 MiB young generation limits. At most four workers per process, 1 MiB input each. Worker failure returns a sheet-level error. Worker threads share a process and are not an OS security boundary.

## Events

Only writers and owners can execute a saved event. An event runs once with the calculated attributes of the current sheet. It has its own locals and functions. It can read variables and maximums but can only persist changes to statistic values. Both `health -= amount` and `health.value -= amount` change current health. Successful execution recalculates the sheet. Errors roll back the transaction.

Declare up to 32 named parameters at the top of the script, one per line. Lists contain up to 512 strings. Dictionary parameters are unsupported. Parameter names must not shadow attributes or built-ins.

```
param damageRoll: string
param armour: number
param critical: boolean
param targets: list

var amount = roll(damageRoll)
if (critical) { amount *= 2 }
if (contains(targets, sheet.name)) {
    health -= max(0, amount - armour)
}
```

Use random(1, 6) for an inclusive integer or uniform(0, 1) for a fractional sample. Both roll(2d6 + 2) and roll("4d6 + 2d4 + (3d6 + 3) / 2") work. Dice strings are arithmetic only. At most 200 dice per execution, with 1 to 1,000,000 sides each. Random functions are event-only. Event descriptions and subtitles use ordinary read-only sheet interpolation, without access to runtime parameters.

Descriptions support *italic*, **bold** and a literal `<hr>` divider. Press Tab to indent the script or description by four spaces. Press Escape then Tab to leave the text area.

### Strings and debugging

Strings and lists accept slices with an exclusive end. Negative positions
count from the end. String positions count Unicode code points.

```text
var phrase = "this is a test"
var words = split(phrase, " ")
log(phrase[4:-1])
log(join(words[:2], ","))
log(isnumeric("-1.25"))
```

`isnumeric` accepts finite numbers and trimmed decimal strings, including
signed values and exponent notation. Use `log` in feature or event code,
outside inline expressions. Messages survive rollback. Keep output short
as only the first 100 messages are logged and long entries are truncated.
