import { isolated, type Input } from "@/lib/binderscript/isolate.mjs";

export async function evaluate(input: Input) {
  try {
    return await isolated(input);
  } catch {
    return {
      errors: [
        {
          name: "Sheet",
          line: 1,
          column: 1,
          message:
            "Calculation stopped. Check sheet size and execution limits.",
        },
      ],
      attributes: input.attributes.map((a) => ({ ...a, max: 0 })),
      features: input.features,
      events: input.events,
    };
  }
}

