import type { Sheet } from "./data";
import { kinds } from "./options";

// Compare only the input a command replaces. Calculated text and unrelated
// value changes should not invalidate a writer's description edits.
export function original(
  data: Sheet,
  form: FormData,
  entry?: Sheet[(typeof kinds)[number]][number],
) {
  const action = form.get("action");
  if (action === "metadata") {
    const field = form.get("field");
    return field === "name" || field === "system" || field === "image"
      ? (data.sheet[field] ?? "")
      : "";
  }
  if (action === "destroy" || action === "delete")
    return String(data.sheet.revision);
  if (action === "share" || action === "remove")
    return JSON.stringify(data.access);
  const kind = kinds.find((k) => k === form.get("kind"));
  if (!kind || !form.has("id")) return "";
  const row = entry ?? data[kind].find((r) => r.id === Number(form.get("id")));
  if (!row) return "missing";
  if (action === "value" && "value" in row) {
    return JSON.stringify([
      row.type,
      row.hasMaximum,
      form.get("mode") === "Set" ? [row.value, row.maximum] : null,
    ]);
  }
  if (action === "toggle" && "activationState" in row)
    return String(row.activationState);
  if (action === "execute" && "functionCode" in row)
    return String(row.functionCode);
  const ignored = new Set([
    "displayName",
    "displayDescription",
    "displaySubtitle",
    "calculated",
    "maximum",
    "value",
    "concealed",
  ]);
  return JSON.stringify(
    Object.entries(row)
      .filter(([key]) => !ignored.has(key))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
}
