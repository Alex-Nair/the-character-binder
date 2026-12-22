export type Diagnostic = {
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
export type Input = {
  sheet: { name: string; system: string | null; isBlueprint: boolean };
  attributes: Attribute[];
  features: Feature[];
  sections: { name: string; id: number; categoryId: number }[];
  categories: { name: string; id: number }[];
};
export function isolated(
  input: Input,
): Promise<{
  errors: Diagnostic[];
  attributes: (Attribute & { max: number })[];
  features: Feature[];
}>;
