import { eq } from "drizzle-orm";
import { statistics } from "@/db/schema";
import { isolated } from "@/lib/binderscript/isolate.mjs";
import { parameters } from "@/lib/binderscript/parameters.mjs";
import type { Sheet, Tx } from "./data";

async function simulate(
  data: Sheet,
  id: number,
  form: FormData,
  logs: string[],
) {
  const event = data.Event.find((e) => e.id === id);
  if (!event || data.role === "READER") return "Event unavailable.";
  if (data.errors.length)
    return "Resolve the sheet calculation errors before executing events.";
  const { params, error } = parameters(event.functionCode);
  if (error) return error;
  const args = params.map(({ name }) => form.getAll("param." + name));
  const result = await isolated({
    operation: "event",
    event,
    args,
    sheet: {
      name: data.sheet.name,
      system: data.sheet.system,
      isBlueprint: data.sheet.isBlueprint,
    },
    categories: data.Category,
    sections: data.Section,
    features: data.Feature,
    events: data.Event,
    attributes: [
      ...data.Statistic.map((a) => ({
        ...a,
        stat: true,
        hasMax: a.hasMaximum,
        max: a.maximum,
        hidden: a.concealed,
      })),
      ...data.Variable.map((a) => ({
        ...a,
        stat: false,
        hasMax: a.hasMaximum,
        max: a.maximum,
        hidden: a.concealed,
        value: a.calculated,
      })),
    ],
  }).catch(() => ({
    error: "Event stopped. Check the input size and execution limits.",
  }));
  if ("logs" in result)
    logs.push(...(result.logs ?? []).map((entry) => entry.message));
  if ("error" in result) return result.error;
  return result.changes;
}

export async function previewEvent(data: Sheet, id: number, form: FormData) {
  const logs: string[] = [];
  if (!data.sheet.isBlueprint || data.role === "READER")
    return { error: "Write access required.", logs };
  const draft = form.get("draft");
  const event = data.Event.find((e) => e.id === id);
  if (typeof draft === "string" && event) {
    data = {
      ...data,
      Event: data.Event.map((e) =>
        e.id === id ? { ...e, functionCode: draft } : e,
      ),
    };
  }
  const result = await simulate(data, id, form, logs);
  return { error: typeof result === "string" ? result : "", logs };
}

// Only live characters can commit simulation results.
export async function executeEvent(
  tx: Tx,
  data: Sheet,
  id: number,
  form: FormData,
  logs: string[],
) {
  if (data.sheet.isBlueprint) return "Blueprint events can only be tested.";
  const changes = await simulate(data, id, form, logs);
  if (typeof changes === "string") return changes;
  for (const change of changes) {
    if (
      !data.Statistic.some((a) => a.id === change.id) ||
      !Number.isFinite(change.value)
    )
      throw new Error("Invalid event result");
    await tx
      .update(statistics)
      .set({ value: change.value })
      .where(eq(statistics.id, change.id));
  }
}
