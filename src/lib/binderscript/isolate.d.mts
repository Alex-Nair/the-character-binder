export type Diagnostic = {
  log?: boolean;
  name: string;
  line: number;
  column: number;
  message: string;
};
type Attribute = {
  identifier: string;
  name: string;
  hasMaximum: boolean;
  sectionId: number;
  id: number;
  stat: boolean;
  hidden: boolean;
  hasMax: boolean;
  assignedMax?: boolean;
  value: number;
};
type Feature = {
  name: string;
  id: number;
  hidden: boolean;
  subtitle: string;
  description: string;
  functionCode: string;
  activationState: string;
  sectionId: number;
  executionOrder: number;
};
type EventRow = Omit<Feature, "activationState" | "executionOrder">;
export type Input = {
  events: EventRow[];
  sheet: { name: string; system: string | null; isBlueprint: boolean };
  attributes: Attribute[];
  features: Feature[];
  sections: { name: string; id: number; categoryId: number }[];
  categories: { name: string; id: number }[];
};
export function isolated(input: Input): Promise<{
  events: EventRow[];
  errors: Diagnostic[];
  messages: Diagnostic[];
  attributes: (Attribute & { max: number })[];
  features: Feature[];
}>;

export function isolated(
  input: Omit<Input, "attributes" | "features"> & {
    operation: "event";
    event: EventRow;
    args: FormDataEntryValue[][];
    attributes: (Attribute & { max: number })[];
    features: Feature[];
  },
): Promise<
  ({ error: string } | { changes: { id: number; value: number }[] }) & {
    logs?: Diagnostic[];
  }
>;
