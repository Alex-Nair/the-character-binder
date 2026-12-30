import { z } from "zod";
import { colours, icons, states } from "./options";
import { Validation } from "./mutate";

const text = z
  .string()
  .refine((s) => !s.includes("\0") && !/[\uD800-\uDFFF]/u.test(s));
const name = text.refine((s) => !!s.trim() && s === s.trim());
const id = z.int().positive();
const base = { id, name, icon: z.enum(["", ...icons]), sortOrder: z.int() };
const coloured = { ...base, colour: z.enum(Object.keys(colours)) };
const element = { ...coloured, sectionId: id };
const attribute = {
  ...element,
  identifier: z.string().regex(/^[a-z_][a-z0-9_]*$/),
  hasMaximum: z.boolean(),
  type: z.enum(["STANDARD", "PERCENTAGE"]),
  bar: z.boolean(),
};
const script = {
  ...element,
  hidden: z.boolean(),
  subtitle: text,
  description: text,
  functionCode: text,
  hideDescription: z.boolean(),
};
export const schemas = {
  cats: z.strictObject(base),
  groups: z.strictObject({ ...coloured, categoryId: id }),
  stats: z.strictObject({ ...attribute, value: z.number() }),
  vars: z.strictObject({ ...attribute, hidden: z.boolean() }),
  feats: z.strictObject({
    ...script,
    activationState: z.enum(states),
    executionOrder: z.int(),
  }),
  actions: z.strictObject(script),
};
// Parse each row separately to stop at the first malformed record.
const records = z.array(z.unknown());
export const documentSchema = z.strictObject({
  format: z.literal("the-character-binder"),
  version: z.literal(1),
  type: z.enum(["character", "blueprint"]),
  name,
  image: text,
  system: name.nullable(),
  cats: records,
  groups: records,
  stats: records,
  vars: records,
  feats: records,
  actions: records,
});
export function invalid(): never {
  throw new Validation("Invalid or damaged sheet backup.");
}
