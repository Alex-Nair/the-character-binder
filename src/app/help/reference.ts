// Each example is an independent script unless its context is "display" or "event".
export const reference = [
  {
    id: "types",
    header: "Data types",
    summary: "Script variables can change type. Sheet attributes hold finite numbers. Conditions require booleans. Collections are mutable and assignment shares the same collection.",
    example: String.raw`var ready = true              # boolean: true or false
var cost = {"rope": 3}        # dictionary: string keys
var gear = ["rope", 2, false] # list: ordered, mixed values
var missing = null            # null: no value
var distance = -2.5           # number: also .5, 10, 1e3
var title = "Scout"           # string: single or double quotes
var lines = 'A\nB\tC'         # newline, tab
var quoted = "\"Scout\""      # escape quotes or \\ for a backslash`,
  },
  {
    id: "arithmetic",
    header: "Syntax and expressions · Arithmetic",
    summary: "Division and remainder require a nonzero divisor. Arithmetic retains fractions. Adding a string to a scalar concatenates their text.",
    example: `+4;             # unary plus → 4
-4             # negation → -4
7 + 2          # addition → 9
7 - 2          # subtraction → 5
7 * 2          # multiplication → 14
7 / 2          # division → 3.5
7 % 2          # remainder → 1
2 ** 3;         # exponentiation → 8
(7 + 2) * 3    # grouping → 27
"HP " + 7      # concatenation → "HP 7"`,
  },
  {
    id: "assignment",
    header: "Syntax and expressions · Assignment",
    summary: "Assignments and postfix updates are statements. Each compound operation reads and writes the same target. The comments show successive values.",
    example: `var n = 0
n = 8    # replace → 8
n += 2   # add → 10
n -= 4   # subtract → 6
n *= 3   # multiply → 18
n /= 2   # divide → 9
n %= 5   # remainder → 4
n **= 2  # raise to a power → 16
n++      # increment → 17
n--      # decrement → 16`,
  },
  {
    id: "attributes",
    header: "Syntax and expressions · Attributes",
    summary: "Examples assume a statistic with identifier **health** and a maximum, and a variable with identifier **strength**. Bare reads always return the current value. Features can write variable values, configured maxima and visibility. Events can write only statistic values on the sheet.",
    example: `health.name       # identifier → "health"
health.hasMax     # configured maximum → true
health.value      # current numeric value
health.max        # maximum, or 0 if unconfigured
health.hidden     # current visibility flag
strength = 12     # strength.value = 12
strength.hidden = false
health = 20       # feature: health.max = 20
health += 5       # feature: health.max = health.max + 5
health = health + 5  # feature: health.max = health.value + 5`,
  },
  {
    id: "comparisons",
    header: "Syntax and expressions · Comparisons and logic",
    summary: "Equality compares types and values. Lists and dictionaries compare by identity. Ordering requires numbers. Logical operators short-circuit, and the conditional evaluates only the selected branch.",
    example: `2 == "2"         # equal → false
2 != "2"         # unequal → true
2 < 3            # less than → true
2 <= 2           # less than or equal → true
2 > 3            # greater than → false
2 >= 2           # greater than or equal → true
2 in [1, 2]      # list membership → true
not false        # negation → true
true and false   # both required → false
true or false    # either sufficient → true
2 > 1 ? "yes" : "no"  # conditional → "yes"`,
  },
  {
    id: "conditions",
    header: "Syntax and expressions · Conditions",
    summary: "An if chain runs the first matching branch. Both **elseif** and **else if** are valid. A switch uses strict equality and falls through to subsequent cases until break. Default handles no match.",
    example: `var level = 2
if (level > 2) {
  log("High")
} elseif (level == 2) {
  log("Medium")
} else {
  log("Low")
}
switch (level) {
  case 1:
  case 2:
    log("First tier")
    break
  default:
    log("Other tier")
}`,
  },
  {
    id: "declarations",
    header: "Syntax and expressions · Declarations and scope",
    summary: "Names are case-sensitive. Start with an ASCII letter or underscore, then use letters, digits or underscores. Sheet identifiers require lowercase letters. Avoid reserved words, built-ins and existing identifiers. Separate statements with newlines or semicolons. A hash begins a line comment. Use a semicolon before a line that could continue the previous expression, such as one starting with parentheses.",
    example: `var baseScore = 14       # local to the enclosing scope
global var bonus = 0     # export for this calculation
function modifier(score, offset) {
  return floor((score - offset) / 2)
}
global.bonus = modifier(baseScore, 10)
var result = global.bonus; log(result)  # 2`,
    note: "Declare functions at top level before use. Calls require the exact argument count. A bare return or reaching the end gives null. Successful features share top-level variables and functions with later features. Block locals stay in their block. Functions see their own locals and top-level scope. Events have independent script state.",
  },
  {
    id: "display",
    header: "Syntax and expressions · Display text",
    context: "display",
    summary: "Use one read-only expression per brace pair in statistic and variable names, or feature and event subtitles and descriptions. These are text templates. Numeric output rounds to the nearest integer. Use string() to retain fractions.",
    example: `Health: {health} / {health.max}
Status: {health > 0 ? "Ready" : "Down"}
Bonus: {global.bonus}
Exact: {string(7 / 2)}
Literal braces: {{health}}`,
    note: "The bonus example uses the export above. Inline expressions can read attributes, globals and sheet information and call pure built-ins. Local variables, user functions, event parameters, random calls, logging and writes are unavailable.",
  },
  {
    id: "execution",
    header: "Syntax and expressions · Execution and limits",
    summary: "Each pass starts with saved statistic values, zero variable values and zero maxima. Enabled features run in ascending execution order, then by name and ID. Hidden features still run. Errors roll back that feature’s changes and declarations. Later features continue within the remaining budget.",
    example: `# Earlier feature
strength = 12
# Later feature
strength += 2
health.max = strength * 2  # 28
# Final statistic clamp, expressed as a calculation
min(health.max, max(0, health.value))`,
    note: "Limits include 200 iterations per loop, 12 nested calls, 512 entries per collection, 8,192 units per computed string and 6,000 tokens per source. Execution allows 8,000 weighted steps per feature and 60,000 per sheet. Variables are never clamped.",
  },
  {
    id: "indexing",
    header: "Syntax and expressions · Indexing and slicing",
    summary: "List and string positions begin at zero. Negative positions count from the end. String positions count Unicode code points. A slice includes its start and excludes its end. Slice bounds clamp. Missing keys and invalid single positions raise errors.",
    example: `var items = ["bow", "rope", "key"]
items[0]             # "bow"
items[-1]            # "key"
items[1] = "torch"   # replace an existing position
items[1:]            # ["torch", "key"]
items[:]             # shallow copy
"Scout"[:2]          # "Sc"
"Scout"[1:-1]        # "cou"
var stock = {"bow": 1}
stock["bow"] += 2    # update → 3
stock["rope"] = 1    # insert a key`,
  },
  {
    id: "loops",
    header: "Syntax and expressions · Loops",
    summary: "A while loop checks before each pass. A do loop checks afterwards. A for header requires both semicolons. Continue skips the rest of the pass. Break exits the nearest loop or switch.",
    example: `var n = 0
while (n < 2) { n++ }
do { n-- } while (n > 0)
for (var i = 0; i < 5; i++) {
  if (i == 1) { continue }
  if (i == 3) { break }
  log(i)  # 0, then 2
}
foreach (var item, ["bow", "rope"]) { log(item) }
var stock = {"bow": 1, "rope": 2}
foreach (var key, stock) { log(key) }
foreach (var k, var v, stock) { log(k + "=" + v) }`,
    note: "Foreach visits a snapshot. One name receives list values or dictionary keys. Two names receive key and value for dictionaries, or the same value twice for lists. Use range(length(items)) to iterate indices.",
  },
  {
    id: "precedence",
    header: "Syntax and expressions · Precedence",
    summary: "Highest to lowest. Power associates to the right. Other binary operators associate to the left. Use parentheses to override grouping.",
    example: `2 ** 3 ** 2;   # 2 ** (3 ** 2) → 512
-2 ** 2;        # -(2 ** 2) → -4
(-2) ** 2      # 4
# Calls, properties, indexing and slicing
# **
# unary +  -  not
# *  /  %
# +  -
# <  <=  >  >=  in
# ==  !=
# and
# or
# ? :`,
  },

  {
    id: "lookup",
    header: "Functions · Attribute lookup",
    summary: "Both calls require one exact, case-sensitive identifier string. Hidden attributes qualify. Unknown identifiers return false from hasIdentifier and raise an error in getIdentifier. Use hasAttribute for display names. A saved lookup result holds the number at that point.",
    example: `var key = "health"
if (hasIdentifier(key)) {
  getIdentifier(key) = 20     # feature: set maximum
  getIdentifier(key).max += 5
  var current = getIdentifier(key)  # read value
  log(current)
}`,
    note: "All five attribute properties and the usual assignment rules apply. In an event, getIdentifier(key) -= 5 subtracts from the current statistic.",
  },
  {
    id: "collections",
    header: "Functions · Collections",
    summary: "append and remove modify their input and cannot run in display text. sort and reverse return shallow copies. range requires safe integers, excludes the stop and rejects a zero step.",
    example: `var items = [2, 1]
var d = {"a": 1, "b": 2}
append(items, 2)       # adds in place → null
contains(items, 2)     # list membership → true
contains("abc", "bc")  # substring → true
contains(d, "a")       # key present → true
keys(d)                # insertion order → ["a", "b"]
d.keys()               # same as keys(d)
length(items)          # entries → 3
length(d)              # keys → 2
length("ABC")          # Unicode code points → 3
range(3)               # [0, 1, 2]
range(2, 4)            # [2, 3]
range(5, 0, -2)        # [5, 3, 1]
remove(items, 2)       # removes first match → true
remove(d, "b")         # removes key → true
remove(d, "b")         # absent → false
reverse(items)         # [2, 1]
sort([3, 1, 2])        # ascending → [1, 2, 3]
sort(["b", "a"])       # locale order → ["a", "b"]
values(d)              # in key order → [1]`,
  },
  {
    id: "conversion",
    header: "Functions · Conversion and types",
    summary: "Only false, null, zero and empty text convert to false. Numeric conversion rejects invalid text. isnumeric accepts finite numbers and trimmed decimal text with optional sign and exponent.",
    example: `boolean("false")    # nonempty text → true
boolean([])         # true
int("8.7")          # rounds to nearest integer → 9
isnumeric("-2e3")   # true
isnumeric(" ")      # false
number("2.5")       # 2.5
number("")          # 0
string(2.75)        # scalar text → "2.75"
type({"x": 1})      # "dictionary"
type(null)          # "null"`,
  },
  {
    id: "logging",
    header: "Functions · Logging",
    summary: "log accepts a scalar and returns null. Feature messages appear in sheet diagnostics. Event messages appear in the result. Logs survive rollback. Only the first 100 messages are kept and long entries are truncated.",
    example: `log("Health = " + health)
log(join([1, 2], ", "))  # format a list as text`,
  },
  {
    id: "math",
    header: "Functions · Mathematics",
    summary: "Use separate numeric arguments for min and max. Both require at least one number. sum and average take a numeric list. Non-finite results raise an error.",
    example: `abs(-4)             # absolute value → 4
average([2, 5])     # mean of nonempty list → 3.5
ceil(-2.7)          # round up → -2
clamp(12, 0, 10)    # limit to lower and upper bounds → 10
floor(-2.7)         # round down → -3
max(3, 8, 4)        # largest → 8
min(3, 8, 4)        # smallest → 3
pow(2, 3)           # exponentiation → 8
round(-2.5)         # nearest, ties toward positive infinity → -2
sqrt(9)             # nonnegative square root → 3
sum([2, 5])         # total → 7
sum([])             # 0`,
  },
  {
    id: "inspection",
    header: "Functions · Sheet inspection",
    summary: "Bare calls search the sheet. Qualify a call with sheet, a category or a section to select its scope. Counts accept an optional name filter. Presence checks require a name. Matching is exact and case-sensitive, including stored attribute names and identifiers. Hidden and disabled entries count.",
    example: `countAttributes()  # statistics and variables
hasAttribute("health")
countCategories()  # stored categories, excluding Metadata
hasCategory("Gear")
countElements()    # attributes, features and events
hasElement("Ring")
countEvents()
hasEvent("Attack")
countFeatures()
hasFeature("Ring")
countSections()
hasSection("Equipped")
countStatistics()
hasStatistic("Health")
countVariables()
hasVariable("strength")

sheet.countFeatures("Ring")         # matching features
this.category.hasSection("Equipped")
this.section.countElements()        # current section
sheet.countFeature()                # alias for countFeatures()
sheet.hasFeatures("Ring")           # alias for hasFeature("Ring")`,
    note: "Qualified methods also accept singular count names and plural has names for each group. Only the sheet contains categories. Sections contain no child sections.",
  },
  {
    id: "paths",
    header: "Functions · Sheet paths and methods",
    summary: "Use paths directly. Lookups return the first exact stored name match and fail if missing. Guard optional paths with presence checks. These examples assume a feature named Ring in Gear → Equipped.",
    example: `sheet.name
sheet.system       # null for a blueprint
sheet.isBlueprint  # boolean
this.name          # current feature or event
this.subtitle      # stored text
this.description   # stored text
this.hidden        # visibility flag
this.enabled       # feature only
this.order         # feature execution order
this.section.name
this.owner.name    # same as this.section.name
this.category.name
this.section.category.name
this.section.owner.name  # same category
sheet.getCategory("Gear").name
sheet.getSection("Equipped").name
this.category.getSection("Equipped").name
sheet.getFeature("Ring").name
this.category.getFeature("Ring").name
this.section.getFeature("Ring").hidden = true`,
    note: "Only feature scripts can write feature visibility through these paths. Other structural properties are read-only. In a shared function, this refers to the caller. Attribute names have no this context.",
  },
  {
    id: "strings",
    header: "Functions · Strings",
    summary: "Separators and search terms are literal strings. An empty split separator divides text into UTF-16 units.",
    example: `join(["a", 2], ",")          # combine scalars → "a,2"
lower("ABC")                 # lowercase → "abc"
replace("aba", "a", "x")     # replace all matches → "xbx"
split("a b", " ")            # split at spaces → ["a", "b"]
trim("  abc ")               # strip outer whitespace → "abc"
upper("abc")                 # uppercase → "ABC"`,
  },
  {
    id: "parameters",
    header: "Events · Parameters and updates",
    context: "event",
    summary: "Declare up to 32 parameters at the start, one per line. Lists hold up to 512 strings. Dictionary parameters are unsupported. Names cannot shadow attributes or built-ins. Parameters are local to the event.",
    example: `param damageRoll: string
param armour: number
param critical: boolean
param targets: list

var damage = roll(damageRoll)
if (critical) { damage *= 2 }
if (sheet.name in targets) {
  health -= max(0, damage - armour)
  log(health.value)
}`,
    note: "An event starts with calculated attributes and its own variables and functions. Only statistic values persist. Configured bounds apply at the end. Success triggers recalculation. Failure rolls back changes. Blueprint tests discard changes.",
  },
  {
    id: "random",
    header: "Events · Random functions and dice",
    context: "event",
    summary: "Available only in event code. Dice expressions accept arithmetic and parentheses. The budget is 200 dice per execution, each with 1 to 1,000,000 sides.",
    example: `random(1, 6)       # integer from 1 through 6 inclusive
roll(2d6 + 2)      # two six-sided dice plus 2
roll("4d6 + 2d4 + (3d6 + 3) / 2")  # arithmetic string
uniform(0, 1)      # fractional sample between 0 and 1`,
  },
];

export const referenceCards = reference.map(({ id, header, summary, example, note }) => ({
  id,
  header,
  content: [summary, "```\n" + example + "\n```", note].filter(Boolean).join("\n\n"),
}));

