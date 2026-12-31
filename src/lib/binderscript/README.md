# BinderScript

[Operators](#operators-and-punctuation) · [Statements](#statements) · [Attributes](#attribute-reference) · [Sheet inspection](#sheet-paths-and-methods) · [Functions](#built-in-function-index) · [Events](#events) · [Limits](#limits)

## Collections and text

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

Run `pnpm test:binderscript` from the project root. Tests use synthetic inputs and disposable local PostgreSQL for persistence tests.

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

## Execution and scope

| Context | Starts with | Can change |
| --- | --- | --- |
| Feature | Saved statistic values, zero variable values and zero maxima at the start of a pass | Variable values, configured maxima, attribute and feature visibility, script state |
| Event | Calculated sheet, fresh locals, event parameters | Statistic values and its own script state |
| Inline expression | Final calculated sheet and exported globals | Nothing |

Features run in ascending execution order, then English name order ignoring case and accents, then ID. Display order has no effect. Only `ENABLED` and `ALWAYS ENABLED` run. `DISABLED` and `ALWAYS DISABLED` skip the code. Hidden features still run. Each successful feature passes state to the next. Earlier formulas do not automatically rerun when a later feature changes their inputs.

After the pass, statistics with maxima are clamped to `min(maximum, max(0, value))`. A negative maximum therefore wins. Variables are not clamped. Automatic database clamping on character edits needs an error-free calculation and an explicitly assigned maximum. A failed feature rolls back its changes, including declarations and collection mutations. Its logs remain. Later features can still run within the remaining budget.

## Values and names

| Form | Meaning |
| --- | --- |
| `12`, `-3.5`, `.25`, `2e-3` | Finite numbers. Arithmetic preserves fractions. |
| `"hello"`, `'hello'` | Single-line strings. `\n` and `\t` insert newline and tab. A backslash before another character quotes it, including quotes and backslashes. |
| `true`, `false` | Booleans. Conditions require an actual boolean. |
| `null` | Empty scalar, also the default function result. |
| `[1, "two", false]` | Ordered, mutable list. |
| `{"key": 1, "other": [2]}` | Mutable dictionary. Keys must evaluate to strings. A repeated key replaces its value. |
| `var localName = expression` | Declare in the current scope. An initializer is required. |
| `global var bonus = 3` | Declare an export. Read or update it with `global.bonus`. |

Names are case-sensitive. Script names match `[A-Za-z_][A-Za-z0-9_]*`. Sheet identifiers match `[a-z_][a-z0-9_]*` and must be unique across statistics and variables. The sheet defines the actual attribute names. Examples such as `health` are user-defined. There are no predefined numeric constants.

Reserved words are `true false null var global this sheet if else elseif switch case default for do while foreach break continue return function and or not`. The event header also recognises `param`. Avoid builtin names. Declarations cannot reuse an attribute, registered function, builtin or a name already in that scope.

Top-level locals and functions survive into later features in the same pass. Blocks have local scope. Function calls see their parameters, local variables and the top-level scope, without access to the caller's locals. Collections are shared by reference. Assigning a list to another name does not copy it. Use `items[:]` for a shallow copy.

## Operators and punctuation

Expression precedence runs from highest to lowest. Parentheses override it.

| Syntax | Behaviour |
| --- | --- |
| `x.field`, `f(args)`, `x[i]`, `x[a:b]` | Named property, call, indexing, slicing |
| `**` | Power, right-associative. `2 ** 3 ** 2` gives 512. |
| Unary `+`, `-`, `not` | Numeric sign or boolean negation. `-2 ** 2` gives -4. |
| `*`, `/`, `%` | Multiply, divide, remainder. Zero divisors fail. |
| `+`, `-` | Add or subtract. With a string on either side, `+` joins scalar text. |
| `<`, `<=`, `>`, `>=`, `in` | Numeric ordering or membership in a list. For dictionary keys use `contains(d, key)` or `key in d.keys()`. |
| `==`, `!=` | Strict equality and inequality. Collections compare by identity. |
| `and` | Boolean conjunction. Skips the right side when the left side is false. |
| `or` | Boolean disjunction. Skips the right side when the left side is true. |
| `test ? yes : no` | Evaluate just the selected branch. |

Use `=` to assign. `+=`, `-=`, `*=`, `/=`, `%=` and `**=` read and write the same target. Postfix `x++` and `x--` add or subtract one. These are statements, not expressions. Valid targets include declared names, globals, writable properties, existing list positions and dictionary keys.

Use `#` for a comment to the end of a line. A newline or `;` separates simple statements. Use `{}` for blocks, `()` around conditions and calls, `,` between items and `:` between dictionary keys and values. Omit trailing commas.

## Statements

| Syntax | Behaviour |
| --- | --- |
| `if (test) { ... } elseif (other) { ... } else { ... }` | First matching branch. `else if` also works. |
| `switch (x) { case 1: case 2: ...; break; default: ... }` | Strict match, then fall through until `break` or the end. |
| `while (test) { ... }` | Check before each iteration. |
| `do { ... } while (test)` | Run at least once. |
| `for (var i = 0; i < 4; i++) { ... }` | Initializer, boolean condition and step are required. Both separating semicolons are mandatory. |
| `foreach (var x, items) { ... }` | Visit list values or dictionary keys from a snapshot. |
| `foreach (var k, var v, items) { ... }` | Dictionary key and value. For a list both names receive the value. Use `range(length(items))` for indices. |
| `break`, `continue` | Exit the nearest loop or switch, or advance the loop. A `for` still runs its step on `continue`. |
| `function square(x) { return x * x }` | Top-level declaration. Declare before calling and supply exactly the declared number of arguments. Recursion is bounded. |
| `return expression`, `return` | Exit the function. Put the expression on the same line. Bare return or reaching the end yields `null`. |

## Attribute reference

Replace `a` with a sheet identifier. Every bare read, including the right side of an assignment, means `a.value`.

| Reference | Feature | Event |
| --- | --- | --- |
| `a.name` | Identifier string, read-only | Same |
| `a.hasMax` | Boolean, read-only | Same |
| `a.value` | Numeric. Writable only for variables. | Numeric. Writable only for statistics. |
| `a.max` | Numeric. Writable if configured. Otherwise reads as zero. | Read-only |
| `a.hidden` | Read or assign a boolean for this pass | Read-only |
| `a = x` | Statistic maximum or variable value | Statistic value only |

For a statistic, `health += 5` in a feature increases its maximum by five. `health = health + 5` sets its maximum to current health plus five. In an event both increase current health. An event applies clamping when collecting the final changes.

### Dynamic lookup

`getIdentifier(identifier)` accepts exactly one string. It looks up a statistic or variable by its exact, case-sensitive identifier anywhere on the sheet, including hidden attributes. Display names, local variables and globals are not lookup targets. The string is never evaluated as code.

For example, create three sheet variables with the identifiers below. In a feature, apply the same bonus to each one.

```text
var skills = ["acrobatics", "sleight_of_hand", "stealth"]
foreach (var skill, skills) {
  if (hasIdentifier(skill)) { getIdentifier(skill) += 2 }
}
```

Use the same permissions and shorthand as in the table above.

- In a feature, `getIdentifier("health") = 20` sets the maximum of a statistic with a maximum. For a variable it sets the value.
- In an event, `getIdentifier("health") -= 5` subtracts five from the current statistic value.
- In text, `{getIdentifier("health")} / {getIdentifier("health").max}` displays the current and maximum values.
- All five properties work directly on the call, including `.name`, `.hasMax` and `.hidden`. Assigning `var saved = getIdentifier(skill)` captures the current number. Keep the identifier string to look it up again later.

A missing or extra argument, a non-string or an unknown identifier raises a diagnostic. Normal feature and event rollback rules apply. Use `hasIdentifier(identifier)` to guard a lookup. It requires one string and returns false for unknown identifiers, including display-only matches. `hasAttribute(name)` still accepts either a display name or an identifier.

## Sheet paths and methods

Use these paths directly. A lookup is a path to another property or method, not a standalone script value. A missing lookup raises an error. Check with `has...` first. Matches are exact and case-sensitive. Duplicate names return the first match.

| Path | Available members |
| --- | --- |
| `sheet` | `sheet.name`, `sheet.system` (null for blueprints), `sheet.isBlueprint` |
| `this` | Current feature or event in its code, subtitle or description. Unavailable in attribute names. Inside a shared function it follows the caller. |
| Feature | `this.name`, `this.subtitle`, `this.description`, `this.enabled`, `this.order` (execution order), `this.hidden` |
| Event | `this.name`, `this.subtitle`, `this.description`, `this.hidden`. Events have no activation state or execution order. |
| Feature or event parent | `this.section` and `this.owner` both mean the containing section. `this.category` goes directly to its category. |
| Section | `this.section.name`, `this.section.category`, `this.section.owner` (category) |
| Category | `this.category.name` |
| `sheet.getCategory(name)` | Find a category. |
| `container.getSection(name)` | Find a section on a sheet or in a category. |
| `container.getFeature(name)` | Find a feature on a sheet, in a category or in a section. |

Only feature visibility is writable through these paths, only from feature code. For example, `this.section.getFeature("Wings").hidden = true`. Lookups use stored names and text. There is no `getEvent` method. Use the standalone `getIdentifier(identifier)` function for attributes.

All the following functions work bare at sheet scope and as methods on `sheet`, categories and sections. A count takes zero arguments or one name filter. A presence check requires one name. Attributes also match identifiers. Hidden and disabled entries count. Sections contain no child sections and only the sheet contains categories.

| Count | Presence | Includes |
| --- | --- | --- |
| `countCategories()` | `hasCategory(name)` | Stored categories, excluding Metadata |
| `countSections()` | `hasSection(name)` | Sections |
| `countStatistics()` | `hasStatistic(name)` | Statistics |
| `countVariables()` | `hasVariable(name)` | Sheet variables |
| `countAttributes()` | `hasAttribute(name)` | Statistics and variables |
| `countFeatures()` | `hasFeature(name)` | Features |
| `countEvents()` | `hasEvent(name)` | Events |
| `countElements()` | `hasElement(name)` | All attributes, features and events |

For example, `this.category.countFeatures("Ring")` counts matching features across all sections in the current category. Qualified methods also accept singular count and plural presence spellings, such as `sheet.countFeature()` and `sheet.hasFeatures("Ring")`. Use the table spellings for bare calls.

## Built-in function index

These calls are available in features and events. Read-only calls also work in interpolation. Arguments are required unless a row shows alternatives. Invalid types, non-finite numeric results and wrong argument counts raise errors.

### Maths

| Call | Result |
| --- | --- |
| `abs(x)` | Absolute value |
| `floor(x)` | Greatest integer at or below x |
| `ceil(x)` | Smallest integer at or above x |
| `round(x)` | Nearest integer, ties toward positive infinity |
| `sqrt(x)` | Square root of a nonnegative number |
| `pow(x, y)` | x raised to y |
| `min(x, ...)`, `max(x, ...)` | Smallest or largest of one or more numeric arguments. Pass separate arguments. |
| `clamp(x, low, high)` | `min(high, max(x, low))` |
| `sum(numbers)` | Sum of a numeric list. Empty gives zero. |
| `average(numbers)` | Arithmetic mean of a nonempty numeric list |

### Conversion and text

| Call | Result |
| --- | --- |
| `type(x)` | One of `"number"`, `"string"`, `"boolean"`, `"null"`, `"list"` or `"dictionary"` |
| `number(x)` | Convert scalar text to a finite number. Blank text gives zero. Invalid numeric text fails. |
| `int(x)` | Round a number or converted numeric string. `int("8.7")` gives 9 and `int(-2.5)` gives -2. |
| `string(x)` | Scalar text, retaining fractions. Lists and dictionaries fail. |
| `boolean(x)` | False for `false`, `null`, zero or empty text. Even `"false"` and empty collections are truthy. |
| `isnumeric(x)` | True for numbers or trimmed, finite decimal text, including signs and exponents. Blank text gives false. |
| `lower(text)`, `upper(text)` | Lowercase or uppercase text |
| `trim(text)` | Remove surrounding whitespace |
| `split(text, separator)` | List of parts separated by literal text. Empty separator splits UTF-16 units. |
| `join(items, separator)` | Join scalar list values with a string separator |
| `replace(text, search, replacement)` | Literal split and join. Replaces all non-overlapping matches. |
| `log(value)` | Append a scalar message and return `null`. Unavailable inline. |

### Collections and indexing

| Call or expression | Result |
| --- | --- |
| `length(x)` | String code points, list entries or dictionary keys |
| `contains(x, item)` | Substring, list membership or dictionary key presence |
| `keys(d)`, `d.keys()` | Fresh list of keys in insertion order |
| `values(d)` | Fresh list of values in key order. Only `keys` has a method form. |
| `append(items, x)` | Add one item in place and return `null`. Unavailable inline. |
| `remove(items, x)` | Delete the first equal list item or the dictionary key. Returns whether anything was removed. Unavailable inline. |
| `sort(items)` | Sorted shallow copy of numbers ascending or strings in locale order. Use one type per list. |
| `reverse(items)` | Reversed shallow copy of a list |
| `range(stop)`, `range(start, stop)`, `range(start, stop, step)` | Integer list, excluding stop. Defaults are start 0 and step 1. Use safe integers and a nonzero step. `range(5, 0, -2)` gives `[5, 3, 1]`. |
| `x[i]` | Zero-based list or string position. `-1` is last. Out-of-range reads fail. String positions count Unicode code points. Strings are immutable. |
| `x[start:end]` | String or list slice. Start included, end excluded, negative bounds count from the end. Bounds clamp. `x[:3]`, `x[2:]` and `x[:]` work. No step argument. |
| `d["key"]` | Read or write a dictionary entry. Missing reads fail. Plain assignment can create a key. |

### Display expressions

Use one single-line expression inside `{...}` in statistic and variable names or in feature and event subtitles and descriptions. Double braces escape braces, for example `{{health}}` displays `{health}`. Failed expressions normally remain visible with a diagnostic.

Attributes, `global` exports, inspection, pure functions and the applicable `this` path are available. Locals, event parameters, user-defined calls, assignment, mutation, logging and randomness are unavailable. Numeric output rounds at display time, including numbers joined to inline text. Use `string(x)` to keep a fraction.

```text
{health > 0 ? "Ready" : "Down"} · {health} / {health.max}
```

### Event-only functions and declarations

| Syntax | Meaning |
| --- | --- |
| `param label: string` | One text input |
| `param amount: number` | One nonblank finite numeric input |
| `param active: boolean` | `true` or `false` |
| `param targets: list` | Zero or more strings |
| `random(low, high)` | Inclusive whole number. Bounds and span must be ordered safe integers. |
| `uniform(low, high)` | Fractional sample from low up to high, normally excluding high. Equal bounds return that number. |
| `roll(2d6 + 2)`, `roll("2d6 + 2")` | Dice total. `d` and `D` both work. Direct expressions must contain dice. Text can also contain pure arithmetic. |

Place parameter declarations before executable statements. Blank lines and comments are allowed. Each declaration takes its own line with an optional trailing semicolon. Each input string accepts up to 8,192 UTF-16 units. Dice text accepts up to 512 characters. Use numeric literals, parentheses, signs, `+`, `-`, `*`, `/`, `%` and `**` inside a roll. Add dynamic modifiers outside it, as in `roll("1d20") + bonus`. Blueprint tests discard changes.

## Limits

Each parsed source accepts up to 6,000 tokens. Interpolation has a combined output budget of 131,072 UTF-16 units. Runtime state is checked after each feature with a weighted size budget of 131,072 and depth limit of 64.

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
