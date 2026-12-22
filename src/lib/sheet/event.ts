import { eq } from "drizzle-orm";
import { statistics } from "@/db/schema";
import { isolated } from "@/lib/binderscript/isolate.mjs";
import { parameters } from "@/lib/binderscript/parameters.mjs";
import type { Sheet, Tx } from "./data";

// Called inside the same write transaction as the permission check and recalculation.
export async function executeEvent(
  tx: Tx,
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
  for (const change of result.changes) {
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
